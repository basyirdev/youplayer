import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { searchYouTube } from './youtube.ts';
import { searchArchive } from './archive.ts';
import { searchRadio } from './radio.ts';
import { searchPodcasts, parseFeed } from './podcast.ts';
import { challengeOf, client, type Tokens } from './spotify.ts';
import { decode } from './http.ts';

const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });
let seen: string[] = [];
const mock = (...rs: [number, unknown][]) => {
  seen = [];
  globalThis.fetch = (async (u: any, init?: any) => {
    seen.push(String(u) + (init?.method ? ' ' + init.method : ''));
    const [status, body] = rs.shift() ?? [500, {}];
    return { ok: status >= 200 && status < 300, status, json: async () => body, text: async () => String(body), headers: new Headers() };
  }) as any;
};

test('decode tidak double-decode', () => {
  assert.equal(decode('Tom &amp; Jerry&#39;s &quot;best&quot; &amp;lt;'), 'Tom & Jerry\'s "best" &lt;');
});

test('YouTube: mapping, batas, error', async () => {
  mock([200, { items: [
    { id: { videoId: 'abc123' }, snippet: { title: 'A &amp; B', channelTitle: 'Chan' } },
    { id: { videoId: 'bad id/' }, snippet: { title: 'x' } },
    { id: {}, snippet: {} },
  ] }]);
  const r = await searchYouTube('lo fi', 'KEY', { max: 99 });
  assert.deepEqual(r.map((x) => [x.kind, x.title, x.by, x.embed]), [['youtube', 'A & B', 'Chan', 'https://www.youtube.com/embed/abc123']]);
  assert.match(seen[0], /maxResults=25/); assert.match(seen[0], /key=KEY/); assert.match(seen[0], /q=lo\+fi/); assert.match(seen[0], /type=video/);
  mock([403, { error: { message: 'x', errors: [{ reason: 'quotaExceeded' }] } }]);
  await assert.rejects(searchYouTube('q', 'K'), (e: any) => e.code === 'quotaExceeded' && /quota/.test(e.message));
  globalThis.fetch = (async () => { throw new Error('offline'); }) as any;
  await assert.rejects(searchYouTube('q', 'K'), /Network error/);
});

test('Archive', async () => {
  mock([200, { response: { docs: [
    { identifier: 'night_of_the_living_dead', title: 'Night of the Living Dead', creator: ['George Romero'], year: '1968' },
    { identifier: '../evil', title: 'x' },
  ] } }]);
  const r = await searchArchive('night (living)');
  assert.deepEqual(r.map((x) => [x.kind, x.title, x.by, x.embed]),
    [['archive', 'Night of the Living Dead', 'George Romero · 1968', 'https://archive.org/embed/night_of_the_living_dead']]);
  assert.match(decodeURIComponent(seen[0]), /mediatype:\(movies\)/);
  assert.doesNotMatch(decodeURIComponent(seen[0]).split('q=')[1].split('&')[0], /\(living\)/); // kurung dari user dibuang
});

test('Radio: hanya https', async () => {
  mock([200, [
    { name: 'Jazz FM', url_resolved: 'https://s.example/jazz', country: 'NL', tags: 'jazz,smooth', favicon: 'https://x/i.png', hls: 0 },
    { name: 'HTTP FM', url_resolved: 'http://s.example/x' },
    { name: 'HLS', url_resolved: 'https://s.example/live', hls: 1 },
  ]]);
  const r = await searchRadio('jazz');
  assert.deepEqual(r.map((x) => [x.kind, x.title, x.by, x.src, !!x.hls]), [
    ['radio', 'Jazz FM', 'NL · jazz, smooth', 'https://s.example/jazz', false],
    ['radio', 'HLS', undefined, 'https://s.example/live', true],
  ]);
});

test('Podcast: search + feed', async () => {
  mock([200, { results: [{ collectionName: 'Pod', artistName: 'Me', feedUrl: 'https://f.example/rss', artworkUrl600: 'https://a/600.jpg' }, { collectionName: 'NoFeed' }] }]);
  const r = await searchPodcasts('pod');
  assert.deepEqual(r.map((x) => [x.kind, x.title, x.url, x.thumb]), [['feed', 'Pod', 'https://f.example/rss', 'https://a/600.jpg']]);

  const xml = `<?xml version="1.0"?><!DOCTYPE rss [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;">]>
  <rss xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel><title>My &amp; Pod</title><itunes:image href="https://img/p.jpg"/>
  <item><title><![CDATA[Ep 2 <b>]]></title><pubDate>Mon, 02 Dec 2026 10:00:00 GMT</pubDate><enclosure url="http://cdn.example/ep2.mp3" type="audio/mpeg"/></item>
  <item><title>No audio</title></item>
  <item><title>Ep 1</title><enclosure url="ftp://x/ep1.mp3"/></item>
  </channel></rss>`;
  const f = parseFeed(xml, 'https://f.example/rss');
  assert.equal(f.title, 'My & Pod');
  assert.equal(f.thumb, 'https://img/p.jpg');
  assert.deepEqual(f.items.map((x) => [x.kind, x.title, x.src, x.date]), [['podcast', 'Ep 2 <b>', 'https://cdn.example/ep2.mp3', '2026-12-02']]);
  assert.throws(() => parseFeed('<html></html>', 'x'), /valid podcast feed/);
});

test('Spotify: PKCE (RFC 7636) dan refresh saat 401', async () => {
  assert.equal(challengeOf('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  let tok: Tokens | undefined = { access: 'old', refresh: 'R', exp: Date.now() + 1e6 };
  const store = { get: async () => tok, set: async (t: Tokens | undefined) => { tok = t; } };
  mock([401, {}], [200, { access_token: 'new', expires_in: 3600 }], [204, null]);
  const c = client('CID', store);
  assert.equal(await c.next(), null);
  assert.deepEqual([tok!.access, tok!.refresh], ['new', 'R']); // refresh_token lama dipertahankan
  assert.match(seen[1], /accounts\.spotify\.com\/api\/token POST/);
  mock([403, { error: { message: 'Premium required' } }]);
  await assert.rejects(c.toggle(false), (e: any) => e.code === 'premium');
  mock([200, { tracks: { items: [{ name: 'Song', uri: 'spotify:track:abc', external_urls: { spotify: 'https://open.spotify.com/track/abc' }, artists: [{ name: 'X' }], album: { images: [{ url: 'https://i/1.jpg' }] } }] }, playlists: { items: [null] } }]);
  const s = await c.search('song');
  assert.deepEqual(s.map((x) => [x.title, x.by, x.uri, x.embed, x.thumb]), [['Song', 'X', 'spotify:track:abc', 'https://open.spotify.com/embed/track/abc', 'https://i/1.jpg']]);
});

test('Spotify: token tidak dihapus karena gangguan sementara; refresh tidak paralel', async () => {
  let tok: Tokens | undefined = { access: 'old', refresh: 'R', exp: 0 }; // sudah kedaluwarsa
  let sets = 0;
  const store = { get: async () => tok, set: async (t: Tokens | undefined) => { sets++; tok = t; } };
  const c = client('CID', store);
  mock([503, {}]);
  await assert.rejects(c.next(), (e: any) => e.code === 'http503');
  assert.equal(tok?.refresh, 'R', '5xx saat refresh tidak menghapus token');
  globalThis.fetch = (async () => { throw new Error('offline'); }) as any;
  await assert.rejects(c.next(), /Network error/);
  assert.equal(tok?.refresh, 'R', 'offline tidak menghapus token');

  // dua panggilan bersamaan -> satu refresh
  let refreshes = 0;
  globalThis.fetch = (async (u: any) => {
    if (String(u).includes('/api/token')) { refreshes++; await new Promise((r) => setTimeout(r, 10)); return { ok: true, status: 200, json: async () => ({ access_token: 'A2', refresh_token: 'R2', expires_in: 3600 }) }; }
    return { ok: true, status: 204, json: async () => null };
  }) as any;
  sets = 0;
  await Promise.all([c.next(), c.prev()]);
  assert.equal(refreshes, 1);
  assert.deepEqual([tok?.access, tok?.refresh], ['A2', 'R2']);

  // grant ditolak -> token dihapus (harus login ulang)
  tok = { access: 'x', refresh: 'bad', exp: 0 };
  mock([400, { error: 'invalid_grant' }]);
  await assert.rejects(c.next(), (e: any) => e.code === 'auth');
  assert.equal(tok, undefined);
});
