# Catatan pengembang (tidak ikut paket extension)

## Jalankan
`npm install`, lalu buka folder ini di VS Code → **F5** (menjalankan `npm run build` dulu) → di jendela baru klik ikon YouPlayer.
Selama dev: `npm run watch`. Cek: `npm run typecheck && npm test` (= `.claude/check.sh`).

## Struktur
- `src/extension.ts` host: state, view (sidebar + panel editor, hanya satu yang memegang player), command, Spotify OAuth, file lokal.
- `src/webview/` UI Preact. `player.tsx` = `<video>` native (+ hls.js) atau iframe embed.
- `src/media.ts`, `src/library.ts`, `src/subtitles.ts` murni + test `*.test.ts` (Node 24 type stripping, tanpa framework).
- `src/sources/` YouTube, Internet Archive, radio-browser, podcast (iTunes + RSS), Spotify Web API.
- `docs/player.html` halaman pembungkus YouTube di GitHub Pages.

## Halaman YouTube (GitHub Pages)
YouTube menolak embed tanpa Referer (Error 153), jadi embed dibungkus `docs/player.html` yang juga me-relay event
IFrame API (waktu, selesai, error) dan menerima perintah play/pause/seek. **Push `docs/` ke `main` (GitHub Pages)
sebelum merilis versi yang memakainya.** Mengubah `<script>`-nya = hitung ulang hash CSP; `src/player-page.test.ts`
gagal dan mencetak hash baru. Naikkan `?v=` di `PLAYER_PAGE` (`src/media.ts`) bila perilaku halaman berubah.

## String UI (EN/ID)
Kunci = teks Inggris. Host: `vscode.l10n.t(...)`; webview: `t(...)` dengan bundle yang sama (`l10n/bundle.l10n.id.json`).
`package.json` memakai `%kunci%` dari `package.nls.json` / `package.nls.id.json`. `src/l10n.test.ts` gagal bila ada string tanpa terjemahan.

## Build & publish
```
npx @vscode/vsce package        # vscode:prepublish membangun bundle produksi
```
Upload manual: marketplace.visualstudio.com/manage → publisher → **New extension → Visual Studio Code**.
Naikkan `version` + entri CHANGELOG sebelum tiap rilis. Gambar README relatif (`images/`) diubah `vsce` jadi URL GitHub: push dulu.
Gambar `images/*.png` dibuat dengan merender `dist/webview.*` di Chrome headless memakai `acquireVsCodeApi` tiruan + data contoh fiktif.

## Pencarian & Spotify
- YouTube: Data API v3 `search.list` (100 unit/pencarian), key milik pengguna (SecretStorage `ytKey`). Jangan menanam key bersama.
- Spotify: Client ID milik pengguna (setting `youplayer.spotify.clientId`), PKCE, redirect loopback `http://127.0.0.1:43827/callback`
  (port tetap; harus sama persis dengan yang didaftarkan pengguna). Token di SecretStorage `spotify`.
