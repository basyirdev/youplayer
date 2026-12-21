// fetch JSON dengan timeout. Pesan error berbahasa Inggris = kunci l10n (diterjemahkan di host).
export const UA = { 'User-Agent': 'YouPlayer-VSCode/1.0' };

export class SourceError extends Error {
  code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}

export async function getJson(url: string | URL, init: RequestInit = {}, ms = 8000): Promise<any> {
  let r: Response;
  try { r = await fetch(url, { ...init, signal: AbortSignal.timeout(ms) }); }
  catch { throw new SourceError('network', 'Network error. Check your connection.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new SourceError('http' + r.status, `Request failed (HTTP ${r.status})`), { status: r.status, body: d });
  return d;
}

/** Entity HTML umum, satu pass supaya "&amp;lt;" tidak ter-decode dua kali. */
const ENT: Record<string, string> = { '#39': "'", quot: '"', amp: '&', lt: '<', gt: '>', apos: "'" };
export const decode = (s: unknown) => String(s ?? '').replace(/&(#39|quot|amp|lt|gt|apos);/g, (_, e) => ENT[e]);
export const clip = (s: unknown, max = 200) => decode(s).trim().slice(0, max);
export const httpsOr = (s: unknown) => (typeof s === 'string' && s.startsWith('https://') ? s : undefined);
