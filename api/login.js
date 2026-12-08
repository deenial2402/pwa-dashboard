const { setSessionCookie, safeEqual } = require('../lib/auth');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { ADMIN_USERNAME, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_USERNAME || !ADMIN_PASSWORD) {
    return res.status(500).json({ error: 'Konfigurasi server belum lengkap' });
  }

  const { username = '', password = '' } = req.body || {};
  const valid =
    safeEqual(username, ADMIN_USERNAME) && safeEqual(password, ADMIN_PASSWORD);

  if (!valid) {
    // Jeda singkat untuk memperlambat percobaan brute force
    await new Promise((r) => setTimeout(r, 600));
    return res.status(401).json({ error: 'Username atau password salah' });
  }

  setSessionCookie(res, ADMIN_USERNAME);
  res.status(200).json({ ok: true, user: ADMIN_USERNAME });
};
