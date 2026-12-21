# YouPlayer

**Movies, YouTube, Spotify, radio, podcasts and your own media files, all inside VS Code.**
A player in your sidebar with a real queue, playlists, resume, subtitles and a sleep timer, so your music or a film is one keystroke away.

![Search results in the YouPlayer sidebar](images/search.png)

## Features

- **YouTube**: search from the sidebar (one-time [API key setup](#youtube-search-setup)) or paste any video, Shorts or playlist link. Play/pause from the status bar, and the queue moves on by itself when a video ends.
- **Spotify**, two ways:
  - Paste a track, album, playlist or podcast link and it plays in the embedded player. No setup needed.
  - **Connect your account** ([setup](#spotify-setup)) to control the Spotify app on any of your devices, switch devices, see what's playing and search the full catalog. Controlling playback needs Spotify Premium.
- **Movies**:
  - **Local video files**: `.mp4`, `.webm`, `.mkv`, `.mov`. Subtitles (`.srt` / `.vtt`) next to the file load automatically, or you can pick one.
  - **Direct links and live streams**: `.mp4`, `.webm`, `.m3u8` (HLS).
  - **Free movie catalog**: search thousands of public-domain and freely licensed films from the [Internet Archive](https://archive.org/details/movies).
  - **Vimeo, Dailymotion** and other embeddable links.
- **Internet radio**: search tens of thousands of stations by name via [radio-browser.info](https://www.radio-browser.info/).
- **Podcasts**: search any show, subscribe, browse episodes. Finished episodes are marked, and the player remembers where you stopped.
- **Local music**: play a whole folder (`.mp3`, `.flac`, `.m4a`, `.ogg`, `.opus`, `.wav`) as a queue, or right-click a media file in the Explorer and choose **Play in YouPlayer**.
- **SoundCloud** links.
- **Queue** with shuffle, repeat (all / one) and reordering. **Playlists** you can name. **Favorites** and **history**.
- **Continue watching**: long videos and episodes (over 10 minutes) pick up where you left off.
- **Sidebar or editor**: open the player next to your editor for a bigger picture. It keeps your position when it moves.
- **Sleep timer** from 15 to 120 minutes. It also pauses Spotify.
- **Export / import** your library as a JSON file.
- **English and Indonesian** interface. It follows your VS Code display language.
- **Private by design**: no telemetry, no account. See [Privacy](#privacy) for what leaves your machine.

![Queue and playlists](images/library.png)

## Getting started

1. Click the **YouPlayer** icon in the Activity Bar (`Ctrl+Alt+Y`, or `Cmd+Alt+Y` on macOS).
2. Pick a source (**YouTube · Spotify · Movies · Radio · Podcasts**), type a search and press **Enter**. Or paste a link, or use 📄 / 📁 to open a file or a folder.
3. Click an item to play it. On each row: ☆ adds it to favorites, ＋ adds it to the queue, ⊕ adds it to a playlist.

Prefer a bigger player? Click **⧉** under the title.

![Player opened next to the editor](images/editor.png)

## YouTube search setup

YouTube has no free search without a key, so YouPlayer uses the official **YouTube Data API v3** with **your own free API key**. You only do this once:

1. Open the [Google Cloud Console](https://console.cloud.google.com/) and create a project, or pick an existing one.
2. Go to **APIs & Services → Library**, search for **YouTube Data API v3** and click **Enable**.
3. Go to **APIs & Services → Credentials → Create credentials → API key**.
4. *(Recommended)* Edit the key and, under **API restrictions**, limit it to **YouTube Data API v3**. Do not add an HTTP referrer or IP restriction: the requests come from VS Code, not from a website.
5. In VS Code, run **YouPlayer: Set YouTube API Key** and paste the key.

The key is kept in VS Code's encrypted **Secret Storage**, never in `settings.json`.

> **Quota:** the free daily quota is 10,000 units and each search costs 100, so about **100 searches a day**. Playing links does not use any quota.

## Spotify setup

Spotify links always play in the embedded player with no setup. To control the Spotify app and search Spotify, connect your account. Spotify requires every app to have its own Client ID, so you create a free one:

1. Go to the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and click **Create app**.
2. Enter any name and description. Under **Redirect URIs**, add exactly:
   ```
   http://127.0.0.1:43827/callback
   ```
   Under **APIs used**, tick **Web API**, then save.
3. Copy the app's **Client ID**.
4. In VS Code, run **YouPlayer: Connect Spotify** (or open the **Spotify** tab), choose **Enter Client ID**, paste it, and sign in in your browser.

Notes:
- **Controlling playback needs Spotify Premium.** Without Premium you can still search; results play in the embedded player.
- Apps in Spotify's *development mode* only work for accounts listed under **User Management** in the dashboard. Your own account is usually there already.
- YouPlayer has no client secret. It uses the PKCE sign-in flow, and your tokens are kept in VS Code's Secret Storage.
- Something must be playing, or recently have played, on one of your Spotify devices (desktop, phone, web player) for remote control to work.

## Videos that need your browser (automatic)

Some VS Code builds cannot decode Opus or AAC audio, which YouTube, Vimeo, Dailymotion and Internet Archive videos use. Without a fix you would see a black player. YouPlayer detects this and plays those videos through a **Chrome, Edge or Brave you already have installed**: the video plays in a hidden browser window (its own temporary profile, no access to your browsing data), the picture is mirrored into the player, and your clicks and keys are forwarded to it. The sound comes out of the browser.

- Nothing to install, and nothing happens when your VS Code can decode the audio itself.
- The browser appears in your taskbar while a video plays and closes when you stop, play something else, or close VS Code. Closing its window stops playback.
- The mirrored picture is a stream of images, so it is a little less sharp and smooth than the embedded player.
- Settings: `youplayer.playback.useBrowser` (`auto` / `always` / `never`) and `youplayer.playback.browserPath`.
- Tested on Windows with Chrome. macOS and Linux are untested.

## External player (mpv)

Some VS Code builds cannot decode the audio YouTube, Vimeo and Dailymotion use (Opus/AAC). The player then shows a notice instead of a black box. Click **Play in mpv** (or **▷** under the title) to play the same item in a separate [mpv](https://mpv.io/) window, which has every codec.

1. Install mpv, for example `winget install mpv` on Windows, `brew install mpv` on macOS, or your package manager on Linux.
2. For **YouTube**, also install [yt-dlp](https://github.com/yt-dlp/yt-dlp), which mpv uses to find the stream.
3. Make sure `mpv` is on your `PATH`, or set `youplayer.external.mpvPath`.

mpv is a separate program that you install and run yourself. YouPlayer only starts it with the link. The same button is offered when a local file or stream fails inside VS Code (for example HEVC video).

## Commands

Open the Command Palette (`Ctrl+Shift+P`) and type **YouPlayer**.

| Command | What it does |
|---|---|
| **Open Player** / **Open Player in Editor** | Show the sidebar player, or open it next to the editor |
| **Search...** | Search YouTube, Spotify, movies, radio or podcasts |
| **Play URL...** | Play a link (pre-filled from your clipboard) |
| **Open Media File...** / **Play Folder...** | Play local files, or a whole folder as a queue |
| **Play / Pause**, **Next**, **Previous**, **Stop** | Playback controls |
| **Toggle Shuffle** / **Cycle Repeat** | Queue modes |
| **Sleep Timer** | Stop playback after a set time |
| **Set YouTube API Key** | Save your key for YouTube search |
| **Connect / Disconnect Spotify** | Link or unlink your Spotify account |
| **Export / Import Library** | Back up or restore favorites, queue, playlists and podcast subscriptions |

## Keyboard shortcuts

| Action | Windows / Linux | macOS |
|---|---|---|
| Open player | `Ctrl+Alt+Y` | `Cmd+Alt+Y` |
| Search | `Ctrl+Alt+S` | `Cmd+Alt+S` |
| Play / pause | `Ctrl+Alt+P` | `Cmd+Alt+P` |
| Next | `Ctrl+Alt+.` | `Cmd+Alt+.` |
| Previous | `Ctrl+Alt+,` | `Cmd+Alt+,` |

To change any shortcut, open **Keyboard Shortcuts** (`Ctrl+K Ctrl+S`) and search for "YouPlayer".

## Settings

| Setting | Default | Description |
|---|---|---|
| `youplayer.search.maxResults` | `15` | Results per search (1–25). Does not change the YouTube quota cost. |
| `youplayer.search.safeSearch` | `moderate` | YouTube SafeSearch: `none`, `moderate` or `strict`. |
| `youplayer.spotify.clientId` | | Client ID of your own Spotify app ([setup](#spotify-setup)). |
| `youplayer.external.mpvPath` | | Path to `mpv` for [Play in mpv](#external-player-mpv). Empty = use `mpv` from PATH. |

## Known limitations

- **Netflix, Disney+, Prime Video and other DRM services cannot work.** VS Code has no DRM (Widevine) support. For the same reason, Spotify cannot play full tracks *inside* VS Code; YouPlayer controls your Spotify app instead.
- **Video and audio codecs depend on your VS Code build.** H.264 video and MP3 audio normally play, but some builds (including some official Windows builds) cannot decode **AAC, Opus or HEVC (H.265)**. Local files that use them, which includes most `.mp4` and `.mkv` movies, may then play without sound or not at all, and YouPlayer cannot convert them. Use **Play in mpv** or your system player for those files. YouTube, Vimeo, Dailymotion and Internet Archive videos are not affected: they play through your browser (see above).
- **Only `https://` streams** play. Plain `http://` radio stations and podcast files are tried over https, and fail if the server doesn't support it.
- **Twitch** blocks being embedded in VS Code.
- Some YouTube videos **disallow embedding**. YouPlayer then offers to open them in your browser.
- Play/pause from the status bar and auto-advance work for YouTube and native media (files, streams, radio, podcasts). Spotify, Vimeo, SoundCloud, Dailymotion and Archive embeds use their own controls.

## Privacy

YouPlayer has **no telemetry** and no account of its own. Here is everything that leaves your machine:

- **Embedded players** (YouTube, Spotify, Vimeo, SoundCloud, Dailymotion, Internet Archive) load inside the view and follow those services' own terms and privacy policies, including their cookies.
- **YouTube playback** goes through a small static page on GitHub Pages (`basyirdev.github.io/youplayer`, source in [`docs/player.html`](docs/player.html)). YouTube refuses embeds that send no referrer, and this page passes play/pause and progress between the view and the YouTube player. The video ID is in the URL fragment (`#…`), which browsers never send to the server. GitHub may still log that the page was requested.
- **Searches** send your search text to the source you picked: Google's YouTube Data API (with your API key), Spotify's Web API, the Internet Archive, radio-browser.info, or the Apple iTunes Search API (podcasts).
- **Podcast feeds** are downloaded from the podcast's own server. **Titles** of pasted links come from the services' public oEmbed endpoints.
- **Spotify remote control** talks to Spotify's Web API with your own sign-in.
- **Local files** never leave your machine.

Favorites, history, queue, playlists and podcast subscriptions are stored locally in VS Code. YouPlayer does not host, download or re-stream any media.

## Disclaimer

YouPlayer is an independent project. It is **not affiliated with, endorsed by or sponsored by** YouTube, Google, Spotify, Vimeo, SoundCloud, Dailymotion, the Internet Archive, radio-browser.info or Apple. All trademarks belong to their owners. Only play content you have the right to watch or listen to.

## Feedback

Found a bug or have an idea? [Open an issue](https://github.com/basyirdev/youplayer/issues).

## License

Free to use. Source-available but **not open source**: see the license text included with the extension. Redistribution and modification are not permitted.

---

## 🇮🇩 Ringkasan (Bahasa Indonesia)

YouPlayer memutar **film, YouTube, Spotify, radio, podcast, dan file media Anda sendiri langsung di VS Code**, lengkap dengan antrean, playlist, lanjutkan tontonan, subtitle, dan sleep timer. Antarmukanya mengikuti bahasa VS Code (Indonesia atau Inggris).

- Klik ikon **YouPlayer** di Activity Bar atau tekan `Ctrl+Alt+Y`. Pilih sumber, ketik kata kunci, lalu Enter. Bisa juga tempel link atau buka file/folder lewat 📄 / 📁.
- **Film**: file lokal (+ subtitle .srt/.vtt otomatis), link .mp4/.m3u8, dan katalog film gratis legal dari Internet Archive.
- **YouTube**: pencarian butuh **API key gratis** milik Anda sendiri (cukup sekali), lihat [langkahnya](#youtube-search-setup).
- **Spotify**: link selalu bisa diputar di player embed. Hubungkan akun ([panduan](#spotify-setup)) untuk mengendalikan aplikasi Spotify dan mencari katalog; kontrol playback butuh Premium.
- Netflix dan layanan ber-DRM lain tidak bisa didukung. File HEVC/AC3/DTS ditawarkan untuk dibuka di pemutar sistem.
