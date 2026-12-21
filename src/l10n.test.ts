// Setiap string UI literal punya terjemahan Indonesia, dan setiap %kunci% package.json ada di kedua package.nls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const bundle = JSON.parse(read('l10n/bundle.l10n.id.json'));

test('string UI diterjemahkan', () => {
  const missing = new Set<string>();
  const src = ['src/extension.ts', 'src/webview/main.tsx', 'src/webview/player.tsx', 'src/sources/http.ts', 'src/sources/youtube.ts', 'src/sources/spotify.ts', 'src/sources/podcast.ts'].map(read).join('\n');
  const pats = [/\bt\('((?:[^'\\]|\\.)*)'/g, /\btitle(?:=|: )"([^"]+)"/g, /\btitle(?:=|: )'([^']+)'/g, /text="([^"]+)"/g, /SourceError\('[\w]+', '((?:[^'\\]|\\.)*)'\)/g];
  // teks tombol bersyarat di webview: title={x ? 'A' : 'B'}
  const view = read('src/webview/main.tsx');
  const found = [...pats.flatMap((re) => [...src.matchAll(re)]), ...view.matchAll(/[?:] '([A-Z][^']*)'(?= :|\})/g)];
  for (const m of found) for (const k of m.slice(1)) {
    const key = k?.replace(/\\'/g, "'");
    if (key && /[a-z]/i.test(key) && !(key in bundle)) missing.add(key);
  }
  assert.deepEqual([...missing], []);
});

test('package.nls lengkap', () => {
  const keys = [...read('package.json').matchAll(/"%([\w.]+)%"/g)].map((m) => m[1]);
  for (const f of ['package.nls.json', 'package.nls.id.json']) {
    const nls = JSON.parse(read(f));
    assert.deepEqual(keys.filter((k) => !(k in nls)), [], f);
  }
});
