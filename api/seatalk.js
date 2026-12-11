const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');
const { safeEqual } = require('../lib/auth');

const FONT_DIR = path.join(__dirname, '..', 'fonts');
const FONT_FAMILY = 'Roboto';
const FONT_FILES = ['Roboto-Regular.ttf', 'Roboto-Bold.ttf']
  .map((f) => path.join(FONT_DIR, f))
  .filter((f) => fs.existsSync(f));

const MAX_BYTES = 1024 * 1024; // batas gambar yang dipakai, 1 MB
const COLS = 25;               // kolom B..Z
const ROWS = 30;               // baris 2..31
const FIRST_W = 96;            // lebar kolom pertama (jam)
const CELL_W = 72;
const CELL_H = 26;
const PAD = 12;

// Warna sama dengan website (public/styles.css dan public/app.js)
const C = {
  page: '#fffbf3',
  border: '#f0e4cc',
  cell: '#ffffff',
  text: '#2b2117',
  alt: '#fffaf2',
  title: '#f97316',
  grp: '#fdeedd',
  grpText: '#9a3412',
  sub: '#fdf6ea',
  subText: '#7c2d12',
  first: '#fdf6ea',
  firstText: '#7c2d12',
  tot: '#fdeedd',
  totText: '#7c2d12',
  neg: '#dc2626',
  hl: '#dc2626',
};
const PCT_TONE = {
  hi: { bg: '#dcfce7', fg: '#166534' },
  mid: { bg: '#fef3c7', fg: '#92400e' },
  lo: { bg: '#fee2e2', fg: '#b91c1c' },
};

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

function fit(text, width, fontSize) {
  const maxChars = Math.max(1, Math.floor((width - 8) / (fontSize * 0.55)));
  return text.length > maxChars ? text.slice(0, maxChars - 1) + '…' : text;
}

function colX(c) {
  return c === 0 ? PAD : PAD + FIRST_W + (c - 1) * CELL_W;
}
function colW(c) {
  return c === 0 ? FIRST_W : CELL_W;
}

function buildSvg(rows, merges) {
  const grid = rows.slice(0, ROWS).map((r) =>
    Array.from({ length: COLS }, (_, c) => (Array.isArray(r) ? (r[c] ?? '') : '').toString().trim())
  );
  const H = grid.length;

  // Sel tergabung seperti di website
  const origin = new Map();
  const covered = new Set();
  merges.forEach((m) => {
    const rs = Math.max(1, m.rs || 1);
    const cs = Math.max(1, m.cs || 1);
    origin.set(`${m.r},${m.c}`, { rs, cs });
    for (let i = 0; i < rs; i++) {
      for (let j = 0; j < cs; j++) {
        if (i || j) covered.add(`${m.r + i},${m.c + j}`);
      }
    }
  });

  // Baris judul, baris header, dan baris total
  const hasTitle = grid[0].filter(Boolean).length === 1;
  const firstHead = hasTitle ? 1 : 0;
  let subIdx = firstHead + 1;
  for (let r = firstHead; r < Math.min(H, 8); r++) {
    if (grid[r].some((x) => /^%?\s*bagging$/i.test(x))) { subIdx = r; break; }
  }
  const subRow = grid[subIdx] || [];
  const isHeadRow = (r) => r >= firstHead && r <= subIdx;

  let totalRow = -1;
  for (let r = H - 1; r >= 0; r--) {
    if (/total/i.test(grid[r][0])) { totalRow = r; break; }
  }

  // Ukuran kanvas
  const width = PAD * 2 + FIRST_W + (COLS - 1) * CELL_W;
  const height = PAD * 2 + H * CELL_H;

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" font-family="${FONT_FAMILY}">`;
  svg += `<rect x="0" y="0" width="${width}" height="${height}" fill="${C.page}"/>`;

  for (let r = 0; r < H; r++) {
    const isTitle = hasTitle && r === 0;
    const isHead = isHeadRow(r);
    const isTotal = r === totalRow;
    const isAlt = !isTitle && !isHead && !isTotal && r % 2 === 1;

    for (let c = 0; c < COLS; c++) {
      if (covered.has(`${r},${c}`)) continue;

      const sp = origin.get(`${r},${c}`) || { rs: 1, cs: 1 };
      const x = colX(c);
      const y = PAD + r * CELL_H;
      let w = 0;
      for (let k = 0; k < sp.cs && c + k < COLS; k++) w += colW(c + k);
      const h = sp.rs * CELL_H;

      let v = grid[r][c];
      const tm = c === 0 && v.match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
      if (tm) v = `${tm[1].padStart(2, '0')}:${tm[2]}-${tm[3].padStart(2, '0')}:${tm[4]}`;

      let bg = C.cell;
      let fg = C.text;
      let bold = false;
      let fs = 13;
      let hl = false;

      if (isTitle) {
        bg = C.title; fg = '#ffffff'; bold = true; fs = 15;
      } else if (isHead) {
        if (r === subIdx) { bg = C.sub; fg = C.subText; bold = true; fs = 12; }
        else { bg = C.grp; fg = C.grpText; bold = true; fs = 12; }
      } else if (isTotal) {
        bg = C.tot; fg = C.totText; bold = true;
      } else {
        if (isAlt) bg = C.alt;
        if (c === 0) {
          bg = C.first; fg = C.firstText; fs = 13;
          if (/^(00|08|16):/.test(v)) hl = true;
        }
        if (c === 0 && /^\d{2}\/\d{2}\/\d{4}$/.test(v)) {
          bg = C.title; fg = '#ffffff'; bold = true;
        }
        if (/%$/.test(v) && /bagging/i.test(subRow[c] || '')) {
          const n = parseFloat(v);
          const tone = n >= 70 ? 'hi' : n >= 60 ? 'mid' : 'lo';
          bg = PCT_TONE[tone].bg;
          fg = PCT_TONE[tone].fg;
          bold = true;
        }
        if (/^-/.test(v) && /\d/.test(v)) { fg = C.neg; bold = true; }
      }

      svg += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${bg}" stroke="${C.border}" stroke-width="1"/>`;
      if (isTotal && r === totalRow) {
        svg += `<rect x="${x}" y="${y}" width="${w}" height="2" fill="${C.title}"/>`;
      }
      if (hl) {
        svg += `<rect x="${x + 1}" y="${y + 1}" width="${w - 2}" height="${h - 2}" fill="none" stroke="${C.hl}" stroke-width="2"/>`;
      }

      if (v) {
        const text = fit(v, w, fs);
        const tx = x + w / 2;
        const ty = y + h / 2 + fs * 0.35;
        svg += `<text x="${tx}" y="${ty}" font-size="${fs}" ${bold ? 'font-weight="700"' : ''} text-anchor="middle" fill="${fg}">${esc(text)}</text>`;
      }
    }
  }

  return svg + '</svg>';
}

function renderPng(rows, merges) {
  const svg = buildSvg(rows, merges);
  const resvg = new Resvg(svg, {
    font: {
      loadSystemFonts: false,
      fontFiles: FONT_FILES,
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
    const png = renderPng(rows, Array.isArray(merges) ? merges : []);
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
