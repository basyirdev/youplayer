import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from './library.ts';
import { parse } from './media.ts';

const it = (n: string) => ({ ...parse('https://youtu.be/v' + n), title: 'T' + n });

test('migrasi state 0.2.x: semua favorit/queue selamat', () => {
  const old = {
    history: [{ id: 'https://www.youtube.com/embed/a', kind: 'youtube', url: 'https://youtu.be/a', embed: 'https://www.youtube.com/embed/a', title: 'A' }],
    favorites: [
      { url: 'https://open.spotify.com/track/x', title: 'S' },
      { url: 'https://vimeo.com/1', title: 'V' },
      { url: 'javascript:alert(1)', title: 'jahat' },
    ],
    queue: [{ url: 'https://youtu.be/b', title: 'B' }], index: 0,
  };
  const l = L.migrate(old);
  assert.equal(l.v, 2);
  assert.deepEqual(l.favorites.map((x) => x.title), ['S', 'V']);
  assert.deepEqual([l.history[0].title, l.queue[0].title, l.index], ['A', 'B', 0]);
  assert.deepEqual([l.playlists, l.repeat, l.shuffle], [[], 'off', false]);
  assert.deepEqual(L.migrate(undefined), L.empty());
  assert.equal(L.migrate({ queue: [], index: 5 }).index, -1);
  assert.equal(L.migrate({ podcasts: [{ feed: 'javascript:x', title: 'x' }, { feed: 'https://f/rss', title: 'P' }] }).podcasts.length, 1);
  // round-trip 1.x
  const l2 = L.empty(); L.addToPlaylist(l2, 'Fokus', it('1')); l2.repeat = 'one';
  assert.deepEqual(L.migrate(JSON.parse(JSON.stringify(l2))), l2);
});

test('history, favorit', () => {
  const l = L.empty();
  L.addHistory(l, it('1')); L.addHistory(l, it('2')); L.addHistory(l, it('1'));
  assert.deepEqual(l.history.map((x) => x.title), ['T1', 'T2']);
  L.toggleFav(l, it('1')); assert.equal(l.favorites.length, 1);
  L.toggleFav(l, it('1')); assert.equal(l.favorites.length, 0);
});

test('queue: step, repeat, shuffle, dequeue, move', () => {
  const l = L.empty();
  assert.equal(L.setQueue(l, [it('1'), it('2'), it('3')])!.title, 'T1');
  assert.equal(L.step(l, 1)!.title, 'T2');
  assert.equal(L.step(l, 1)!.title, 'T3');
  assert.equal(L.step(l, 1), null);
  l.repeat = 'all';
  assert.equal(L.step(l, 1)!.title, 'T1');
  assert.equal(L.step(l, -1)!.title, 'T3');
  l.repeat = 'off'; l.shuffle = true; l.index = 0;
  const seq = [0.1, 0.5]; // 0.1 -> 0 (sama dengan sekarang, diulang), 0.5 -> 1
  assert.equal(L.step(l, 1, () => seq.shift()!)!.title, 'T2');
  l.shuffle = false;
  L.dequeue(l, 0); assert.deepEqual([l.index, l.queue[l.index].title], [0, 'T2']);
  L.moveQueue(l, 0, 1); assert.deepEqual([l.index, l.queue.map((x) => x.title)], [1, ['T3', 'T2']]);
  L.moveQueue(l, 1, 1); assert.equal(l.index, 1); // di luar batas: tidak berubah
  assert.equal(L.cycleRepeat(l), 'all'); assert.equal(L.cycleRepeat(l), 'one'); assert.equal(L.cycleRepeat(l), 'off');
});

test('resume', () => {
  const l = L.empty(), m = it('m');
  assert.equal(L.setResume(l, m, 100, 300), false); // pendek: tidak disimpan
  assert.equal(L.setResume(l, m, 100, 3600), true);
  assert.equal(L.resumeAt(l, m.id), 100);
  L.setResume(l, m, 3590, 3600); // hampir selesai -> dihapus
  assert.equal(L.resumeAt(l, m.id), 0);
});

test('mergeInto', () => {
  const l = L.empty(); L.toggleFav(l, it('1')); L.addToPlaylist(l, 'A', it('1'));
  const inc = L.empty(); L.toggleFav(inc, it('1')); L.toggleFav(inc, it('2')); L.addToPlaylist(inc, 'A', it('2')); L.addToPlaylist(inc, 'B', it('3'));
  L.mergeInto(l, inc);
  assert.deepEqual(l.favorites.map((x) => x.title), ['T1', 'T2']);
  assert.deepEqual(l.playlists.map((p) => [p.name, p.items.length]), [['A', 2], ['B', 1]]);
});
