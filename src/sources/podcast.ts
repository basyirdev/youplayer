// Podcast: cari lewat iTunes Search API (tanpa key), episode dari RSS feed.
import { XMLParser } from 'fast-xml-parser';
import { streamItem } from '../media.ts';
import type { MediaItem } from '../types.ts';
import { SourceError, clip, getJson, httpsOr } from './http.ts';

const MAX_FEED = 15 * 1024 * 1024;
const MAX_EPISODES = 300;

export async function searchPodcasts(q: string, max = 25): Promise<MediaItem[]> {
  const u = new URL('https://itunes.apple.com/search');
  u.search = new URLSearchParams({ media: 'podcast', entity: 'podcast', limit: String(max), term: q }).toString();
  const d = await getJson(u);
  return (d.results || [])
    .filter((r: any) => typeof r.feedUrl === 'string' && /^https?:\/\//.test(r.feedUrl))
    .map((r: any) => ({
      id: 'feed:' + r.feedUrl, kind: 'feed' as const, url: r.feedUrl,
      title: clip(r.collectionName) || r.feedUrl, by: clip(r.artistName) || undefined,
      thumb: httpsOr(r.artworkUrl600) || httpsOr(r.artworkUrl100),
    }));
}

const arr = <T>(x: T | T[] | undefined): T[] => (x === undefined ? [] : Array.isArray(x) ? x : [x]);
const text = (x: any): string => (x && typeof x === 'object' ? String(x['#text'] ?? '') : String(x ?? ''));

/** RSS -> info acara + episode. Episode tanpa enclosure audio/video yang sah dibuang. */
export function parseFeed(xml: string, feed: string) {
  const p = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', processEntities: true, htmlEntities: true });
  // DOCTYPE dibuang: entity buatan feed (billion laughs) tidak pernah diekspansi
  const ch = p.parse(xml.replace(/<!DOCTYPE[^>[]*(\[[\s\S]*?\])?\s*>/gi, ''))?.rss?.channel;
  if (!ch) throw new SourceError('feed', 'Not a valid podcast feed.');
  const title = clip(text(ch.title)) || feed;
  const thumb = httpsOr(ch['itunes:image']?.['@href']) || httpsOr(text(ch.image?.url));
  const by = clip(text(ch['itunes:author'])) || undefined;
  const items: MediaItem[] = [];
  for (const it of arr<any>(ch.item)) {
    if (items.length >= MAX_EPISODES) break;
    const url = it.enclosure?.['@url'];
    if (typeof url !== 'string') continue;
    try {
      const d = it.pubDate ? new Date(text(it.pubDate)) : null;
      items.push(streamItem('podcast', url, {
        title: clip(text(it.title)) || 'Episode',
        by: title,
        thumb: httpsOr(it['itunes:image']?.['@href']) || thumb,
        ...(d && !isNaN(+d) && { date: d.toISOString().slice(0, 10) }),
      }));
    } catch { /* bukan http(s) */ }
  }
  return { feed, title, thumb, by, items };
}

/** Baca body sampai MAX_FEED byte; berhenti lebih awal (respons chunked tanpa Content-Length). */
async function readCapped(r: Response): Promise<string> {
  if (!r.body) return (await r.text()).slice(0, MAX_FEED);
  const reader = r.body.getReader(), dec = new TextDecoder();
  let out = '', n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out + dec.decode();
    n += value.byteLength;
    if (n > MAX_FEED) { await reader.cancel(); throw new SourceError('feed', 'Feed is too large.'); }
    out += dec.decode(value, { stream: true });
  }
}

export async function fetchFeed(feed: string) {
  if (!/^https?:\/\//.test(feed)) throw new SourceError('feed', 'Not a valid podcast feed.');
  let r: Response;
  try { r = await fetch(feed, { signal: AbortSignal.timeout(15000), headers: { Accept: 'application/rss+xml, application/xml, text/xml' } }); }
  catch { throw new SourceError('network', 'Network error. Check your connection.'); }
  if (!r.ok) throw new SourceError('http' + r.status, `Request failed (HTTP ${r.status})`);
  if (Number(r.headers.get('content-length')) > MAX_FEED) throw new SourceError('feed', 'Feed is too large.');
  return parseFeed(await readCapped(r), feed);
}
