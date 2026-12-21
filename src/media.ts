// URL / file -> MediaItem. Murni (tanpa vscode) supaya bisa dites.
import type { Kind, MediaItem } from './types.ts';

const ID = /^[\w-]+$/;
const ytThumb = (id: string) => 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg';

export const VIDEO_EXT = ['mp4', 'm4v', 'webm', 'mkv', 'mov', 'ogv'];
export const AUDIO_EXT = ['mp3', 'm4a', 'aac', 'flac', 'ogg', 'oga', 'opus', 'wav'];
export const NATIVE_KINDS: Kind[] = ['video', 'audio', 'radio', 'podcast'];
export const isNative = (k: Kind) => NATIVE_KINDS.includes(k);

const ext = (path: string) => (/\.([a-z0-9]+)$/i.exec(path)?.[1] || '').toLowerCase();
export const kindOf = (path: string): 'video' | 'audio' | 'hls' | null => {
  const e = ext(path);
  return VIDEO_EXT.includes(e) ? 'video' : AUDIO_EXT.includes(e) ? 'audio' : e === 'm3u8' ? 'hls' : null;
};

export function parse(raw: string): MediaItem {
  const u = new URL(String(raw).trim());
  if (u.protocol !== 'https:') throw new Error('https only');
  const h = u.hostname.replace(/^(www|m)\./, '');
  const base = { url: u.href, title: u.hostname };
  const embed = (kind: Kind, src: string, thumb?: string): MediaItem =>
    ({ ...base, id: src, kind, embed: src, ...(thumb && { thumb }) });

  const direct = kindOf(u.pathname);
  if (direct) return { ...base, id: u.href, kind: direct === 'audio' ? 'audio' : 'video', src: u.href, ...(direct === 'hls' && { hls: true }), title: decodeURIComponent(u.pathname.split('/').pop() || u.hostname) };

  if (h === 'youtu.be' && ID.test(u.pathname.slice(1)))
    return embed('youtube', 'https://www.youtube.com/embed/' + u.pathname.slice(1), ytThumb(u.pathname.slice(1)));
  if (h === 'youtube.com' || h === 'music.youtube.com') {
    const v = u.searchParams.get('v'), list = u.searchParams.get('list');
    const id = v || /^\/(?:shorts|embed|live)\/([\w-]+)/.exec(u.pathname)?.[1];
    if (id && ID.test(id))
      return embed('youtube', 'https://www.youtube.com/embed/' + id + (list && ID.test(list) ? '?list=' + list : ''), ytThumb(id));
    if (list && ID.test(list)) return embed('youtube', 'https://www.youtube.com/embed/videoseries?list=' + list);
  }
  if (h === 'open.spotify.com') {
    const p = u.pathname.replace(/^\/intl-[\w-]+/, '');
    return embed('spotify', 'https://open.spotify.com' + (p.startsWith('/embed') ? '' : '/embed') + p);
  }
  if (h === 'vimeo.com') {
    const m = /^\/(\d+)/.exec(u.pathname);
    if (m) return embed('vimeo', 'https://player.vimeo.com/video/' + m[1]);
  }
  if (h === 'soundcloud.com' && u.pathname.length > 1)
    return embed('soundcloud', 'https://w.soundcloud.com/player/?visual=true&url=' + encodeURIComponent('https://soundcloud.com' + u.pathname));
  if (h === 'dailymotion.com' || h === 'dai.ly') {
    const id = h === 'dai.ly' ? u.pathname.slice(1) : /^\/(?:video|embed\/video)\/([a-zA-Z0-9]+)/.exec(u.pathname)?.[1];
    if (id && ID.test(id)) return embed('dailymotion', 'https://www.dailymotion.com/embed/video/' + id, 'https://www.dailymotion.com/thumbnail/video/' + id);
  }
  if (h === 'archive.org') {
    const id = /^\/(?:details|embed)\/([\w.-]+)/.exec(u.pathname)?.[1];
    if (id) return embed('archive', 'https://archive.org/embed/' + id, 'https://archive.org/services/img/' + id);
  }
  return embed('web', u.href);
}

/** file:///… -> item lokal */
export function fileItem(uri: string): MediaItem {
  const u = new URL(uri);
  if (u.protocol !== 'file:') throw new Error('file only');
  const name = decodeURIComponent(u.pathname.split('/').pop() || '');
  const k = kindOf(name);
  if (k !== 'video' && k !== 'audio') throw new Error('unsupported file');
  return { id: u.href, kind: k, url: u.href, src: u.href, title: name.replace(/\.[^.]+$/, '') };
}

/** Item dengan src native tanpa ekstensi yang jelas (stream radio, enclosure podcast). */
export function streamItem(kind: 'radio' | 'podcast', url: string, meta: Partial<MediaItem>): MediaItem {
  const u = new URL(url.replace(/^http:/, 'https:')); // webview memblok mixed content; coba https
  if (u.protocol !== 'https:') throw new Error('https only');
  return { title: u.hostname, ...meta, id: u.href, kind, url: u.href, src: u.href, ...(/\.m3u8$/i.test(u.pathname) && { hls: true }) };
}

const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const https = (v: unknown) => (typeof v === 'string' && v.startsWith('https://') ? v.slice(0, 500) : undefined);

/** Bangun ulang item dari data tak dipercaya (state lama, file import): URL di-parse ulang, teks dipotong. null = buang. */
export function revive(x: any): MediaItem | null {
  if (!x || typeof x.url !== 'string') return null;
  try {
    const it = x.url.startsWith('file:') ? fileItem(x.url)
      : x.kind === 'radio' || x.kind === 'podcast' ? streamItem(x.kind, x.url, {})
      : parse(x.url);
    const title = str(x.title) || it.title;
    const by = str(x.by), thumb = https(x.thumb) || it.thumb, uri = str(x.uri);
    return { ...it, title, ...(by && { by }), ...(thumb && { thumb }), ...(/^spotify:[a-z]+:\w+$/.test(uri) && { uri }) };
  } catch { return null; }
}

/** Argumen mpv untuk item. URL selalu dari parse/fileItem/streamItem (https atau file:), `--` mencegah dibaca sebagai opsi. */
export function mpvArgs(item: MediaItem, fsPath?: string): string[] {
  const target = item.url.startsWith('file:') ? fsPath : item.url;
  if (!target) throw new Error('no target');
  return ['--force-window=yes', '--title=' + item.title.replace(/[\r\n]/g, ' '), '--', target];
}

const OEMBED: Partial<Record<Kind, string>> = {
  youtube: 'https://www.youtube.com/oembed?format=json&url=',
  spotify: 'https://open.spotify.com/oembed?url=',
  vimeo: 'https://vimeo.com/api/oembed.json?url=',
  soundcloud: 'https://soundcloud.com/oembed?format=json&url=',
  dailymotion: 'https://www.dailymotion.com/services/oembed?url=',
};

/** Judul + thumbnail lewat oEmbed; gagal/offline -> apa adanya. */
export async function enrich(item: MediaItem): Promise<Pick<MediaItem, 'title' | 'thumb' | 'by'>> {
  const ep = OEMBED[item.kind];
  const cur = { title: item.title, thumb: item.thumb, by: item.by };
  if (!ep || item.title !== new URL(item.url).hostname) return cur;
  try {
    const r = await fetch(ep + encodeURIComponent(item.url), { signal: AbortSignal.timeout(4000) });
    const d: any = await r.json();
    return { title: str(d.title) || cur.title, thumb: cur.thumb || https(d.thumbnail_url), by: cur.by || str(d.author_name) || undefined };
  } catch { return cur; }
}

// Embed YouTube langsung gagal di webview (Error 153: tak ada Referer). Jadi dibungkus halaman statis https
// (docs/player.html di GitHub Pages) yang juga me-relay event/perintah IFrame API. ID video ada di #fragment.
export const PLAYER_ORIGIN = 'https://basyirdev.github.io';
export const PLAYER_PAGE = PLAYER_ORIGIN + '/youplayer/player.html?v=6';
const YT_EMBED = 'https://www.youtube.com/embed/';

/** URL embed untuk halaman top-level di browser sungguhan (tanpa pembungkus GitHub Pages): autoplay + posisi mulai. */
export function mirrorUrl(embed: string, start = 0): string {
  if (!embed.startsWith(YT_EMBED)) return playerUrl(embed, start);
  const u = new URL(embed);
  u.searchParams.set('autoplay', '1'); u.searchParams.set('rel', '0');
  if (Math.floor(start) > 0) u.searchParams.set('start', String(Math.floor(start)));
  return u.href;
}

/** URL iframe final untuk embed, dengan autoplay + posisi mulai (detik). */
export function playerUrl(embed: string, start = 0): string {
  const s = Math.floor(start);
  if (embed.startsWith(YT_EMBED)) {
    const rest = embed.slice(YT_EMBED.length);
    return PLAYER_PAGE + '#' + rest + (s > 0 ? (rest.includes('?') ? '&' : '?') + 'start=' + s : '');
  }
  const u = new URL(embed);
  if (u.hostname === 'player.vimeo.com') { u.searchParams.set('autoplay', '1'); if (s) u.hash = 't=' + s + 's'; }
  else if (u.hostname === 'www.dailymotion.com') { u.searchParams.set('autoplay', '1'); if (s) u.searchParams.set('start', String(s)); }
  else if (u.hostname === 'w.soundcloud.com') u.searchParams.set('auto_play', 'true');
  else if (u.hostname === 'archive.org') { u.searchParams.set('autoplay', '1'); if (s) u.searchParams.set('start', String(s)); }
  else return embed;
  return u.href;
}
