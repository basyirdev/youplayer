# YouPlayer

**Search and play YouTube, Spotify and Vimeo without leaving VS Code.**
A compact player in your sidebar, with favorites, history, a queue and a sleep timer — so your focus music stays one keystroke away.

![Search results in the YouPlayer sidebar](images/search.png)

## Features

- **Search YouTube** right from the sidebar — no need to open a browser or copy links (one-time [API key setup](#youtube-search-setup)).
- **Or paste a link** — YouTube videos, Shorts and playlists, Spotify tracks / albums / playlists / podcasts, and Vimeo videos.
- **Sidebar player** in the Activity Bar, or **open it next to your editor** for a bigger picture.
- **Keeps playing** while you switch files or collapse the sidebar.
- **Favorites, history and queue** with thumbnails, plus next / previous buttons in the status bar.
- **Sleep timer** — stop playback automatically after 15 to 120 minutes.
- **Export / import** your library as a JSON file.
- **Private by design** — no telemetry, no account, nothing is uploaded except what the embedded players and your searches need ([details](#privacy)).

![Queue and sleep timer](images/library.png)

## Getting started

1. Click the **YouPlayer** icon in the Activity Bar (or press `Ctrl+Alt+Y`, `Cmd+Alt+Y` on macOS).
2. Type a search term and press **Enter**, or paste a YouTube / Spotify / Vimeo link.
3. Click a result to play it. Use ☆ to favorite it and **＋** to add it to the queue.

Prefer a larger player? Click **Open in editor** at the bottom of the view.

![Player opened next to the editor](images/editor.png)

## YouTube search setup

YouTube does not offer free search without a key, so YouPlayer uses the official **YouTube Data API v3** with **your own free API key**. You only do this once:

1. Open the [Google Cloud Console](https://console.cloud.google.com/) and create (or pick) a project.
2. Go to **APIs & Services → Library**, search for **YouTube Data API v3** and click **Enable**.
3. Go to **APIs & Services → Credentials → Create credentials → API key**.
4. *(Recommended)* Edit the key and, under **API restrictions**, restrict it to **YouTube Data API v3**. Do not add an HTTP referrer or IP restriction — requests come from VS Code, not from a website.
5. In VS Code run **YouPlayer: Set YouTube API Key** and paste the key.

Your key is kept in VS Code's encrypted **Secret Storage**, never in `settings.json`.

> **Quota:** the free daily quota is 10,000 units and every search costs 100 units — roughly **100 searches per day**. Playing links you paste does not use any quota.

Search currently covers **YouTube only**. Spotify and Vimeo links can be pasted and played.

## Commands

Open the Command Palette (`Ctrl+Shift+P`) and type **YouPlayer**.

| Command | What it does |
|---|---|
| **YouPlayer: Open Player** | Show the sidebar player |
| **YouPlayer: Open Player in Editor** | Open the player next to your editor |
| **YouPlayer: Search YouTube...** | Search from the Command Palette |
| **YouPlayer: Play URL...** | Play a YouTube / Spotify / Vimeo link (pre-filled from your clipboard) |
| **YouPlayer: Set YouTube API Key** | Save your API key for search |
| **YouPlayer: Next / Previous in Queue** | Move through your queue |
| **YouPlayer: Sleep Timer** | Stop playback after a set time |
| **YouPlayer: Export / Import Library** | Back up or restore favorites and queue |

## Keyboard shortcuts

| Action | Windows / Linux | macOS |
|---|---|---|
| Open player | `Ctrl+Alt+Y` | `Cmd+Alt+Y` |
| Search YouTube | `Ctrl+Alt+S` | `Cmd+Alt+S` |
| Next in queue | `Ctrl+Alt+.` | `Cmd+Alt+.` |
| Previous in queue | `Ctrl+Alt+,` | `Cmd+Alt+,` |

You can change any of them in **Keyboard Shortcuts** (`Ctrl+K Ctrl+S`) by searching for "YouPlayer".

## Settings

| Setting | Default | Description |
|---|---|---|
| `youplayer.search.maxResults` | `10` | Results per search (1–25). Does not change quota cost. |
| `youplayer.search.safeSearch` | `moderate` | YouTube SafeSearch level: `none`, `moderate` or `strict`. |

## Requirements

- VS Code **1.85** or newer
- An internet connection
- A free YouTube Data API key — only if you want to use search

## Known limitations

- **Netflix, Disney+ and other DRM streaming sites do not work.** They block embedding.
- **Spotify** plays 30-second previews unless you are signed in to Spotify inside the embedded player.
- Some YouTube videos **disallow embedding** and will not play. YouTube may also show an error on some systems; if so, open the video in your browser.
- The queue does not advance automatically when a track ends (embedded players do not report this); use the next button. Playlist links advance by themselves inside the player.
- If you open the editor view while something is playing, playback restarts there from the beginning.
- The interface is currently in **Indonesian** only.

## Privacy

YouPlayer has **no telemetry** and no account. Here is everything that leaves your machine:

- **Embedded players** (YouTube, Spotify, Vimeo) load inside the view and are subject to those services' own terms and privacy policies, including their cookies.
- **YouTube playback** goes through a small static page on GitHub Pages (`basyirdev.github.io/youplayer`, source in [`docs/player.html`](docs/player.html)) because YouTube refuses embeds that send no referrer. The video ID is in the URL fragment (`#…`), which browsers never send to the server; GitHub may still log that the page was requested.
- **Titles** of pasted links are fetched from the services' public oEmbed endpoints.
- **Searches** send your query and your API key to Google's YouTube Data API.

Favorites, history and queue are stored locally in VS Code. YouPlayer does not host, download or re-stream any media.

## Disclaimer

YouPlayer is an independent project. It is **not affiliated with, endorsed by or sponsored by** YouTube, Google, Spotify or Vimeo. All trademarks belong to their respective owners.

## Feedback

Found a bug or have an idea? [Open an issue](https://github.com/basyirdev/youplayer/issues).

## License

Free to use. Source-available but **not open source** — see the license text included with the extension. Redistribution and modification are not permitted.

---

## 🇮🇩 Ringkasan (Bahasa Indonesia)

YouPlayer memutar **YouTube, Spotify, dan Vimeo langsung di VS Code**: pemutar di sidebar, pencarian YouTube, favorit, riwayat, queue, dan sleep timer.

- Klik ikon **YouPlayer** di Activity Bar atau tekan `Ctrl+Alt+Y`.
- Ketik kata kunci lalu Enter untuk mencari, atau tempel link.
- Pencarian YouTube butuh **API key gratis** milik Anda sendiri (sekali saja) — ikuti [langkah di atas](#youtube-search-setup), lalu jalankan **YouPlayer: Set YouTube API Key**. Kuota gratis kira-kira 100 pencarian per hari.
- Netflix dan layanan berDRM lain tidak didukung. Antarmuka saat ini berbahasa Indonesia.
