# PWA Dashboard (1 akun)

## Environment variables

Isi di Vercel → Project → Settings → Environment Variables (Production dan Preview):

| Nama | Keterangan |
|---|---|
| `ADMIN_USERNAME` | Username untuk login |
| `ADMIN_PASSWORD` | Password (gunakan yang kuat) |
| `SESSION_SECRET` | Kunci acak untuk tanda tangan sesi |

Buat `SESSION_SECRET`:

    node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

## Deploy

1. Push folder ini ke repository GitHub.
2. Di Vercel, pilih **Add New → Project**, lalu import repository tersebut.
3. Framework Preset: **Other**. Build Command dan Install Command kosongkan.
4. Isi environment variables di atas, lalu klik **Deploy**.
5. Jika env variable diubah setelah deploy, lakukan **Redeploy**.

## Menjalankan lokal

    npm i -g vercel
    vercel dev

Buat file `.env.local` berisi ketiga variabel di atas.

## Install sebagai aplikasi

- **Android/Chrome/Edge:** buka situs, lalu pilih menu ⋮ → Install app.
- **iPhone/Safari:** buka situs, tekan Share → Add to Home Screen.

## Mengganti data

Edit `api/data.js` dan ambil data dari sumber aslimu (Google Sheets, database, API, dll.).
