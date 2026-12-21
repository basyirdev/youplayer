import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, fileItem, streamItem, revive, playerUrl, kindOf, PLAYER_PAGE } from './media.ts';

const e = (u: string) => parse(u).embed;

test('parse: YouTube / Spotify / Vimeo (kasus 0.2.x)', () => {
  assert.equal(e('https://www.youtube.com/watch?v=abc123&list=PL1'), 'https://www.youtube.com/embed/abc123?list=PL1');
  assert.equal(e('https://youtu.be/abc'), 'https://www.youtube.com/embed/abc');
  assert.equal(e('https://www.youtube.com/playlist?list=PLx'), 'https://www.youtube.com/embed/videoseries?list=PLx');
  assert.equal(e('https://m.youtube.com/shorts/Zz_1'), 'https://www.youtube.com/embed/Zz_1');
  assert.equal(e('https://music.youtube.com/watch?v=abc'), 'https://www.youtube.com/embed/abc');
  assert.equal(e('https://open.spotify.com/track/4uLU?si=x'), 'https://open.spotify.com/embed/track/4uLU');
  assert.equal(e('https://open.spotify.com/intl-id/track/4uLU'), 'https://open.spotify.com/embed/track/4uLU');
  assert.equal(e('https://vimeo.com/76979871'), 'https://player.vimeo.com/video/76979871');
  assert.equal(parse('https://youtu.be/abc').kind, 'youtube');
  assert.throws(() => parse('http://youtu.be/abc'));
  assert.throws(() => parse('javascript:alert(1)'));
  assert.equal(e('https://youtu.be/a/b'), 'https://youtu.be/a/b'); // id tak valid -> web, bukan embed YouTube
  assert.equal(parse('https://youtu.be/a/b').kind, 'web');
  assert.equal(parse('https://evil.com/?youtube.com').kind, 'web');
  assert.equal(parse('https://notyoutube.com/watch?v=abc').kind, 'web');
});

test('parse: sumber baru', () => {
  assert.equal(e('https://soundcloud.com/artist/track'), 'https://w.soundcloud.com/player/?visual=true&url=https%3A%2F%2Fsoundcloud.com%2Fartist%2Ftrack');
  assert.equal(e('https://www.dailymotion.com/video/x8abc12'), 'https://www.dailymotion.com/embed/video/x8abc12');
  assert.equal(e('https://dai.ly/x8abc12'), 'https://www.dailymotion.com/embed/video/x8abc12');
  assert.equal(e('https://archive.org/details/night_of_the_living_dead'), 'https://archive.org/embed/night_of_the_living_dead');
  const v = parse('https://cdn.example.com/films/My%20Movie.mp4?x=1');
  assert.deepEqual([v.kind, v.src, v.title, v.embed], ['video', 'https://cdn.example.com/films/My%20Movie.mp4?x=1', 'My Movie.mp4', undefined]);
  const h = parse('https://cdn.example.com/live/index.m3u8');
  assert.deepEqual([h.kind, h.hls], ['video', true]);
  assert.equal(parse('https://x.com/a.flac').kind, 'audio');
  assert.equal(kindOf('A.MKV'), 'video');
  assert.equal(kindOf('readme.txt'), null);
});

test('thumbnail', () => {
  assert.equal(parse('https://youtu.be/abc').thumb, 'https://i.ytimg.com/vi/abc/mqdefault.jpg');
  assert.equal(parse('https://www.youtube.com/playlist?list=PLx').thumb, undefined);
  assert.equal(parse('https://vimeo.com/123').thumb, undefined);
});

test('fileItem & streamItem', () => {
  const f = fileItem('file:///c%3A/Movies/Big%20Buck%20Bunny.mp4');
  assert.deepEqual([f.kind, f.title, f.src], ['video', 'Big Buck Bunny', 'file:///c%3A/Movies/Big%20Buck%20Bunny.mp4']);
  assert.equal(fileItem('file:///home/me/song.flac').kind, 'audio');
  assert.throws(() => fileItem('file:///home/me/notes.txt'));
  assert.throws(() => fileItem('https://x.com/a.mp4'));
  const r = streamItem('radio', 'http://stream.example.com/live', { title: 'Jazz' });
  assert.deepEqual([r.kind, r.src, r.title], ['radio', 'https://stream.example.com/live', 'Jazz']);
  assert.equal(streamItem('radio', 'https://x.com/a.m3u8', {}).hls, true);
});

test('revive: data tak dipercaya', () => {
  assert.equal(revive(null), null);
  assert.equal(revive({ url: 'javascript:alert(1)' }), null);
  assert.equal(revive({ url: 'http://youtu.be/abc' }), null);
  const old = { id: 'x', kind: 'youtube', url: 'https://youtu.be/abc', embed: 'https://evil.com', title: 'Lagu', thumb: 'http://evil.com/x.png' };
  const r = revive(old)!;
  assert.equal(r.embed, 'https://www.youtube.com/embed/abc'); // embed tidak dipercaya, dibangun ulang
  assert.equal(r.title, 'Lagu');
  assert.equal(r.thumb, 'https://i.ytimg.com/vi/abc/mqdefault.jpg');
  assert.equal(revive({ url: 'https://youtu.be/abc', title: 'x'.repeat(500) })!.title.length, 200);
  assert.equal(revive({ kind: 'radio', url: 'https://s.example/live', title: 'R' })!.kind, 'radio');
  assert.equal(revive({ url: 'file:///a/b.mp3' })!.kind, 'audio');
  assert.equal(revive({ url: 'https://open.spotify.com/track/1', uri: 'spotify:track:1' })!.uri, 'spotify:track:1');
  assert.equal(revive({ url: 'https://open.spotify.com/track/1', uri: 'javascript:x' })!.uri, undefined);
});

test('playerUrl', () => {
  const P = PLAYER_PAGE + '#';
  assert.equal(playerUrl(e('https://youtu.be/abc')!), P + 'abc');
  assert.equal(playerUrl(e('https://youtu.be/abc')!, 90.7), P + 'abc?start=90');
  assert.equal(playerUrl(e('https://www.youtube.com/watch?v=abc&list=PL1')!), P + 'abc?list=PL1');
  assert.equal(playerUrl(e('https://www.youtube.com/watch?v=abc&list=PL1')!, 5), P + 'abc?list=PL1&start=5');
  assert.equal(playerUrl(e('https://www.youtube.com/playlist?list=PLx')!), P + 'videoseries?list=PLx');
  assert.equal(playerUrl(e('https://vimeo.com/76979871')!, 30), 'https://player.vimeo.com/video/76979871?autoplay=1#t=30s');
  assert.equal(playerUrl(e('https://open.spotify.com/track/4uLU')!), 'https://open.spotify.com/embed/track/4uLU');
});

test('mpvArgs', async () => {
  const { mpvArgs, fileItem } = await import('./media.ts');
  assert.deepEqual(mpvArgs(parse('https://youtu.be/abc')), ['--force-window=yes', '--title=youtu.be', '--', 'https://youtu.be/abc']);
  const f = fileItem('file:///c%3A/Movies/a.mkv');
  assert.equal(mpvArgs(f, 'c:\\Movies\\a.mkv').at(-1), 'c:\\Movies\\a.mkv');
  assert.throws(() => mpvArgs(f)); // file tanpa path lokal
  assert.ok(!mpvArgs({ ...parse('https://youtu.be/abc'), title: 'a\nb' })[1].includes('\n'));
});
