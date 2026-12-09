const vscode = acquireVsCodeApi();
const $ = (id) => document.getElementById(id);
const send = (type, o = {}) => vscode.postMessage({ type, ...o });
let st, cur = null, tab = 'favorites';

$('f').onsubmit = (e) => {
  e.preventDefault();
  const url = $('u').value.trim();
  if (url) send('play', { url });
};
$('sleep').onchange = (e) => { if (e.target.value !== '') send('sleep', { min: e.target.value }); e.target.value = ''; };
window.addEventListener('message', (e) => { if (e.data.type === 'state') { st = e.data.state; render(); } });
send('ready');

// elemen dibuat lewat DOM + textContent: judul dari jaringan tidak pernah jadi HTML
function el(tag, props = {}, kids = []) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
}
const btn = (text, onclick, cls = 'ghost', title = '') => el('button', { textContent: text, onclick, className: cls, title });

function render() {
  const p = $('p');
  if (!st.now) {
    if (cur) { const n = p.cloneNode(); n.removeAttribute('src'); p.replaceWith(n); cur = null; }
  } else if (st.now.embed !== cur) { p.src = st.now.embed; cur = st.now.embed; }
  $('now').textContent = st.now ? '▶ ' + st.now.title : '';

  const cap = (n, max) => (max === null ? `${n}` : `${n}/${max}`);
  const tabs = { favorites: ['★ Favorit', st.favorites.length, st.limits.favorites],
                 history: ['Riwayat', st.history.length, null],
                 queue: ['Queue' + (st.pro ? '' : ' 🔒'), st.queue.length, st.pro ? null : 0] };
  $('tabs').replaceChildren(...Object.entries(tabs).map(([k, [label, n, max]]) =>
    btn(`${label} (${k === 'queue' && !st.pro ? 'Pro' : cap(n, max)})`, () => { tab = k; render(); }, k === tab ? 'on' : '')));

  const items = st[tab];
  const favIds = new Set(st.favorites.map((x) => x.id));
  const rows = items.map((it, i) => {
    const play = () => (tab === 'queue' ? send('queuePlay', { i }) : send('play', { url: it.url }));
    return el('div', { className: 'row' + (tab === 'queue' && i === st.index ? ' cur' : '') }, [
      el('span', { className: 't', textContent: it.title, title: it.url, onclick: play }),
      btn(favIds.has(it.id) ? '★' : '☆', () => send('fav', { id: it.id }), 'ghost', 'Favorit'),
      tab === 'queue' ? btn('✕', () => send('queueRemove', { i }), 'ghost', 'Hapus')
                      : btn(st.pro ? '＋' : '🔒', () => send('queueAdd', { id: it.id }), 'ghost', 'Tambah ke queue'),
    ]);
  });
  if (tab === 'history' && items.length) rows.push(btn('Hapus riwayat', () => send('clearHistory'), 'link'));
  $('list').replaceChildren(...(rows.length ? rows : [el('div', { className: 'empty', textContent: 'Kosong.' })]));

  $('tier').textContent = st.paid ? (st.pro ? 'Pro ✓' : 'Free') : '';
  $('sleep').firstElementChild.textContent = st.sleepAt
    ? 'Sleep ' + new Date(st.sleepAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : 'Sleep timer' + (st.pro ? '' : ' 🔒');
  $('acct').replaceChildren(...(!st.paid ? [] : st.pro
    ? [btn('Lepas license', () => send('deactivate'), 'link')]
    : [btn('Upgrade ke Pro', () => send('upgrade'), 'link'), btn('Punya key?', () => send('activate'), 'link')]));
}
