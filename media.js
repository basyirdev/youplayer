// Ubah URL apa pun jadi URL embed. Murni (tanpa vscode) supaya bisa dites.
const ID = /^[\w-]+$/;
const ytThumb = (id) => 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg';

function parse(raw) {
  const u = new URL(String(raw).trim());
  if (u.protocol !== 'https:') throw new Error('Harus https');
  const h = u.hostname.replace(/^(www|m)\./, '');
  let embed = u.href, kind = 'web', thumb;

  if (h === 'youtu.be' && ID.test(u.pathname.slice(1))) {
    kind = 'youtube'; thumb = ytThumb(u.pathname.slice(1));
    embed = 'https://www.youtube.com/embed/' + u.pathname.slice(1);
  } else if (h.endsWith('youtube.com')) {
    const v = u.searchParams.get('v'), list = u.searchParams.get('list');
    const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/);
    const id = v || (m && m[1]);
    if (id && ID.test(id)) {
      kind = 'youtube'; thumb = ytThumb(id);
      embed = 'https://www.youtube.com/embed/' + id + (list && ID.test(list) ? '?list=' + list : '');
    } else if (list && ID.test(list)) {
      kind = 'youtube'; embed = 'https://www.youtube.com/embed/videoseries?list=' + list;
    }
  } else if (h === 'open.spotify.com') {
    kind = 'spotify';
    embed = 'https://open.spotify.com' + (u.pathname.startsWith('/embed') ? '' : '/embed') + u.pathname;
  } else if (h === 'vimeo.com') {
    const m = u.pathname.match(/^\/(\d+)/);
    if (m) { kind = 'vimeo'; embed = 'https://player.vimeo.com/video/' + m[1]; }
  }
  return { id: embed, kind, url: u.href, embed, title: u.hostname, ...(thumb && { thumb }) };
}

const OEMBED = {
  youtube: 'https://www.youtube.com/oembed?format=json&url=',
  spotify: 'https://open.spotify.com/oembed?url=',
  vimeo: 'https://vimeo.com/api/oembed.json?url=',
};

// Judul untuk daftar library; gagal/offline -> pakai hostname.
async function title(item) {
  const ep = OEMBED[item.kind];
  if (!ep) return item.title;
  try {
    const r = await fetch(ep + encodeURIComponent(item.url), { signal: AbortSignal.timeout(4000) });
    return String((await r.json()).title || item.title).slice(0, 200);
  } catch { return item.title; }
}

// Embed YouTube langsung gagal di webview (Error 153: tak ada Referer, dan server localhost diblokir Chromium).
// Jadi dibungkus halaman statis https (docs/player.html di GitHub Pages); ID video dikirim lewat #fragment.
const PLAYER_PAGE = 'https://basyirdev.github.io/youplayer/player.html?v=5';
const YT_EMBED = 'https://www.youtube.com/embed/';
const playerUrl = (embed) => (embed.startsWith(YT_EMBED) ? PLAYER_PAGE + '#' + embed.slice(YT_EMBED.length) : embed);

module.exports = { parse, title, playerUrl };
