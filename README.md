# YouPlayer

Putar YouTube, Spotify, Vimeo, atau URL embed lain di panel VS Code.

## Fitur (gratis)
- Putar YouTube / Spotify / Vimeo / URL embed di panel samping
- Riwayat, favorit, queue dengan tombol next/prev (status bar), sleep timer
- Export / import library

Hanya menampilkan player resmi layanan tersebut; tidak menyimpan atau me-restream media.

## Mode berbayar (nonaktif)
Kode langganan (tier Free dengan batas vs Pro) sudah ada tapi **mati selama `CONFIG` di `licensing.js` kosong**:
semua fitur terbuka dan semua tampilan lisensi disembunyikan. Mengisi `CONFIG` menyalakannya: Free dibatasi
(riwayat 10, favorit 5, tanpa queue/sleep timer/export), Pro membuka semuanya. Polar menolak produk ini
(YouTube/Spotify = konten pihak ketiga), jadi periksa dulu syarat YouTube dan Spotify serta penyedia
pembayaran yang akan dipakai sebelum menyalakannya.

## Jalankan (dev)
Buka folder ini di VS Code → **F5** → di jendela baru: `Ctrl+Shift+P` → **YouPlayer: Open Player**.
Tes logika: `npm test`.

## Menyalakan langganan (opsional, lihat peringatan di atas)
Pembayaran lewat [Polar.sh](https://polar.sh) (Merchant of Record; payout via Stripe Connect).
1. Buat akun + organization di Polar, lalu produk **Subscription** (Pro).
2. Catalog → Benefits → buat benefit **License Keys** (activation limit mis. 3), pasang ke produk Pro.
3. Isi `CONFIG` di `licensing.js`: `organizationId` (Settings → Identifiers), `checkoutUrl` (link checkout produk), dan opsional `benefitId`.
4. Pembeli membayar → menerima license key → `YouPlayer: Enter License Key`. Langganan berhenti → key di-revoke → kembali ke Free setelah validasi berikutnya.

Uji coba tanpa uang sungguhan: pakai sandbox Polar (`api: 'https://sandbox-api.polar.sh'` + `organizationId` milik org sandbox), lalu kembalikan ke `https://api.polar.sh` sebelum rilis.

Validasi ulang tiap ≥12 jam; offline tetap Pro sampai 7 hari sejak validasi terakhir.

## Publish
`npx @vscode/vsce package` → `.vsix`; ganti `publisher` di package.json untuk Marketplace.

## Batasan yang perlu diketahui
- Netflix/Disney+/dll. memblokir iframe + DRM → tidak bisa.
- Spotify embed memutar preview 30 detik kecuali pengguna login Spotify (Premium = penuh).
- Pembatasan Pro ada di kode JS extension yang terbaca publik, jadi bisa dibobol orang yang mau mengedit. Cukup untuk menjaga orang jujur; bukan DRM.
- Queue tidak auto-lanjut saat lagu selesai (embed tidak memberi event itu); pakai Next. Link playlist YouTube/Spotify lanjut sendiri di dalam player.
