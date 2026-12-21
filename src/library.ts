// Library: riwayat, favorit, queue (shuffle/repeat), playlist, resume, podcast. Murni, dites di library.test.ts.
import type { Lib, MediaItem, Playlist } from './types.ts';
import { revive } from './media.ts';

export const MAX = { history: 200, queue: 1000, resume: 50, done: 1000, playlists: 100, playlistItems: 1000 };
export const RESUME_MIN = 600; // detik: hanya item > 10 menit yang diingat posisinya

export const empty = (): Lib => ({
  v: 2, history: [], favorites: [], queue: [], index: -1,
  playlists: [], resume: [], podcasts: [], done: [], shuffle: false, repeat: 'off',
});

const items = (a: unknown, max: number) =>
  (Array.isArray(a) ? a : []).map(revive).filter((x): x is MediaItem => !!x).slice(0, max);
const strs = (a: unknown, max: number) => (Array.isArray(a) ? a : []).filter((x) => typeof x === 'string').slice(0, max) as string[];

/** State tersimpan (0.2.x atau 1.x) atau file import -> Lib valid. Item dibangun ulang dari URL-nya. */
export function migrate(raw: any): Lib {
  const l = empty();
  if (!raw || typeof raw !== 'object') return l;
  l.history = items(raw.history, MAX.history);
  l.favorites = items(raw.favorites, Infinity);
  l.queue = items(raw.queue, MAX.queue);
  l.index = Number.isInteger(raw.index) && raw.index < l.queue.length ? Math.max(raw.index, -1) : -1;
  l.playlists = (Array.isArray(raw.playlists) ? raw.playlists : []).slice(0, MAX.playlists)
    .filter((p: any) => p && typeof p.name === 'string')
    .map((p: any) => ({ name: p.name.slice(0, 100), items: items(p.items, MAX.playlistItems) }));
  l.resume = (Array.isArray(raw.resume) ? raw.resume : []).flatMap((r: any) => {
    const item = revive(r?.item);
    return item && Number.isFinite(r.t) && Number.isFinite(r.d) ? [{ item, t: r.t, d: r.d }] : [];
  }).slice(0, MAX.resume);
  l.podcasts = (Array.isArray(raw.podcasts) ? raw.podcasts : []).filter((p: any) =>
    typeof p?.feed === 'string' && /^https?:\/\//.test(p.feed) && typeof p.title === 'string')
    .map((p: any) => ({ feed: p.feed, title: p.title.slice(0, 200), ...(typeof p.thumb === 'string' && p.thumb.startsWith('https://') && { thumb: p.thumb }), ...(typeof p.by === 'string' && { by: p.by.slice(0, 200) }) }));
  l.done = strs(raw.done, MAX.done);
  l.shuffle = raw.shuffle === true;
  l.repeat = ['all', 'one'].includes(raw.repeat) ? raw.repeat : 'off';
  return l;
}

const without = (a: MediaItem[], id: string) => a.filter((x) => x.id !== id);
const merge = (a: MediaItem[], b: MediaItem[]) => [...a, ...b.filter((x) => !a.some((y) => y.id === x.id))];

/** Gabungkan import ke library tanpa menghapus yang sudah ada. */
export function mergeInto(lib: Lib, incoming: Lib) {
  lib.favorites = merge(lib.favorites, incoming.favorites);
  lib.queue = merge(lib.queue, incoming.queue).slice(0, MAX.queue);
  for (const p of incoming.playlists) {
    const cur = lib.playlists.find((x) => x.name === p.name);
    if (cur) cur.items = merge(cur.items, p.items).slice(0, MAX.playlistItems);
    else if (lib.playlists.length < MAX.playlists) lib.playlists.push(p);
  }
  for (const p of incoming.podcasts) if (!lib.podcasts.some((x) => x.feed === p.feed)) lib.podcasts.push(p);
}

export function addHistory(lib: Lib, item: MediaItem) {
  lib.history = [item, ...without(lib.history, item.id)].slice(0, MAX.history);
}

export function toggleFav(lib: Lib, item: MediaItem) {
  const had = lib.favorites.some((x) => x.id === item.id);
  lib.favorites = had ? without(lib.favorites, item.id) : [...lib.favorites, item];
}

export function enqueue(lib: Lib, item: MediaItem) {
  if (lib.queue.length < MAX.queue) lib.queue.push(item);
}

/** Ganti queue (folder, playlist, daftar episode) dan mulai dari `start`. */
export function setQueue(lib: Lib, list: MediaItem[], start = 0): MediaItem | null {
  lib.queue = list.slice(0, MAX.queue);
  lib.index = lib.queue.length ? Math.min(Math.max(start, 0), lib.queue.length - 1) : -1;
  return lib.queue[lib.index] ?? null;
}

export function dequeue(lib: Lib, i: number) {
  if (i < 0 || i >= lib.queue.length) return;
  lib.queue.splice(i, 1);
  if (i < lib.index || lib.index >= lib.queue.length) lib.index--;
}

export function moveQueue(lib: Lib, i: number, d: number) {
  const j = i + d;
  if (i < 0 || j < 0 || i >= lib.queue.length || j >= lib.queue.length) return;
  [lib.queue[i], lib.queue[j]] = [lib.queue[j], lib.queue[i]];
  if (lib.index === i) lib.index = j;
  else if (lib.index === j) lib.index = i;
}

/** Index berikutnya untuk next (d=1) / prev (d=-1), menghormati shuffle & repeat all. null = berhenti. */
export function nextIndex(lib: Lib, d: number, rand = Math.random): number | null {
  const n = lib.queue.length;
  if (!n) return null;
  if (lib.shuffle && d > 0 && n > 1) {
    let i: number;
    do i = Math.floor(rand() * n); while (i === lib.index);
    return i;
  }
  let i = lib.index + d;
  if (i < 0 || i >= n) {
    if (lib.repeat !== 'all') return null;
    i = (i + n) % n;
  }
  return i;
}

export function step(lib: Lib, d: number, rand = Math.random): MediaItem | null {
  const i = nextIndex(lib, d, rand);
  if (i === null) return null;
  lib.index = i;
  return lib.queue[i];
}

export const cycleRepeat = (lib: Lib) => (lib.repeat = lib.repeat === 'off' ? 'all' : lib.repeat === 'all' ? 'one' : 'off');

// ---------- playlist ----------
export function addToPlaylist(lib: Lib, name: string, item: MediaItem): Playlist {
  let p = lib.playlists.find((x) => x.name === name);
  if (!p) { p = { name: name.slice(0, 100), items: [] }; lib.playlists.push(p); }
  if (!p.items.some((x) => x.id === item.id) && p.items.length < MAX.playlistItems) p.items.push(item);
  return p;
}

// ---------- resume ----------
export const resumeAt = (lib: Lib, id: string) => lib.resume.find((r) => r.item.id === id)?.t ?? 0;

/** Simpan posisi bila item panjang & belum hampir selesai; selain itu hapus. Return true bila berubah. */
export function setResume(lib: Lib, item: MediaItem, t: number, d: number): boolean {
  const before = lib.resume.length;
  const rest = lib.resume.filter((r) => r.item.id !== item.id);
  const keep = Number.isFinite(d) && d >= RESUME_MIN && t >= 30 && t < d - 30;
  lib.resume = keep ? [{ item, t: Math.floor(t), d: Math.floor(d) }, ...rest].slice(0, MAX.resume) : rest;
  return keep || lib.resume.length !== before;
}

export function markDone(lib: Lib, id: string) {
  lib.done = [id, ...lib.done.filter((x) => x !== id)].slice(0, MAX.done);
}
