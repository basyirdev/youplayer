// Internet Archive: film public domain / berlisensi bebas. Tanpa key.
import { parse } from '../media.ts';
import type { MediaItem } from '../types.ts';
import { clip, getJson } from './http.ts';

export async function searchArchive(q: string, max = 25): Promise<MediaItem[]> {
  const u = new URL('https://archive.org/advancedsearch.php');
  u.searchParams.set('q', `(${q.replace(/[()]/g, ' ')}) AND mediatype:(movies) AND NOT collection:(stream_only)`);
  for (const f of ['identifier', 'title', 'creator', 'year']) u.searchParams.append('fl[]', f);
  u.searchParams.set('sort[]', 'downloads desc');
  u.searchParams.set('rows', String(max));
  u.searchParams.set('output', 'json');
  const d = await getJson(u);
  return (d.response?.docs || [])
    .filter((x: any) => /^[\w.-]+$/.test(x.identifier || ''))
    .map((x: any) => ({
      ...parse('https://archive.org/details/' + x.identifier),
      title: clip(Array.isArray(x.title) ? x.title[0] : x.title) || x.identifier,
      by: [clip(Array.isArray(x.creator) ? x.creator[0] : x.creator, 80), clip(x.year, 4)].filter(Boolean).join(' · ') || undefined,
    }));
}
