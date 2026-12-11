const { getSession } = require('../lib/auth');
const { google } = require('googleapis');
const { renderPngs, sendSeatalkImage } = require('./seatalk');

const MAX_BYTES = 1024 * 1024;
const COOLDOWN_MS = 30 * 1000;
let lastSentAt = 0;

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!getSession(req)) {
    return res.status(401).json({ error: 'Sesi berakhir, silakan login ulang' });
  }

  const webhook = process.env.SEATALK_WEBHOOK;
  if (!webhook) {
    return res.status(500).json({ error: 'SEATALK_WEBHOOK belum diset' });
  }

  const now = Date.now();
  if (now - lastSentAt < COOLDOWN_MS) {
    const wait = Math.ceil((COOLDOWN_MS - (now - lastSentAt)) / 1000);
    return res.status(429).json({ error: 'Tunggu ' + wait + ' detik sebelum mengirim lagi' });
  }

  const {
    GOOGLE_SHEET_ID,
    GOOGLE_SERVICE_ACCOUNT_JSON,
    SHEET_TAB = 'Report Hourly',
  } = process.env;

  if (!GOOGLE_SHEET_ID || !GOOGLE_SERVICE_ACCOUNT_JSON) {
    return res.status(500).json({ error: 'GOOGLE_SHEET_ID atau GOOGLE_SERVICE_ACCOUNT_JSON belum diset' });
  }

  try {
    // Data yang sama dengan yang ditampilkan di website (/api/hourly)
    const credentials = JSON.parse(GOOGLE_SERVICE_ACCOUNT_JSON);
    const auth = new google.auth.GoogleAuth({
      credentials,
      scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
    });
    const sheets = google.sheets({ version: 'v4', auth });
    const range = `'${SHEET_TAB.replace(/'/g, "''")}'!B2:Z31`;

    const [valuesRes, metaRes] = await Promise.all([
      sheets.spreadsheets.values.get({
        spreadsheetId: GOOGLE_SHEET_ID,
        range,
        valueRenderOption: 'FORMATTED_VALUE',
      }),
      sheets.spreadsheets.get({
        spreadsheetId: GOOGLE_SHEET_ID,
        fields: 'sheets(properties(title),merges)',
      }),
    ]);

    const rows = valuesRes.data.values || [];
    const sheet = (metaRes.data.sheets || []).find((s) => s.properties.title === SHEET_TAB);
    const merges = (sheet?.merges || [])
      .filter((m) => m.startRowIndex >= 1 && m.startRowIndex <= 30 &&
                     m.startColumnIndex >= 1 && m.startColumnIndex <= 25)
      .map((m) => ({
        r: m.startRowIndex - 1,
        c: m.startColumnIndex - 1,
        rs: Math.min(m.endRowIndex, 31) - m.startRowIndex,
        cs: Math.min(m.endColumnIndex, 26) - m.startColumnIndex,
      }));

    lastSentAt = Date.now();
    const images = await renderPngs(rows, merges);
    for (const png of images) {
      if (png.length > MAX_BYTES) {
        return res.status(413).json({ error: 'Gambar terlalu besar' });
      }
      await sendSeatalkImage(webhook, png);
    }

    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ ok: true, images: images.length });
  } catch (err) {
    console.error('Gagal kirim dari website:', err.message);
    if (err.status) {
      return res.status(502).json({ error: 'Seatalk menolak pesan', status: err.status, detail: err.detail });
    }
    return res.status(500).json({ error: 'Gagal membuat atau mengirim gambar: ' + err.message });
  }
};
