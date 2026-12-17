# Changelog

## 0.2.1
### Fixed
- YouTube videos failed to play with "Error 153 – Video player configuration error". The YouTube embed is now served from a small local page (127.0.0.1) so YouTube receives the referrer it requires.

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
