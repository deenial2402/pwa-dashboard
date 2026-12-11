# Dash-PKYDC (1 akun)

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

## Menu Hourly (Google Sheets)

Menu Hourly membaca tab **Report Hourly** dari spreadsheet lewat endpoint `/api/hourly`.

Tambahan environment variable di Vercel:

| Nama | Keterangan |
|---|---|
| `GOOGLE_SHEET_ID` | ID spreadsheet, yaitu bagian di antara `/d/` dan `/edit` pada URL |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Isi file JSON service account, ditulis dalam satu baris |
| `SHEET_TAB` | (opsional) nama tab, default `Report Hourly` |

Langkah:

1. Buat service account di Google Cloud Console, lalu aktifkan Google Sheets API.
2. Unduh kuncinya dalam format JSON.
3. Buka spreadsheet, klik **Share**, lalu tambahkan email service account (contoh `nama@proyek.iam.gserviceaccount.com`) dengan akses **Viewer**.
4. Isi ketiga environment variable di atas, lalu Redeploy.

## Bot Seatalk (gambar tabel per jam)

Endpoint `/api/seatalk` menerima data B2:Z31 dari Apps Script, membuat gambar PNG, lalu mengirimnya ke grup Seatalk.

Tambahan environment variable di Vercel:

| Nama | Keterangan |
|---|---|
| `BOT_SECRET` | Kunci rahasia antara Apps Script dan endpoint. Nilainya harus sama dengan Script Property `BOT_SECRET` |
| `SEATALK_WEBHOOK` | URL webhook bot grup Seatalk. Jangan commit ke repo |

Jika deployment diproteksi Vercel Authentication, buat **Protection Bypass for Automation** di Settings → Deployment Protection, lalu simpan nilainya di Script Property `VERCEL_BYPASS` pada project Apps Script.

Apps Script (`apps-script/`):

1. `sync-hourly.gs`: pasang trigger dengan `installTriggers()`.
2. `bot-hourly.gs`: pasang trigger dengan `installBotTrigger()`, lalu tes dengan `testKirim()`.
3. Script Properties yang dibutuhkan: `BOT_SECRET` dan `VERCEL_BYPASS`.

Kedua file boleh berada di project Apps Script yang sama. Masing-masing fungsi pemasang trigger hanya menghapus trigger miliknya sendiri.
