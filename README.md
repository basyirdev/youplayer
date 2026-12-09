# YouPlayer

Putar YouTube, Spotify, Vimeo, atau URL embed lain di panel VS Code.

| | Free | Pro (langganan) |
|---|---|---|
| Putar YouTube / Spotify / Vimeo / URL embed | ✓ | ✓ |
| Riwayat | 10 terakhir | 200 |
| Favorit | 5 | tak terbatas |
| Queue + tombol next/prev (status bar) | – | ✓ |
| Sleep timer | – | ✓ |
| Export / import library | – | ✓ |

## Jalankan (dev)
Buka folder ini di VS Code → **F5** → di jendela baru: `Ctrl+Shift+P` → **YouPlayer: Open Player**.
Tes logika: `npm test`.

## Mengaktifkan langganan (sekali, oleh pemilik extension)
1. Buat akun di [Lemon Squeezy](https://www.lemonsqueezy.com), buat produk **Subscription** dengan **License keys** aktif (activation limit mis. 3).
2. Isi `CONFIG` di `licensing.js`: `checkoutUrl` (link checkout produk) dan `productId` (angka ID produk).
3. Pembeli membayar → menerima license key → `YouPlayer: Enter License Key`. Langganan berhenti → key expired → kembali ke Free setelah validasi berikutnya.

Validasi ulang tiap ≥12 jam; offline tetap Pro sampai 7 hari sejak validasi terakhir.

## Publish
`npx @vscode/vsce package` → `.vsix`; ganti `publisher` di package.json untuk Marketplace.

## Batasan yang perlu diketahui
- Netflix/Disney+/dll. memblokir iframe + DRM → tidak bisa.
- Spotify embed memutar preview 30 detik kecuali pengguna login Spotify (Premium = penuh).
- Pembatasan Pro ada di kode JS extension yang terbaca publik, jadi bisa dibobol orang yang mau mengedit. Cukup untuk menjaga orang jujur; bukan DRM.
- Queue tidak auto-lanjut saat lagu selesai (embed tidak memberi event itu); pakai Next. Link playlist YouTube/Spotify lanjut sendiri di dalam player.
