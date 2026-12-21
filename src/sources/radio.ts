// radio-browser.info: direktori radio internet komunitas. Tanpa key. Hanya stream https (webview memblok mixed content).
import { streamItem } from '../media.ts';
import type { MediaItem } from '../types.ts';
import { UA, clip, getJson, httpsOr } from './http.ts';

export async function searchRadio(q: string, max = 30): Promise<MediaItem[]> {
  const u = new URL('https://all.api.radio-browser.info/json/stations/search');
  u.search = new URLSearchParams({ name: q, limit: String(max * 2), hidebroken: 'true', order: 'clickcount', reverse: 'true' }).toString();
  const d = await getJson(u, { headers: UA });
  return (Array.isArray(d) ? d : [])
    .filter((s: any) => typeof s.url_resolved === 'string' && s.url_resolved.startsWith('https://'))
    .slice(0, max)
    .map((s: any) => {
      const it = streamItem('radio', s.url_resolved, {
        title: clip(s.name) || 'Radio',
        by: [clip(s.country, 40), clip(s.tags, 60).split(',').slice(0, 3).join(', ')].filter(Boolean).join(' · ') || undefined,
        thumb: httpsOr(s.favicon),
      });
      return s.hls === 1 ? { ...it, hls: true } : it;
    });
}
