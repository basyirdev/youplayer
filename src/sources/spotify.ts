// Spotify Web API: remote control app Spotify milik user (Spotify Connect) + cari katalog.
// OAuth Authorization Code + PKCE dengan Client ID milik user sendiri: tanpa client secret di kode.
// Redirect loopback 127.0.0.1 (didukung Spotify; harus didaftarkan persis di dashboard app user).
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { parse } from '../media.ts';
import type { MediaItem, SpotifyState } from '../types.ts';
import { SourceError, clip, httpsOr } from './http.ts';

export const PORT = 43827; // juga tertulis di pesan error 'Port 43827 is in use' (kunci l10n)
export const REDIRECT = `http://127.0.0.1:${PORT}/callback`;
const SCOPES = 'user-read-playback-state user-modify-playback-state user-read-currently-playing';
const ACCOUNTS = 'https://accounts.spotify.com';
const API = 'https://api.spotify.com/v1';

export interface Tokens { access: string; refresh: string; exp: number }
export interface Store { get(): Promise<Tokens | undefined>; set(t: Tokens | undefined): Promise<void> }

const b64url = (b: Buffer) => b.toString('base64url');
export const challengeOf = (verifier: string) => b64url(createHash('sha256').update(verifier).digest());

export function pkce() {
  const verifier = b64url(randomBytes(64));
  return { verifier, challenge: challengeOf(verifier), state: b64url(randomBytes(16)) };
}

export function authUrl(clientId: string, challenge: string, state: string) {
  const u = new URL(ACCOUNTS + '/authorize');
  u.search = new URLSearchParams({
    client_id: clientId, response_type: 'code', redirect_uri: REDIRECT, scope: SCOPES,
    code_challenge_method: 'S256', code_challenge: challenge, state,
  }).toString();
  return u.href;
}

async function token(body: Record<string, string>, prev?: Tokens): Promise<Tokens> {
  let r: Response;
  try {
    r = await fetch(ACCOUNTS + '/api/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(body).toString(), signal: AbortSignal.timeout(10000),
    });
  } catch { throw new SourceError('network', 'Network error. Check your connection.'); }
  const d: any = await r.json().catch(() => ({}));
  // hanya grant/client yang ditolak berarti login harus diulang; 5xx/429 = coba lagi nanti (token tetap disimpan)
  if ((r.status === 400 || r.status === 401) && ['invalid_grant', 'invalid_client', 'unauthorized_client'].includes(d.error))
    throw new SourceError('auth', 'Spotify sign-in failed. Connect again.');
  if (r.status === 429) throw new SourceError('rate', 'Too many requests. Try again in a moment.');
  if (!r.ok || typeof d.access_token !== 'string') throw new SourceError('http' + r.status, `Request failed (HTTP ${r.status})`);
  return { access: d.access_token, refresh: d.refresh_token || prev?.refresh || '', exp: Date.now() + (Number(d.expires_in) || 3600) * 1000 - 60_000 };
}

export const exchange = (clientId: string, code: string, verifier: string) =>
  token({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT, client_id: clientId, code_verifier: verifier });

export const refresh = (clientId: string, t: Tokens) =>
  token({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: clientId }, t);

const page = (msg: string) => `<!doctype html><meta charset="utf-8"><title>YouPlayer</title><body style="font:16px system-ui;padding:40px">${msg}</body>`;

/** Jalankan server loopback sekali pakai, buka halaman login, tunggu ?code=. */
export function waitForCode(state: string, open: () => void, timeoutMs = 180_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const srv = createServer((req, res) => {
      const u = new URL(req.url || '/', REDIRECT);
      if (u.pathname !== '/callback') { res.writeHead(404).end(); return; }
      // state lain = bukan dari login ini (mis. request liar ke port ini): abaikan, jangan batalkan login
      if (u.searchParams.get('state') !== state) { res.writeHead(400).end(); return; }
      const ok = u.searchParams.get('code');
      res.writeHead(ok ? 200 : 400, { 'Content-Type': 'text/html; charset=utf-8' })
        .end(page(ok ? 'Spotify connected. You can close this tab and return to VS Code.' : 'Spotify sign-in was cancelled or failed.'));
      done(ok ? null : new SourceError('auth', 'Spotify sign-in was cancelled or failed.'), ok || '');
    });
    const timer = setTimeout(() => done(new SourceError('auth', 'Spotify sign-in timed out.'), ''), timeoutMs);
    const done = (err: Error | null, code: string) => {
      clearTimeout(timer); srv.close();
      err ? reject(err) : resolve(code);
    };
    srv.on('error', () => done(new SourceError('port', 'Port 43827 is in use. Close the program using it and try again.'), ''));
    srv.listen(PORT, '127.0.0.1', open);
  });
}

const ERR: Record<number, [string, string]> = {
  403: ['premium', 'Spotify Premium is required to control playback (or your account is not added to your Spotify app\'s user list).'],
  404: ['device', 'No active Spotify device. Open Spotify on one of your devices first.'],
  429: ['rate', 'Too many requests. Try again in a moment.'],
};

// Satu refresh pada satu waktu (lintas client): Spotify bisa merotasi refresh token, refresh paralel
// dengan token lama akan ditolak (invalid_grant) dan memaksa login ulang.
let inflight: Promise<Tokens> | null = null;
function renew(clientId: string, store: Store, t: Tokens) {
  inflight ??= refresh(clientId, t).then(
    async (n) => { await store.set(n); return n; },
    async (e) => { if (e?.code === 'auth') await store.set(undefined); throw e; },
  ).finally(() => { inflight = null; });
  return inflight;
}

export function client(clientId: string, store: Store) {
  async function api(method: string, path: string, body?: unknown, retried = false): Promise<any> {
    let t = await store.get();
    if (!t) throw new SourceError('auth', 'Spotify is not connected.');
    if (Date.now() > t.exp) t = await renew(clientId, store, t);
    let r: Response;
    try {
      r = await fetch(API + path, {
        method, headers: { Authorization: 'Bearer ' + t.access, ...(body !== undefined && { 'Content-Type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(8000),
      });
    } catch { throw new SourceError('network', 'Network error. Check your connection.'); }
    if (r.status === 401 && !retried) {
      await renew(clientId, store, t);
      return api(method, path, body, true);
    }
    if (r.status === 204 || r.status === 202) return null;
    const d: any = await r.json().catch(() => null);
    if (!r.ok) {
      const [code, msg] = ERR[r.status] || ['http' + r.status, d?.error?.message || `Request failed (HTTP ${r.status})`];
      throw new SourceError(code, msg);
    }
    return d;
  }

  const q = (o: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries(o).filter(([, v]) => v) as [string, string][]).toString();
    return p ? '?' + p : '';
  };

  return {
    api,
    async state(): Promise<Partial<SpotifyState>> {
      const [p, d] = await Promise.all([api('GET', '/me/player?additional_types=episode'), api('GET', '/me/player/devices')]);
      const it = p?.item;
      return {
        playing: !!p?.is_playing,
        device: p?.device?.name ? clip(p.device.name, 80) : undefined,
        devices: (d?.devices || []).filter((x: any) => typeof x.id === 'string')
          .map((x: any) => ({ id: x.id, name: clip(x.name, 80), active: !!x.is_active })),
        track: it ? {
          title: clip(it.name),
          by: clip((it.artists || []).map((a: any) => a.name).join(', ') || it.show?.name),
          thumb: httpsOr((it.album?.images || it.images || [])[0]?.url),
          url: httpsOr(it.external_urls?.spotify),
        } : undefined,
      };
    },
    play: (uri: string, device?: string) => api('PUT', '/me/player/play' + q({ device_id: device }),
      /^spotify:(track|episode):/.test(uri) ? { uris: [uri] } : { context_uri: uri }),
    toggle: async (playing: boolean) => api('PUT', '/me/player/' + (playing ? 'pause' : 'play')),
    next: () => api('POST', '/me/player/next'),
    prev: () => api('POST', '/me/player/previous'),
    transfer: (id: string) => api('PUT', '/me/player', { device_ids: [id], play: true }),
    async search(text: string): Promise<MediaItem[]> {
      const d = await api('GET', '/search' + q({ q: text, type: 'track,album,playlist,show', limit: '10' }));
      const out: MediaItem[] = [];
      const add = (x: any, by: string) => {
        if (!x || typeof x.uri !== 'string' || !/^spotify:[a-z]+:\w+$/.test(x.uri)) return;
        try {
          out.push({ ...parse(x.external_urls?.spotify), title: clip(x.name), by: by || undefined, thumb: httpsOr((x.images || x.album?.images || [])[0]?.url), uri: x.uri });
        } catch { /* URL tak valid */ }
      };
      for (const x of d?.tracks?.items || []) add(x, clip((x.artists || []).map((a: any) => a.name).join(', ')));
      for (const x of d?.albums?.items || []) add(x, 'Album · ' + clip((x?.artists || []).map((a: any) => a.name).join(', ')));
      for (const x of d?.playlists?.items || []) add(x, 'Playlist · ' + clip(x?.owner?.display_name));
      for (const x of d?.shows?.items || []) add(x, 'Podcast · ' + clip(x?.publisher));
      return out;
    },
  };
}
export type SpotifyClient = ReturnType<typeof client>;
