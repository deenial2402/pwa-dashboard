const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const chromium = require('@sparticuz/chromium');
const puppeteer = require('puppeteer-core');
const { safeEqual } = require('../lib/auth');

const ROOT = path.join(__dirname, '..');
const MAX_BYTES = 1024 * 1024; // batas gambar Seatalk yang dipakai, 1 MB
const W = 25;                  // kolom B..Z
const VIEW_W = 1800;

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

/* Salinan dari renderSheet() di public/app.js, agar hasilnya sama dengan website */
function renderSheetHtml(rows = [], merges = []) {
  if (!rows.length) return '<tr><td class="empty">Sheet kosong</td></tr>';

  const H = rows.length;
  const grid = rows.map((r) =>
    Array.from({ length: W }, (_, c) => (r[c] ?? '').toString().trim())
  );

  const origin = new Map();
  const covered = new Set();
  merges.forEach((m) => {
    origin.set(`${m.r},${m.c}`, m);
    for (let i = 0; i < m.rs; i++) {
      for (let j = 0; j < m.cs; j++) {
        if (i || j) covered.add(`${m.r + i},${m.c + j}`);
      }
    }
  });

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

  let html = '';
  for (let r = 0; r < H; r++) {
    const isTitle = hasTitle && r === 0;
    const isHead = isHeadRow(r);
    const isTotal = r === totalRow;
    const rowCls = !isTitle && !isHead && !isTotal && r % 2 === 1 ? 'alt' : '';

    html += `<tr class="${rowCls}">`;
    for (let c = 0; c < W; c++) {
      if (covered.has(`${r},${c}`)) continue;

      let v = grid[r][c];
      const tm = c === 0 && v.match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
      if (tm) {
        v = `${tm[1].padStart(2, '0')}:${tm[2]}-${tm[3].padStart(2, '0')}:${tm[4]}`;
      }

      const m = origin.get(`${r},${c}`);
      let attrs = '';
      if (m && m.cs > 1) attrs += ` colspan="${m.cs}"`;
      if (m && m.rs > 1) attrs += ` rowspan="${m.rs}"`;
      if (!m && isTitle && c === 0) attrs += ` colspan="${W}"`;

      const cls = [];
      let style = '';

      if (isTitle) {
        cls.push('title');
      } else if (isHead) {
        cls.push(r === subIdx ? 'sub' : 'grp');
      } else if (isTotal) {
        cls.push('tot');
      } else {
        if (c === 0) cls.push('first');
        if (c === 0 && /^(00|08|16):/.test(v)) cls.push('hl');
        if (/^-/.test(v) && /\d/.test(v)) cls.push('neg');

        if (/%$/.test(v) && /bagging/i.test(subRow[c] || '')) {
          const n = parseFloat(v);
          const tone = n >= 70 ? 'hi' : n >= 60 ? 'mid' : 'lo';
          cls.push('pct-' + tone);
          style = ` style="background:${PCT_TONE[tone].bg};color:${PCT_TONE[tone].fg};"`;
        }
      }

      if (c === 0 && /^\d{2}\/\d{2}\/\d{4}$/.test(v)) cls.push('dt');

      html += `<td class="${cls.join(' ')}"${attrs}${style}>${esc(v)}</td>`;
    }
    html += '</tr>';
  }
  return html;
}

function buildPage(rows, merges) {
  const css = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');
  const fontB64 = fs.readFileSync(path.join(ROOT, 'fonts', 'Roboto-Regular.ttf')).toString('base64');
  const body = renderSheetHtml(rows, merges);

  return `<!doctype html>
<html><head><meta charset="utf-8">
<style>
@font-face { font-family: 'RobotoEmbed'; src: url(data:font/ttf;base64,${fontB64}) format('truetype'); font-weight: 100 900; }
${css}
:root { --cell-fs: 13px; }
html, body { margin: 0; background: #fffbf3; }
body { font-family: 'RobotoEmbed', system-ui, sans-serif; min-height: 0; height: auto; display: block; }
#shot { width: ${VIEW_W}px; box-sizing: border-box; padding: 12px; background: #fffbf3; }
#shot .sheet-wrap { max-height: none; height: auto; overflow: visible; margin: 0; }
.sheet.fit { width: 100%; height: auto; table-layout: auto; font-size: 13px; }
.sheet.fit th, .sheet.fit td { white-space: normal; overflow: hidden; text-overflow: ellipsis; padding: 4px 6px; line-height: 1.2; }
.sheet.fit td.first, .sheet.fit td.dt, .sheet.fit td.title, .sheet.fit td.tot { white-space: nowrap; }
</style></head>
<body><div id="shot"><div class="sheet-wrap"><table id="sheet" class="sheet fit"><tbody>${body}</tbody></table></div></div></body></html>`;
}

/* Pembaca tar sederhana (tanpa program tar), mendukung file, folder, symlink, dan hardlink */
function extractTar(buf, dest) {
  const root = path.resolve(dest);
  let off = 0;
  let longName = null;

  while (off + 512 <= buf.length) {
    const header = buf.subarray(off, off + 512);
    if (header.every((b) => b === 0)) break;

    const str = (s, e) => header.subarray(s, e).toString('utf8').replace(/\0.*$/s, '');
    let name = str(0, 100);
    const prefix = str(345, 500);
    if (prefix) name = prefix + '/' + name;

    const size = parseInt(str(124, 136).trim() || '0', 8) || 0;
    const mode = parseInt(str(100, 108).trim() || '644', 8) || 0o644;
    const t = header[156] === 0 ? '0' : String.fromCharCode(header[156]);
    const linkName = str(157, 257);

    const dataStart = off + 512;
    const data = buf.subarray(dataStart, dataStart + size);
    off = dataStart + Math.ceil(size / 512) * 512;

    if (t === 'L') { longName = data.toString('utf8').replace(/\0.*$/s, ''); continue; }
    if (t === 'x' || t === 'g') continue;
    if (longName) { name = longName; longName = null; }

    const target = path.resolve(root, name);
    if (target !== root && !target.startsWith(root + path.sep)) continue;

    if (t === '5') {
      fs.mkdirSync(target, { recursive: true });
    } else if (t === '2') {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      try { fs.unlinkSync(target); } catch (_) {}
      fs.symlinkSync(linkName, target);
    } else if (t === '1') {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(path.resolve(root, linkName), target);
    } else if (t === '0') {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, data);
      fs.chmodSync(target, mode);
    }
  }
}

/* Cari semua folder yang berisi file library (.so) di bawah base */
function findLibDirs(base) {
  const dirs = new Set();
  const walk = (d, depth) => {
    if (depth > 6) return;
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    for (const e of entries) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full, depth + 1);
      else if (/\.so(\.|$)/.test(e.name)) dirs.add(d);
    }
  };
  walk(base, 0);
  return [...dirs];
}

function listFiles(base, limit = 40) {
  const out = [];
  const walk = (d) => {
    if (out.length >= limit) return;
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    for (const e of entries) {
      if (out.length >= limit) return;
      const full = path.join(d, e.name);
      out.push(full);
      if (e.isDirectory()) walk(full);
    }
  };
  walk(base);
  return out;
}

/* Paket chromium tidak mengekstrak library al2023 di Vercel ini, jadi kita ekstrak sendiri */
function ensureAl2023() {
  const pkgDir = '/tmp/al2023pkg';
  const existing = findLibDirs(pkgDir);
  if (existing.length) return existing;

  const br = path.join(ROOT, 'node_modules', '@sparticuz', 'chromium', 'bin', 'al2023.tar.br');
  const tarBuf = zlib.brotliDecompressSync(fs.readFileSync(br));
  fs.mkdirSync(pkgDir, { recursive: true });
  extractTar(tarBuf, pkgDir);

  const libs = findLibDirs(pkgDir);
  if (!libs.length) {
    throw new Error('Library tidak ditemukan setelah ekstraksi. Isi: ' + listFiles(pkgDir).join(', '));
  }
  return libs;
}

/* Indeks baris header (judul sampai sub-header Bagging), sama dengan logika renderSheetHtml */
function headerEnd(rows) {
  const H = rows.length;
  const grid = rows.map((r) =>
    Array.from({ length: W }, (_, c) => (Array.isArray(r) ? (r[c] ?? '') : '').toString().trim())
  );
  const hasTitle = grid[0].filter(Boolean).length === 1;
  const firstHead = hasTitle ? 1 : 0;
  let subIdx = firstHead + 1;
  for (let r = firstHead; r < Math.min(H, 8); r++) {
    if (grid[r].some((x) => /^%?\s*bagging$/i.test(x))) { subIdx = r; break; }
  }
  return Math.min(subIdx, H - 1);
}

/* Menghasilkan 1 atau 2 gambar: bagian atas, lalu bagian bawah (dengan header diulang) */
async function renderPngs(rows, merges) {
  const executablePath = await chromium.executablePath();
  const libDirs = ensureAl2023();
  process.env.LD_LIBRARY_PATH = `${libDirs.join(':')}:${process.env.LD_LIBRARY_PATH || ''}`;

  const browser = await puppeteer.launch({
    args: chromium.args,
    defaultViewport: { width: VIEW_W, height: 1000, deviceScaleFactor: 1 },
    executablePath,
    headless: true,
  });
  try {
    const page = await browser.newPage();
    await page.setContent(buildPage(rows, merges), { waitUntil: 'load' });
    await page.addStyleTag({
      content: 'html, body { height: auto !important; max-height: none !important; overflow: visible !important; } #shot, #shot * { max-height: none !important; overflow: visible !important; }',
    });
    await page.evaluate(() => document.fonts.ready);

    const shoot = async (flags) => {
      const size = await page.evaluate((flags) => {
        document.querySelectorAll('#sheet tbody tr').forEach((tr, i) => {
          tr.style.display = flags[i] ? '' : 'none';
        });
        const shot = document.getElementById('shot');
        const table = document.getElementById('sheet');
        const w = Math.max(1800, Math.ceil(table.scrollWidth) + 24);
        shot.style.width = w + 'px';
        const h = Math.ceil(Math.max(shot.getBoundingClientRect().height, shot.scrollHeight)) + 24;
        return { w, h };
      }, flags);
      await page.setViewport({ width: size.w, height: size.h, deviceScaleFactor: 1 });
      const el = await page.$('#shot');
      return Buffer.from(await el.screenshot({ type: 'png' }));
    };

    const H = rows.length;
    const hEnd = headerEnd(rows);
    const dataStart = hEnd + 1;
    const dataCount = Math.max(0, H - dataStart);
    const mid = dataStart + Math.ceil(dataCount / 2);

    const top = Array.from({ length: H }, (_, i) => i < mid);
    const images = [await shoot(top)];

    if (dataCount > Math.ceil(dataCount / 2)) {
      const bottom = Array.from({ length: H }, (_, i) => i <= hEnd || i >= mid);
      images.push(await shoot(bottom));
    }
    return images;
  } finally {
    await browser.close();
  }
}

async function sendSeatalkImage(webhook, png) {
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
    const err = new Error('Seatalk menolak pesan');
    err.status = r.status;
    err.detail = text.slice(0, 300);
    throw err;
  }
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

  const { rows, merges } = req.body || {};
  if (!Array.isArray(rows)) {
    return res.status(400).json({ error: 'rows harus berupa array' });
  }

  try {
    const images = await renderPngs(rows, Array.isArray(merges) ? merges : []);
    for (const png of images) {
      if (png.length > MAX_BYTES) {
        return res.status(413).json({ error: 'Gambar terlalu besar', bytes: png.length });
      }
      await sendSeatalkImage(webhook, png);
    }
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ ok: true, images: images.length });
  } catch (err) {
    console.error('Gagal membuat atau mengirim gambar:', err.message);
    if (err.status) {
      console.error('Seatalk menolak pesan:', err.status, err.detail);
      return res.status(502).json({ error: 'Seatalk menolak pesan', status: err.status, detail: err.detail });
    }
    return res.status(500).json({ error: 'Gagal membuat atau mengirim gambar', detail: err.message });
  }
};
module.exports.renderPngs = renderPngs;
module.exports.sendSeatalkImage = sendSeatalkImage;
