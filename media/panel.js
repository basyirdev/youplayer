const vscode = acquireVsCodeApi();
const $ = (id) => document.getElementById(id);
const send = (type, o = {}) => vscode.postMessage({ type, ...o });
let st, cur = null, tab = 'favorites', lastSearch = 0;

// link -> putar; teks lain -> cari
$('f').onsubmit = (e) => {
  e.preventDefault();
  const v = $('u').value.trim();
  if (!v) return;
  if (/^https?:\/\//i.test(v)) send('play', { url: v });
  else send('search', { q: v });
};
$('edit').onclick = () => send('openEditor');
$('ext').onclick = () => send('openExternal');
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
  // iframe hanya di tampilan yang memegang player (sidebar ATAU panel editor)
  const want = st.player && st.now ? st.now.embed : null;
  if (!want) {
    if (cur) { const p = $('p'), n = p.cloneNode(); n.removeAttribute('src'); p.replaceWith(n); cur = null; }
  } else if (want !== cur) { $('p').src = want; cur = want; }
  $('p').style.display = want ? '' : 'none';
  $('edit').style.display = st.player && !st.inEditor ? '' : 'none';
  $('ext').style.display = st.now ? '' : 'none';

  $('now').textContent = st.now
    ? (st.player ? '▶ ' : '▶ (diputar di editor) ') + st.now.title
    : 'Cari video atau lagu di atas, atau tempel link.';
  $('status').textContent = st.searchMsg || '';

  // tab: "Hasil" muncul setelah pencarian dan otomatis dibuka saat pencarian baru
  if (st.searchId !== lastSearch) { lastSearch = st.searchId; if (st.searchId) tab = 'results'; }
  const cap = (n, max) => (max === null ? `${n}` : `${n}/${max}`);
  const tabs = {};
  if (st.results.length || st.searchMsg) tabs.results = ['Hasil', `${st.results.length}`];
  tabs.favorites = ['★ Favorit', cap(st.favorites.length, st.limits.favorites)];
  tabs.history = ['Riwayat', `${st.history.length}`];
  tabs.queue = ['Queue' + (st.pro ? '' : ' 🔒'), st.pro ? `${st.queue.length}` : 'Pro'];
  if (!tabs[tab]) tab = 'favorites';
  $('tabs').replaceChildren(...Object.entries(tabs).map(([k, [label, n]]) =>
    btn(`${label} (${n})`, () => { tab = k; render(); }, k === tab ? 'on' : '')));

  const items = st[tab];
  const favIds = new Set(st.favorites.map((x) => x.id));
  const rows = items.map((it, i) => {
    const play = () => (tab === 'queue' ? send('queuePlay', { i }) : send('play', { url: it.url }));
    return el('div', { className: 'row' + (tab === 'queue' && i === st.index ? ' cur' : '') }, [
      ...(it.thumb ? [el('img', { src: it.thumb, alt: '', loading: 'lazy' })] : []),
      el('span', { className: 't', title: it.url, onclick: play },
        [el('div', { textContent: it.title }), ...(it.by ? [el('small', { textContent: it.by })] : [])]),
      btn(favIds.has(it.id) ? '★' : '☆', () => send('fav', { id: it.id }), 'ghost', 'Favorit'),
      tab === 'queue' ? btn('✕', () => send('queueRemove', { i }), 'ghost', 'Hapus dari queue')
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
