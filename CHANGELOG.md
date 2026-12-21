# Changelog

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
