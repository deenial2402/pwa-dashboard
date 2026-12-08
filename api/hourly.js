const { getSession } = require('../lib/auth');
const { google } = require('googleapis');

module.exports = async function handler(req, res) {
  if (!getSession(req)) {
    return res.status(401).json({ error: 'Sesi berakhir, silakan login ulang' });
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
    const credentials = JSON.parse(GOOGLE_SERVICE_ACCOUNT_JSON);
    const auth = new google.auth.GoogleAuth({
      credentials,
      scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
    });
    const sheets = google.sheets({ version: 'v4', auth });

    const range = `'${SHEET_TAB.replace(/'/g, "''")}'!A1:AZ300`;
    const result = await sheets.spreadsheets.values.get({
      spreadsheetId: GOOGLE_SHEET_ID,
      range,
      valueRenderOption: 'FORMATTED_VALUE',
    });

    res.setHeader('Cache-Control', 'private, no-store');
    res.status(200).json({
      tab: SHEET_TAB,
      generatedAt: new Date().toISOString(),
      rows: result.data.values || [],
    });
  } catch (err) {
    console.error('Gagal membaca spreadsheet:', err.message);
    res.status(500).json({
      error: 'Gagal membaca spreadsheet. Pastikan spreadsheet sudah dibagikan ke service account (Viewer).',
    });
  }
};
