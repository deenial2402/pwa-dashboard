const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');
const { safeEqual } = require('../lib/auth');

const FONT_FILE = path.join(__dirname, '..', 'fonts', 'Roboto-Regular.ttf');
const FONT_FAMILY = 'Roboto';

const COLS = 25; // kolom B..Z
const ROWS = 30; // baris 2..31
const CELL_W = 96;
const CELL_H = 26;
const PAD = 16;
const TITLE_H = 40;
const MAX_BYTES = 1024 * 1024; // batas gambar yang dipakai, 1 MB

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

function shorten(text, max) {
  const s = String(text ?? '');
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function buildSvg(title, rows, merges) {
  const grid = rows.slice(0, ROWS).map((r) => (Array.isArray(r) ? r : []));
  const nRows = grid.length;

  // Sel tergabung: origin (dengan ukuran) dan sel yang tertutup
  const spans = new Map();
  const covered = new Set();
  for (const m of merges) {
    const rs = Math.max(1, m.rs || 1);
    const cs = Math.max(1, m.cs || 1);
    spans.set(`${m.r},${m.c}`, { rs, cs });
    for (let i = 0; i < rs; i++) {
      for (let j = 0; j < cs; j++) {
        if (i || j) covered.add(`${m.r + i},${m.c + j}`);
      }
    }
  }

  // Lebar hanya sampai kolom terakhir yang berisi data
  let lastCol = 5;
  grid.forEach((row) =>
    row.forEach((v, c) => {
      if (c < COLS && String(v ?? '').trim() !== '') lastCol = Math.max(lastCol, c);
    })
  );
  const cols = Math.min(COLS, lastCol + 1);

  const width = PAD * 2 + cols * CELL_W;
  const height = PAD * 2 + TITLE_H + nRows * CELL_H;

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`;
  svg += `<rect width="100%" height="100%" fill="#ffffff"/>`;
  svg += `<text x="${PAD}" y="${PAD + 24}" font-family="${FONT_FAMILY}" font-size="20" font-weight="bold" fill="#0f172a">${esc(title)}</text>`;

  for (let r = 0; r < nRows; r++) {
    for (let c = 0; c < cols; c++) {
      const key = `${r},${c}`;
      if (covered.has(key)) continue;

      const sp = spans.get(key) || { rs: 1, cs: 1 };
      const x = PAD + c * CELL_W;
      const y = PAD + TITLE_H + r * CELL_H;
      const w = Math.min(sp.cs, cols - c) * CELL_W;
      const h = sp.rs * CELL_H;

      const text = shorten(grid[r][c], 14);
      const numeric = text !== '' && /^[-\d.,%:\s]+$/.test(text);

      svg += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>`;
      if (text) {
        const tx = numeric ? x + w - 6 : x + 6;
        const anchor = numeric ? 'end' : 'start';
        svg += `<text x="${tx}" y="${y + CELL_H * 0.7}" font-family="${FONT_FAMILY}" font-size="12" text-anchor="${anchor}" fill="#0f172a">${esc(text)}</text>`;
      }
    }
  }

  return svg + '</svg>';
}

function renderPng(title, rows, merges) {
  const svg = buildSvg(title, rows, merges);
  const fontBuffer = fs.readFileSync(FONT_FILE);
  const resvg = new Resvg(svg, {
    font: {
      loadSystemFonts: false,
      fontBuffers: [fontBuffer],
      defaultFontFamily: FONT_FAMILY,
    },
  });
  return resvg.render().asPng();
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const secret = process.env.BOT_SECRET;
  const given = req.headers['x-bot-secret'];
  if (!secret || !given || !safeEqual(given, secret)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const webhook = process.env.SEATALK_WEBHOOK;
  if (!webhook) {
    return res.status(500).json({ error: 'SEATALK_WEBHOOK belum diset' });
  }

  const { title = 'Report Hourly', rows, merges } = req.body || {};
  if (!Array.isArray(rows)) {
    return res.status(400).json({ error: 'rows harus berupa array' });
  }

  try {
    const png = renderPng(String(title), rows, Array.isArray(merges) ? merges : []);
    if (png.length > MAX_BYTES) {
      return res.status(413).json({ error: 'Gambar terlalu besar' });
    }

    const r = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tag: 'image',
        image_base64: { content: png.toString('base64') },
      }),
    });

    const text = await r.text();
    let body = {};
    try { body = JSON.parse(text); } catch (_) {}

    if (!r.ok || (body.code !== undefined && body.code !== 0)) {
      console.error('Seatalk menolak pesan:', r.status, text);
      return res.status(502).json({
        error: 'Seatalk menolak pesan',
        status: r.status,
        detail: text.slice(0, 300),
      });
    }

    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Gagal membuat atau mengirim gambar:', err.message);
    return res.status(500).json({ error: 'Gagal membuat atau mengirim gambar' });
  }
};
