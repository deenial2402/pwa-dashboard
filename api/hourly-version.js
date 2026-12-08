const { getSession } = require('../lib/auth');
const { google } = require('googleapis');

module.exports = async function handler(req, res) {
  if (!getSession(req)) {
    return res.status(401).json({ error: 'Sesi berakhir, silakan login ulang' });
  }

  const { GOOGLE_SHEET_ID, GOOGLE_SERVICE_ACCOUNT_JSON, SYNC_TAB = '_sync' } = process.env;
  if (!GOOGLE_SHEET_ID || !GOOGLE_SERVICE_ACCOUNT_JSON) {
    return res.status(500).json({ error: 'Konfigurasi Google Sheets belum lengkap' });
  }

  try {
    const credentials = JSON.parse(GOOGLE_SERVICE_ACCOUNT_JSON);
    const auth = new google.auth.GoogleAuth({
      credentials,
      scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
    });
    const sheets = google.sheets({ version: 'v4', auth });

    const result = await sheets.spreadsheets.values.get({
      spreadsheetId: GOOGLE_SHEET_ID,
      range: `'${SYNC_TAB}'!A1:B1`,
    });

    const row = (result.data.values && result.data.values[0]) || [];
    res.setHeader('Cache-Control', 'private, no-store');
    res.status(200).json({ version: row[0] || null, changedAt: row[1] || null });
  } catch (err) {
    console.error('Gagal membaca versi data:', err.message);
    res.status(500).json({ error: 'Gagal membaca status sinkronisasi' });
  }
};
