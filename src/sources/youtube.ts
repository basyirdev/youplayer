// YouTube Data API v3 search.list (100 unit kuota/pencarian) dengan key milik pengguna (SecretStorage `ytKey`).
// Tidak ada key bersama di kode: akan bocor dan kuotanya habis.
import { parse } from '../media.ts';
import type { MediaItem } from '../types.ts';
import { SourceError, clip, getJson } from './http.ts';

const API = 'https://www.googleapis.com/youtube/v3/search';
const MSG: Record<string, string> = {
  quotaExceeded: 'YouTube API daily quota used up. Try again tomorrow.',
  dailyLimitExceeded: 'YouTube API daily quota used up. Try again tomorrow.',
  rateLimitExceeded: 'Too many requests. Try again in a moment.',
  keyInvalid: 'YouTube API key is invalid. Run "YouPlayer: Set YouTube API Key".',
  accessNotConfigured: 'YouTube Data API v3 is not enabled for this key\'s project.',
  ipRefererBlocked: 'The API key is restricted by IP/referrer. Use "API restrictions" only.',
};

export async function searchYouTube(q: string, key: string, { max = 15, safe = 'moderate' } = {}): Promise<MediaItem[]> {
  const u = new URL(API);
  u.search = new URLSearchParams({
    part: 'snippet', type: 'video', q, key, safeSearch: safe,
    maxResults: String(Math.min(Math.max(Number(max) || 15, 1), 25)),
  }).toString();
  let d: any;
  try { d = await getJson(u); }
  catch (e: any) {
    const code = e.body?.error?.errors?.[0]?.reason;
    if (code) throw new SourceError(code, MSG[code] || e.body.error.message || e.message);
    throw e;
  }
  return (d.items || [])
    .filter((i: any) => /^[\w-]+$/.test(i.id?.videoId || ''))
    .map((i: any) => ({ ...parse('https://www.youtube.com/watch?v=' + i.id.videoId), title: clip(i.snippet?.title), by: clip(i.snippet?.channelTitle) }));
}
