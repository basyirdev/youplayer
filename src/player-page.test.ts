// docs/player.html (GitHub Pages): hash CSP harus cocok dengan <script> inline-nya, dan regex hash-nya
// hanya menerima bentuk yang dihasilkan media.playerUrl().
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parse, playerUrl } from './media.ts';

const page = readFileSync(new URL('../docs/player.html', import.meta.url), 'utf8');
const js = page.match(/<script>([\s\S]*?)<\/script>/)![1];

test('hash CSP cocok', () => {
  const h = createHash('sha256').update(js.replace(/\r\n/g, '\n')).digest('base64');
  assert.ok(page.includes(`'sha256-${h}'`), 'hash CSP docs/player.html usang: ' + h);
});

test('regex fragment', () => {
  const re = new RegExp(js.match(/const RE = \/(.*)\/;/)![1]);
  for (const u of ['https://youtu.be/abc', 'https://www.youtube.com/watch?v=a-b_C1&list=PL_x-1', 'https://www.youtube.com/playlist?list=PLx'])
    for (const s of [0, 75]) {
      const frag = '#' + playerUrl(parse(u).embed!, s).split('#')[1];
      assert.ok(re.test(frag), frag);
    }
  for (const bad of ['#', '#a/b', '#abc?list=', '#abc?list=x&y', '#abc"onload="x', '#../watch', '#abc?autoplay=1', '#abc?start=x', '#abc&start=1&start=2'])
    assert.ok(!re.test(bad), bad);
  assert.deepEqual([...re.exec('#abc?list=PL1&start=5')!].slice(1), ['abc', 'PL1', '5']);
});
