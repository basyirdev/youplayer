# Changelog

## 1.0.0
Complete rewrite.

### Added
- **Movies**: local video files with automatic or manual `.srt` / `.vtt` subtitles, direct `.mp4` / `.webm` / `.m3u8` (HLS) links, free movies from the Internet Archive, and Vimeo / Dailymotion links.
- **Spotify remote control**: connect your account (your own Client ID, PKCE sign-in) to control the Spotify app on any device, switch devices, see what's playing and search the full catalog. Pasted links still play in the embed.
- **Internet radio** search (radio-browser.info) and **podcasts** (search, subscribe, episodes, played markers).
- **Local music**: play a whole folder as a queue, or use **Play in YouPlayer** from the Explorer context menu.
- **SoundCloud** links.
- **Plays YouTube, Vimeo, Dailymotion and Internet Archive videos even when your VS Code cannot decode their audio** (missing Opus/AAC). YouPlayer uses the Chrome, Edge or Brave you already have: the video plays in a hidden window and its picture is mirrored into the player, with clicks and keys forwarded. Nothing to install. Setting: `youplayer.playback.useBrowser`.
- **Play in mpv**: when this VS Code cannot decode a video (missing Opus/AAC or HEVC), YouPlayer explains why and can play it in an external mpv window.
- Unified **play / pause / next / previous** from the status bar and shortcuts (`Ctrl+Alt+P`). The queue now **moves on by itself** when a YouTube video or a media file ends.
- **Shuffle**, **repeat all / one**, queue reordering, named **playlists**, and **Continue watching** for anything over 10 minutes.
- Moving the player between the sidebar and the editor keeps your position.
- Search sources: YouTube · Spotify · Movies · Radio · Podcasts.
- **English and Indonesian** interface, following VS Code's display language.

### Changed
- Rewritten in TypeScript with a Preact interface; much faster to load.
- The YouTube helper page now also passes play/pause and progress between YouPlayer and the YouTube player.
- Your favorites, history and queue from 0.2.x are carried over automatically.

### Removed
- The unused Pro license code. Everything is free.

## 0.2.3
### Added
- **Open in browser** button: opens the current video in your default browser. Some VS Code builds ship without the audio/video decoders YouTube needs (VP9, AV1, Opus, AAC), so the embedded player starts but stays black; the browser always works.

## 0.2.2
### Fixed
- YouTube videos failed to play with "Error 153 – Video player configuration error" because VS Code webviews send no referrer. YouTube embeds now load through a tiny static page on GitHub Pages (`basyirdev.github.io/youplayer`); the video ID travels in the URL fragment and is never sent to a server.

## 0.2.1
- Tried a local `127.0.0.1` page for the same problem; newer Chromium blocks webviews from loading local-network pages, so it was replaced in 0.2.2.

## 0.2.0
### Added
- **Sidebar player** with its own Activity Bar icon; the player can still be opened next to the editor ("Open in editor").
- **YouTube search** (bring your own free YouTube Data API key), with thumbnails and channel names.
- **Keyboard shortcuts**: open player, search, next / previous in queue.
- Settings for search: `youplayer.search.maxResults` and `youplayer.search.safeSearch`.
- Commands: *Search YouTube...*, *Set YouTube API Key*, *Open Player in Editor*.
- Thumbnails for YouTube items in favorites, history and queue.

### Changed
- All features are free; nothing is locked behind a license.
- Only one view plays at a time (sidebar or editor), so audio never doubles.
- Completely rewritten Marketplace page with screenshots and a privacy section.

## 0.1.0
- First release: play YouTube, Spotify and Vimeo links in a panel; favorites, history, queue and sleep timer.
