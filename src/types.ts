// Tipe bersama extension host <-> webview.

/** embed = diputar di iframe; native = <video> (file lokal, URL langsung, HLS, radio, podcast); feed = acara podcast (dibuka, bukan diputar) */
export type Kind =
  | 'youtube' | 'spotify' | 'vimeo' | 'soundcloud' | 'dailymotion' | 'archive' | 'web'
  | 'video' | 'audio' | 'radio' | 'podcast'
  | 'feed';

export interface MediaItem {
  id: string;
  kind: Kind;
  /** URL asli (https://… atau file://…) */
  url: string;
  title: string;
  /** iframe src (embed) */
  embed?: string;
  /** media src (native); file:// untuk lokal */
  src?: string;
  by?: string;
  thumb?: string;
  hls?: boolean;
  /** spotify:track:… untuk remote control */
  uri?: string;
  date?: string;
}

export type Repeat = 'off' | 'all' | 'one';

export interface Playlist { name: string; items: MediaItem[] }
export interface Resume { item: MediaItem; t: number; d: number }
export interface Podcast { feed: string; title: string; thumb?: string; by?: string }

export interface Lib {
  v: 2;
  history: MediaItem[];
  favorites: MediaItem[];
  queue: MediaItem[];
  index: number;
  playlists: Playlist[];
  resume: Resume[];
  podcasts: Podcast[];
  done: string[];
  shuffle: boolean;
  repeat: Repeat;
}

export type Source = 'youtube' | 'spotify' | 'archive' | 'radio' | 'podcast';

export interface SpotifyState {
  configured: boolean;
  connected: boolean;
  playing?: boolean;
  track?: { title: string; by: string; thumb?: string; url?: string };
  device?: string;
  devices: { id: string; name: string; active: boolean }[];
}

/** Input dari canvas mirror (koordinat 0..1 relatif ke gambar) atau perintah pemutar. */
export type MirrorEvent =
  | { k: 'move' | 'down' | 'up'; x: number; y: number; b?: number }
  | { k: 'wheel'; x: number; y: number; dx: number; dy: number }
  | { k: 'key'; down: boolean; key: string; code: string }
  | { k: 'toggle' | 'sync' }
  | { k: 'seek'; d: number };

export interface NowPlaying extends MediaItem {
  /** Diputar di jendela browser tersembunyi, gambarnya disalin ke view (VS Code ini tak bisa decode audionya) */
  mirror?: boolean;
  /** URL yang dimuat view ini (iframe atau media src) */
  play: string;
  native: boolean;
  start: number;
  vtt?: string;
}

export interface ViewState {
  now: NowPlaying | null;
  seq: number;
  player: boolean;
  inEditor: boolean;
  playing: boolean;
  source: Source;
  results: MediaItem[];
  searchMsg: string;
  searchId: number;
  lib: Lib;
  episodes: { feed: string; title: string; thumb?: string; items: MediaItem[] } | null;
  spotify: SpotifyState;
  sleepAt: number;
  l10n: Record<string, string> | undefined;
}

export type ToHost =
  | { type: 'ready' }
  | { type: 'caps'; av: boolean }
  | { type: 'mirror'; ev: MirrorEvent }
  | { type: 'play'; id: string }
  | { type: 'playUrl'; url: string }
  | { type: 'search'; source: Source; q: string }
  | { type: 'source'; source: Source }
  | { type: 'fav' | 'queueAdd' | 'addToPlaylist' | 'resumeRemove'; id: string }
  | { type: 'queueRemove' | 'queuePlay' | 'plPlay' | 'plRename' | 'plDelete'; i: number }
  | { type: 'queueMove'; i: number; d: number }
  | { type: 'plRemove'; i: number; j: number }
  | { type: 'openFeed'; id: string }
  | { type: 'unsubscribe'; feed: string }
  | { type: 'status'; t: number; d: number; playing: boolean }
  | { type: 'mediaError'; msg: string }
  | { type: 'sleep'; min: number }
  | { type: 'spotify'; action: 'toggle' | 'next' | 'prev' | 'device' | 'connect' | 'disconnect' | 'setup'; v?: string }
  | { type: 'queueClear' | 'next' | 'prev' | 'ended' | 'shuffle' | 'repeat' | 'clearHistory' | 'openEditor'
      | 'openExternal' | 'openMpv' | 'openFile' | 'openFolder' | 'loadSubs' | 'plCreate' | 'subscribe' | 'closeFeed' | 'setApiKey' | 'stop' };

export type ToView =
  | { type: 'state'; state: ViewState }
  | { type: 'frame'; data: string }
  | { type: 'cmd'; cmd: 'toggle' | 'seek'; v?: number };
