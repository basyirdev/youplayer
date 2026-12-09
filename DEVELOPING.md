# Catatan pengembang (tidak ikut paket extension)

## Jalankan
Buka folder ini di VS Code → **F5** → di jendela baru klik ikon YouPlayer di Activity Bar.
Tes logika: `npm test`.

## Build & publish
```
npx @vscode/vsce package        # menghasilkan youplayer-<versi>.vsix
```
Upload manual: marketplace.visualstudio.com/manage → publisher → **New extension → Visual Studio Code**
(bukan "Visual Studio" — salah jenis menghasilkan error `Value cannot be null. Parameter name: v1`).
Naikkan `version` di package.json dan tambah entri di CHANGELOG.md sebelum tiap rilis.
Gambar di README dirujuk relatif (`images/`) dan diubah `vsce` menjadi URL GitHub, jadi **push dulu ke GitHub** sebelum upload.

Gambar `images/*.png` dibuat dengan merender `media/panel.*` asli di Chrome headless memakai data contoh fiktif.

## Pencarian
`search.js` memanggil YouTube Data API v3 `search.list` (100 unit kuota per pencarian) dengan key milik pengguna
(SecretStorage `ytKey`). Jangan menanam key bersama di kode: akan bocor dan kuotanya habis.

## Mode berbayar (nonaktif)
Kode langganan (tier Free dengan batas vs Pro) ada tapi **mati selama `CONFIG` di `licensing.js` kosong**:
semua fitur terbuka dan semua tampilan lisensi disembunyikan. Mengisi `CONFIG` menyalakannya: Free dibatasi
(riwayat 10, favorit 5, tanpa queue/sleep timer/export), Pro membuka semuanya.

Polar.sh menolak produk ini (YouTube/Spotify = konten pihak ketiga), jadi periksa dulu syarat YouTube dan Spotify
serta penyedia pembayaran yang akan dipakai sebelum menyalakannya. Backend lisensi saat ini memakai API
customer-portal Polar (`organizationId`, `checkoutUrl`, opsional `benefitId`; sandbox: `https://sandbox-api.polar.sh`).
