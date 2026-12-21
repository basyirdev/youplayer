// node test.js  (tanpa framework; gagal = throw)
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const media = require('./media');
const L = require('./library');
const lic = require('./licensing');

(async () => {
  // --- media.parse
  const e = (u) => media.parse(u).embed;
  assert.equal(e('https://www.youtube.com/watch?v=abc123&list=PL1'), 'https://www.youtube.com/embed/abc123?list=PL1');
  assert.equal(e('https://youtu.be/abc'), 'https://www.youtube.com/embed/abc');
  assert.equal(e('https://www.youtube.com/playlist?list=PLx'), 'https://www.youtube.com/embed/videoseries?list=PLx');
  assert.equal(e('https://m.youtube.com/shorts/Zz_1'), 'https://www.youtube.com/embed/Zz_1');
  assert.equal(e('https://open.spotify.com/track/4uLU?si=x'), 'https://open.spotify.com/embed/track/4uLU');
  assert.equal(e('https://vimeo.com/76979871'), 'https://player.vimeo.com/video/76979871');
  assert.equal(media.parse('https://youtu.be/abc').kind, 'youtube');
  assert.throws(() => media.parse('http://youtu.be/abc'));
  assert.throws(() => media.parse('javascript:alert(1)'));
  assert.equal(e('https://youtu.be/a/b'), 'https://youtu.be/a/b'); // id tak valid -> tidak dirakit ke embed YouTube

  // --- player: embed YouTube dibungkus halaman statis, lainnya tidak
  const P = 'https://basyirdev.github.io/youplayer/player.html?v=5#';
  assert.equal(media.playerUrl(e('https://youtu.be/abc')), P + 'abc');
  assert.equal(media.playerUrl(e('https://www.youtube.com/watch?v=abc&list=PL1')), P + 'abc?list=PL1');
  assert.equal(media.playerUrl(e('https://www.youtube.com/playlist?list=PLx')), P + 'videoseries?list=PLx');
  assert.equal(media.playerUrl(e('https://vimeo.com/76979871')), 'https://player.vimeo.com/video/76979871');
  // hash CSP halaman harus cocok dengan <script>-nya, dan regex-nya hanya menerima bentuk embed yang kita hasilkan
  const page = fs.readFileSync(path.join(__dirname, 'docs', 'player.html'), 'utf8');
  const js = page.match(/<script>([\s\S]*?)<\/script>/)[1];
  assert.ok(page.includes("'sha256-" + crypto.createHash('sha256').update(js.replace(/\r\n/g, '\n')).digest('base64') + "'"), 'hash CSP docs/player.html usang');
  const re = new RegExp(js.match(/exec\(location\.hash\)/) && js.match(/= (\/\^#.*?\$\/)\.exec/)[1].slice(1, -1));
  for (const ok of ['#abc', '#a-b_C1?list=PL_x-1', '#videoseries?list=PLx']) assert.ok(re.test(ok), ok);
  for (const bad of ['#', '#a/b', '#abc?list=', '#abc?list=x&y', '#abc"onload="x', '#../watch', '#abc?autoplay=1']) assert.ok(!re.test(bad), bad);

  // --- thumbnail
  assert.equal(media.parse('https://youtu.be/abc').thumb, 'https://i.ytimg.com/vi/abc/mqdefault.jpg');
  assert.equal(media.parse('https://www.youtube.com/playlist?list=PLx').thumb, undefined);
  assert.equal(media.parse('https://vimeo.com/123').thumb, undefined);

  // --- search (fetch dimock)
  const S = require('./search');
  assert.equal(S.decode('Tom &amp; Jerry&#39;s &quot;best&quot; &amp;lt;'), 'Tom & Jerry\'s "best" &lt;'); // tidak double-decode
  let seen;
  const yt = (ok, body) => { global.fetch = async (u) => { seen = String(u); return { ok, status: ok ? 200 : 403, json: async () => body }; }; };
  yt(true, { items: [
    { id: { videoId: 'abc123' }, snippet: { title: 'A &amp; B', channelTitle: 'Chan' } },
    { id: { videoId: 'bad id/' }, snippet: { title: 'x' } }, // id tak valid dibuang
    { id: {}, snippet: {} },
  ] });
  assert.deepEqual(await S.searchYouTube('lo fi', 'KEY', { max: 99 }), [{ videoId: 'abc123', title: 'A & B', by: 'Chan' }]);
  assert.match(seen, /maxResults=25/); // dibatasi 25
  assert.match(seen, /key=KEY/); assert.match(seen, /q=lo\+fi/); assert.match(seen, /type=video/);
  yt(false, { error: { message: 'x', errors: [{ reason: 'quotaExceeded' }] } });
  await assert.rejects(S.searchYouTube('q', 'K'), (e) => e.code === 'quotaExceeded' && /Kuota/.test(e.message));
  yt(false, { error: { message: 'boom', errors: [{ reason: 'weird' }] } });
  await assert.rejects(S.searchYouTube('q', 'K'), /Pencarian gagal: boom/);
  global.fetch = async () => { throw new Error('offline'); };
  await assert.rejects(S.searchYouTube('q', 'K'), /offline/);

  // --- library: batas Free vs Pro
  const it = (n) => ({ id: 'id' + n, url: 'https://x/' + n, title: 't' + n });
  let lib = L.empty();
  for (let i = 0; i < 15; i++) L.addHistory(lib, it(i), false);
  assert.equal(lib.history.length, 10);
  L.addHistory(lib, it(14), false); // dedupe, naik ke atas
  assert.equal(lib.history.length, 10);
  for (let i = 0; i < 5; i++) L.toggleFav(lib, it(i), false);
  assert.throws(() => L.toggleFav(lib, it(9), false), (x) => x.limit);
  L.toggleFav(lib, it(0), false); // un-fav tetap boleh
  assert.equal(lib.favorites.length, 4);
  L.toggleFav(lib, it(7), true); L.toggleFav(lib, it(8), true); L.toggleFav(lib, it(9), true);
  assert.equal(lib.favorites.length, 7); // Pro tak terbatas
  assert.throws(() => L.enqueue(lib, it(1), false), (x) => x.limit);
  L.enqueue(lib, it(1), true); L.enqueue(lib, it(2), true); L.enqueue(lib, it(3), true);
  assert.equal(L.step(lib, 1).id, 'id1'); // index -1 -> 0
  assert.equal(L.step(lib, 1).id, 'id2');
  assert.equal(L.step(lib, -2), null);
  L.dequeue(lib, 0); // hapus sebelum posisi: index ikut turun
  assert.equal(lib.queue[lib.index].id, 'id2');

  // --- license (Polar; fetch dimock)
  const calls = [];
  // handler(path) -> [httpStatus, body]
  const reply = (fn) => {
    global.fetch = async (url, o) => {
      const path = url.split('/').pop();
      calls.push({ path, body: JSON.parse(o.body), headers: o.headers });
      const [status, data] = fn(path);
      return { status, json: async () => data };
    };
  };
  const ORG = '123e4567-e89b-12d3-a456-426614174000';
  await assert.rejects(lic.activate('K', 'pc'), /belum dikonfigurasi/);
  assert.equal(lic.entitled(undefined, 1e12), true); // rilis gratis: semua terbuka
  lic.CONFIG.organizationId = ORG; lic.CONFIG.checkoutUrl = 'https://buy.polar.sh/x';
  assert.equal(lic.entitled(undefined, 1e12), false); // toko aktif: paywall berlaku

  reply((p) => (p === 'activate' ? [200, { id: 'act1' }] : [200, {}]));
  assert.deepEqual(await lic.activate('K', 'pc'), { instanceId: 'act1' });
  assert.equal(calls[0].body.organization_id, ORG);
  assert.equal(calls[0].body.label, 'pc');
  assert.equal(calls[0].headers.Authorization, undefined); // tanpa token rahasia di client

  reply(() => [200, {}]); // 2xx tanpa id aktivasi tidak boleh dianggap berhasil
  await assert.rejects(lic.activate('K', 'pc'), /respons server tidak valid/);

  lic.CONFIG.benefitId = '223e4567-e89b-12d3-a456-426614174000';
  reply((p) => (p === 'activate' ? [200, { id: 'act2' }] : p === 'validate' ? [404, {}] : [204, {}])); // key produk lain
  calls.length = 0;
  await assert.rejects(lic.activate('K', 'pc'), /bukan untuk YouPlayer/);
  assert.deepEqual(calls.map((c) => c.path), ['activate', 'validate', 'deactivate']); // slot dilepas lagi
  assert.equal(calls[1].body.benefit_id, lic.CONFIG.benefitId);
  lic.CONFIG.benefitId = '';

  reply(() => [403, { error: 'NotPermitted', detail: 'License key activation limit already reached' }]);
  await assert.rejects(lic.activate('K', 'pc'), /limit already reached/);
  reply(() => [404, { error: 'ResourceNotFound', detail: 'x' }]);
  await assert.rejects(lic.activate('K', 'pc'), /tidak ditemukan/);

  reply(() => [200, { status: 'granted' }]);
  assert.equal((await lic.validate('K', 'act')).status, 'active');
  assert.equal(calls.at(-1).body.activation_id, 'act');
  reply(() => [404, { error: 'ResourceNotFound' }]); // revoked/expired/tak dikenal
  assert.equal((await lic.validate('K', 'act')).status, 'invalid');
  reply(() => [500, {}]);
  await assert.rejects(lic.validate('K', 'act')); // gangguan server -> throw, bukan "invalid"
  reply(() => [429, {}]);
  await assert.rejects(lic.validate('K', 'act'));
  global.fetch = async () => { throw new Error('offline'); };
  await assert.rejects(lic.validate('K', 'act')); // offline -> throw

  reply(() => [204, {}]); await lic.deactivate('K', 'act');
  reply(() => [404, {}]); await lic.deactivate('K', 'act'); // sudah lepas = sukses
  reply(() => [500, {}]); await assert.rejects(lic.deactivate('K', 'act'));

  const t = 1e12;
  assert.equal(lic.isPro({ status: 'active', validatedAt: t }, t + 864e5), true);
  assert.equal(lic.isPro({ status: 'active', validatedAt: t }, t + lic.GRACE + 1), false); // lewat masa tenggang
  assert.equal(lic.isPro({ status: 'invalid', validatedAt: t }, t), false);
  assert.equal(lic.isPro(undefined, t), false);

  console.log('OK');
})().catch((err) => { console.error(err); process.exit(1); });
