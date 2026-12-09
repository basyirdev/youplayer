// node test.js  (tanpa framework; gagal = throw)
const assert = require('assert');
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

  // --- license (fetch dimock)
  const calls = [];
  const reply = (fn) => { global.fetch = async (url, o) => { calls.push(url.split('/').pop()); return { json: async () => fn(url) }; }; };
  await assert.rejects(lic.activate('K', 'pc'), /belum dikonfigurasi/);
  lic.CONFIG.productId = 42; lic.CONFIG.checkoutUrl = 'https://s.lemonsqueezy.com/buy/z';
  reply(() => ({ activated: true, instance: { id: 'inst1' }, meta: { product_id: 42 } }));
  assert.deepEqual(await lic.activate('K', 'pc'), { instanceId: 'inst1' });
  reply(() => ({ activated: true, instance: { id: 'i2' }, meta: { product_id: 7 } })); // key produk lain
  calls.length = 0;
  await assert.rejects(lic.activate('K', 'pc'), /bukan untuk YouPlayer/);
  assert.deepEqual(calls, ['activate', 'deactivate']); // slot dilepas lagi
  reply(() => ({ activated: false, error: 'limit tercapai' }));
  await assert.rejects(lic.activate('K', 'pc'), /limit tercapai/);
  reply(() => ({ valid: true, meta: { product_id: 42 } }));
  assert.equal((await lic.validate('K', 'i')).status, 'active');
  reply(() => ({ valid: false, license_key: { status: 'expired' }, meta: { product_id: 42 } }));
  assert.equal((await lic.validate('K', 'i')).status, 'invalid');
  reply(() => ({ valid: true, meta: { product_id: 7 } }));
  assert.equal((await lic.validate('K', 'i')).status, 'invalid');
  global.fetch = async () => { throw new Error('offline'); };
  await assert.rejects(lic.validate('K', 'i')); // offline -> throw, bukan "invalid"

  const t = 1e12;
  assert.equal(lic.isPro({ status: 'active', validatedAt: t }, t + 864e5), true);
  assert.equal(lic.isPro({ status: 'active', validatedAt: t }, t + lic.GRACE + 1), false); // lewat masa tenggang
  assert.equal(lic.isPro({ status: 'invalid', validatedAt: t }, t), false);
  assert.equal(lic.isPro(undefined, t), false);

  console.log('OK');
})().catch((err) => { console.error(err); process.exit(1); });
