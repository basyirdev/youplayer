# Execution state: YouPlayer 1.0 (rombak total)

Branch: `feat/v1-rewrite`. Rencana: Fase 0–5 (fondasi, player native, relay YouTube, sumber tambahan, Spotify, i18n/rilis).

## Selesai (2026-12-21)
- Fase 0–5 terimplementasi: TS + esbuild + Preact, lisensi dihapus, migrasi state 0.2.x, player native (file/URL/HLS/subtitle/resume),
  queue shuffle/repeat/reorder, playlist, wrapper YouTube v6 (IFrame API relay), Archive/radio/podcast/SoundCloud/Dailymotion,
  Spotify PKCE + remote, i18n EN/ID, README/CHANGELOG/DEVELOPING.
- Review keamanan (OAuth, postMessage, file lokal, RSS) selesai; 3 temuan penting + 4 nit sudah diperbaiki dan dites.
- Verifikasi otomatis: `npm run typecheck`, `npm test` (unit + cakupan l10n + hash CSP), smoke test host dengan modul vscode tiruan, render UI di Chrome headless.

## Belum / perlu manusia
- Uji manual di Extension Development Host (F5): codec nyata, autoplay, PiP, Spotify login sungguhan, YouTube relay.
- `docs/player.html` v6 harus di-push ke GitHub Pages sebelum relay YouTube bisa diuji/dirilis.
- Screenshot `images/*.png` baru untuk Marketplace.
