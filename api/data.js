const { getSession } = require('../lib/auth');

module.exports = function handler(req, res) {
  if (!getSession(req)) {
    return res.status(401).json({ error: 'Sesi berakhir, silakan login ulang' });
  }

  // TODO: ganti bagian ini dengan sumber data aslimu
  // (Google Sheets, database, API, dan lain-lain)
  const data = {
    generatedAt: new Date().toISOString(),
    stats: [
      { label: 'Total Pengguna', value: 12840, delta: 12.5 },
      { label: 'Pendapatan', value: 485000000, delta: 8.2 },
      { label: 'Order Hari Ini', value: 342, delta: -3.1 },
      { label: 'Rating Rata-rata', value: 4.8, delta: 0.4 },
    ],
    revenue: [32, 45, 41, 58, 63, 70, 66, 81, 77, 92, 88, 101],
    activities: [
      { title: 'Order #1042 selesai', time: '2 menit lalu' },
      { title: 'Pengguna baru terdaftar', time: '18 menit lalu' },
      { title: 'Pembayaran diterima', time: '1 jam lalu' },
      { title: 'Laporan harian dibuat', time: '3 jam lalu' },
      { title: 'Stok diperbarui', time: 'Kemarin' },
    ],
    // Data per jam untuk menu Hourly
    hourly: Array.from({ length: 24 }, (_, h) => {
      const orders = Math.round(10 + 40 * Math.abs(Math.sin((h - 6) / 4)) + (h % 5));
      return {
        hour: `${String(h).padStart(2, '0')}:00`,
        orders,
        revenue: orders * 185000,
        stuck: h % 7 === 0 ? 2 : 0,
      };
    }),
  };

  res.setHeader('Cache-Control', 'private, no-store');
  res.status(200).json(data);
};
