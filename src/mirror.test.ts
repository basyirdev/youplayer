import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Mirror, VIEW, browserCandidates, findBrowser, seekJs, toCdp } from './mirror.ts';
import { mirrorUrl, parse } from './media.ts';

test('browserCandidates per platform', () => {
  const w = browserCandidates('win32', { PROGRAMFILES: 'C:\\PF', LOCALAPPDATA: 'C:\\L' });
  assert.ok(w.some((p) => p.endsWith('Google\\Chrome\\Application\\chrome.exe')) && w.some((p) => p.endsWith('msedge.exe')));
  assert.ok(browserCandidates('darwin', {}).includes('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'));
  assert.ok(browserCandidates('linux', {}).includes('/usr/bin/chromium'));
  assert.equal(findBrowser('Z:\\nope\\browser.exe'), undefined); // path manual yang salah tidak jatuh ke tebakan lain
});

test('toCdp: mouse, wheel, key', () => {
  assert.deepEqual(toCdp({ k: 'down', x: 0.5, y: 0.5, b: 0 }), { method: 'Input.dispatchMouseEvent',
    params: { type: 'mousePressed', x: VIEW.w / 2, y: VIEW.h / 2, button: 'left', clickCount: 1 } });
  assert.equal((toCdp({ k: 'move', x: 2, y: -3 })!.params as any).x, VIEW.w); // dibatasi 0..1
  assert.equal((toCdp({ k: 'move', x: NaN, y: 0 })!.params as any).x, 0);
  assert.equal((toCdp({ k: 'up', x: 0, y: 0, b: 2 })!.params as any).button, 'right');
  assert.equal((toCdp({ k: 'wheel', x: 0, y: 0, dx: 0, dy: 99999 })!.params as any).deltaY, 1000);
  assert.deepEqual(toCdp({ k: 'key', down: true, key: 'k', code: 'KeyK' })!.params,
    { type: 'keyDown', key: 'k', code: 'KeyK', windowsVirtualKeyCode: 75, text: 'k' });
  assert.deepEqual(toCdp({ k: 'key', down: true, key: 'ArrowRight', code: 'ArrowRight' })!.params,
    { type: 'rawKeyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
  assert.equal((toCdp({ k: 'key', down: false, key: ' ', code: 'Space' })!.params as any).type, 'keyUp');
  assert.equal(toCdp({ k: 'toggle' }), null);
});

test('seekJs hanya menyisipkan angka', () => {
  assert.match(seekJs(10), /currentTime\+10\)/);
  assert.match(seekJs(NaN as any), /currentTime\+0\)/);
  assert.match(seekJs('1);alert(1' as any), /currentTime\+0\)/);
});

test('mirrorUrl: halaman top-level tanpa pembungkus', () => {
  const yt = parse('https://www.youtube.com/watch?v=abc&list=PL1').embed!;
  assert.equal(mirrorUrl(yt), 'https://www.youtube.com/embed/abc?list=PL1&autoplay=1&rel=0');
  assert.equal(mirrorUrl(yt, 61.9), 'https://www.youtube.com/embed/abc?list=PL1&autoplay=1&rel=0&start=61');
  assert.equal(mirrorUrl(parse('https://vimeo.com/76979871').embed!, 30), 'https://player.vimeo.com/video/76979871?autoplay=1#t=30s');
});

// Uji sungguhan dengan Chrome/Edge + internet: YP_E2E=1 npm test
test('e2e: memutar YouTube lewat browser tersembunyi', { skip: !process.env.YP_E2E }, async () => {
  const browser = findBrowser(process.env.YP_BROWSER);
  assert.ok(browser, 'tidak ada browser Chromium');
  let frames = 0, last = { t: 0, d: 0, playing: false, ended: false }, exited = false;
  let ended = 0;
  const m = new Mirror({ frame: () => frames++, state: (s) => { last = s; if (s.ended) ended++; }, exit: () => (exited = true) }, { mute: true });
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  try {
    await m.open(browser, mirrorUrl(parse('https://www.youtube.com/watch?v=jNQXAC9IVRw').embed!));
    // iklan awal diabaikan oleh Mirror: tunggu sampai state video pilihan (19 dtk) muncul
    for (let i = 0; i < 60 && !(last.d > 18 && last.playing); i++) await sleep(1000);
    assert.ok(frames > 10, 'frames ' + frames);
    assert.ok(last.playing && last.d > 18, JSON.stringify(last));
    assert.equal(ended, 0, 'iklan tidak boleh dihitung sebagai selesai');
    m.input({ k: 'toggle' });
    await sleep(2500);
    assert.equal(last.playing, false, 'jeda');
    const t0 = last.t;
    m.input({ k: 'seek', d: 5 });
    await sleep(2500);
    assert.ok(last.t >= t0 + 4, `seek ${t0} -> ${last.t}`);
    m.input({ k: 'toggle' });
    for (let i = 0; i < 25 && !last.ended; i++) await sleep(1000); // sampai habis
    assert.ok(last.ended, JSON.stringify(last));
  } finally {
    m.close();
  }
  for (let i = 0; i < 10 && !exited; i++) await sleep(500);
  assert.ok(exited, 'browser harus tertutup');
});
