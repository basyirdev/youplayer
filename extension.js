const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');
const media = require('./media');
const L = require('./library');
const lic = require('./licensing');
const yt = require('./search');
const player = require('./player');

const STALE = 12 * 36e5; // validasi ulang license kalau > 12 jam
const SEARCH_HELP = 'https://github.com/basyirdev/youplayer#youtube-search-setup';
let ctx, panel, sideView, lib, now = null, results = [], searchMsg = '', searchId = 0;
let sleepAt = 0, sleepTimer, bar, prevBar, nextBar, playerBase;

const getLic = () => ctx.globalState.get('lic');
const pro = () => lic.entitled(getLic(), Date.now());
const save = () => ctx.globalState.update('lib', lib);
const focusView = () => vscode.commands.executeCommand('youplayer.view.focus');

exports.activate = (c) => {
  ctx = c;
  lib = { ...L.empty(), ...ctx.globalState.get('lib') };
  const item = (text, command, tip) => {
    const b = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 0);
    Object.assign(b, { text, command, tooltip: tip });
    return b;
  };
  bar = item('$(play-circle) YouPlayer', 'youplayer.open', 'Buka YouPlayer');
  prevBar = item('$(chevron-left)', 'youplayer.prev', 'Sebelumnya');
  nextBar = item('$(chevron-right)', 'youplayer.next', 'Berikutnya');
  bar.show();
  ctx.subscriptions.push(bar, prevBar, nextBar);

  // Sidebar (Activity Bar). retainContextWhenHidden: musik tetap jalan saat sidebar ditutup.
  ctx.subscriptions.push(vscode.window.registerWebviewViewProvider('youplayer.view', {
    resolveWebviewView(v) {
      sideView = v;
      setup(v.webview);
      v.onDidDispose(() => { sideView = undefined; push(); });
    },
  }, { webviewOptions: { retainContextWhenHidden: true } }));

  const cmds = {
    open: focusView, openInEditor, playUrl, search: searchCmd, setApiKey,
    activate, deactivate, upgrade, sleep: sleepPick,
    next: () => stepQueue(1), prev: () => stepQueue(-1),
    exportLibrary, importLibrary,
  };
  for (const [name, fn] of Object.entries(cmds))
    ctx.subscriptions.push(vscode.commands.registerCommand('youplayer.' + name, fn));

  vscode.commands.executeCommand('setContext', 'youplayer.paid', lic.configured()); // menyembunyikan command lisensi
  refreshLicense().then(push);
  startPlayer().catch((e) => vscode.window.showErrorMessage('Player YouTube gagal dimulai: ' + e.message));
};

async function startPlayer() {
  const server = await player.start();
  ctx.subscriptions.push({ dispose: () => server.close() });
  // asExternalUri: di Remote/Codespaces port-nya diteruskan ke mesin pengguna
  const local = vscode.Uri.parse('http://127.0.0.1:' + server.address().port + '/');
  playerBase = (await vscode.env.asExternalUri(local)).toString();
  push();
}

exports.deactivate = () => clearTimeout(sleepTimer);

// ---------- tampilan: sidebar + panel editor ----------
function setup(w) {
  const root = vscode.Uri.joinPath(ctx.extensionUri, 'media');
  w.options = { enableScripts: true, localResourceRoots: [root] };
  const uri = (f) => w.asWebviewUri(vscode.Uri.joinPath(root, f));
  w.html = fs.readFileSync(path.join(ctx.extensionPath, 'media', 'panel.html'), 'utf8')
    .replaceAll('%CSP%', w.cspSource).replace('%JS%', uri('panel.js')).replace('%CSS%', uri('panel.css'));
  w.onDidReceiveMessage((m) => Object.hasOwn(handlers, m.type) && handlers[m.type](m));
}

// Panel di sebelah editor (lebih lebar untuk video). Saat terbuka, player pindah ke sini.
function openInEditor() {
  if (panel) return panel.reveal(undefined, true);
  panel = vscode.window.createWebviewPanel('youplayer', 'YouPlayer', vscode.ViewColumn.Beside, {
    enableScripts: true, retainContextWhenHidden: true,
  });
  setup(panel.webview);
  panel.onDidDispose(() => { panel = undefined; push(); });
  push();
}

function push() {
  const l = (v) => (v === Infinity ? null : v);
  const limits = L.lim(pro());
  bar.text = '$(play-circle) ' + (now ? now.title.slice(0, 30) : 'YouPlayer');
  for (const b of [prevBar, nextBar]) pro() ? b.show() : b.hide();
  // embed YouTube lewat server lokal; null selama server belum siap
  const view = now?.kind === 'youtube'
    ? { ...now, embed: playerBase ? playerBase + '?u=' + encodeURIComponent(now.embed) : null }
    : now;
  const base = {
    now: view, results, searchMsg, searchId,
    history: lib.history, favorites: lib.favorites, queue: lib.queue, index: lib.index,
    pro: pro(), paid: lic.configured(), sleepAt,
    limits: { favorites: l(limits.favorites), history: l(limits.history), queue: l(limits.queue) },
  };
  // hanya SATU tampilan yang memegang iframe player, supaya tidak ada suara ganda
  const host = panel ? panel.webview : sideView?.webview;
  for (const w of [panel?.webview, sideView?.webview])
    w?.postMessage({ type: 'state', state: { ...base, player: w === host, inEditor: w === panel?.webview } });
}

// ---------- pemutaran ----------
async function play(raw) {
  let item;
  try { item = media.parse(raw); }
  catch (e) { return vscode.window.showErrorMessage('URL tidak valid: ' + e.message); }
  now = item;
  L.addHistory(lib, item, pro());
  save();
  if (!panel && !sideView?.visible) focusView(); // dipanggil dari command/status bar: tampilkan dulu
  push();
  // judul menyusul belakangan supaya pemutaran tidak menunggu jaringan
  item.title = await media.title(item);
  save(); push();
}

async function playUrl() {
  const clip = (await vscode.env.clipboard.readText()).trim();
  const url = await vscode.window.showInputBox({
    prompt: 'Link YouTube / Spotify / Vimeo / URL embed',
    value: /^https:\/\//.test(clip) ? clip : '',
    ignoreFocusOut: true,
  });
  if (url) play(url);
}

function stepQueue(d) {
  if (!pro()) return needPro('Queue');
  const it = L.step(lib, d);
  if (it) play(it.url);
  else vscode.window.showInformationMessage('Tidak ada item ' + (d > 0 ? 'berikutnya' : 'sebelumnya') + ' di queue.');
}

function setSleep(min) {
  if (!pro()) return needPro('Sleep timer');
  clearTimeout(sleepTimer);
  min = Math.min(Math.max(Number(min) || 0, 0), 720);
  sleepAt = min ? Date.now() + min * 6e4 : 0;
  if (min) sleepTimer = setTimeout(() => { now = null; sleepAt = 0; push(); }, min * 6e4);
  push();
}

async function sleepPick() {
  const p = await vscode.window.showQuickPick(
    ['Off', '15', '30', '60', '120'].map((label) => ({ label, description: label === 'Off' ? '' : 'menit' })),
    { placeHolder: 'Sleep timer' });
  if (p) setSleep(p.label === 'Off' ? 0 : p.label);
}

// ---------- pencarian YouTube ----------
async function search(q) {
  q = String(q || '').trim().slice(0, 200);
  if (!q) return;
  const key = await ctx.secrets.get('ytKey');
  if (!key) return needKey();
  const id = ++searchId;
  searchMsg = 'Mencari…'; results = []; push();
  let found = [], msg = '';
  try {
    const cfg = vscode.workspace.getConfiguration('youplayer');
    found = (await yt.searchYouTube(q, key, {
      max: cfg.get('search.maxResults'), safe: cfg.get('search.safeSearch'),
    })).map((r) => ({ ...media.parse('https://www.youtube.com/watch?v=' + r.videoId), title: r.title, by: r.by }));
    if (!found.length) msg = 'Tidak ada hasil.';
  } catch (e) { msg = e.message; }
  if (id !== searchId) return; // pencarian yang lebih baru sudah jalan
  results = found; searchMsg = msg; push();
}

async function searchCmd() {
  await focusView();
  const q = await vscode.window.showInputBox({ prompt: 'Cari di YouTube', ignoreFocusOut: true });
  if (q) search(q);
}

async function needKey() {
  const c = await vscode.window.showInformationMessage(
    'Pencarian YouTube butuh API key gratis dari Google (cukup sekali).', 'Masukkan key', 'Cara mendapatkan');
  if (c === 'Masukkan key') setApiKey();
  else if (c) vscode.env.openExternal(vscode.Uri.parse(SEARCH_HELP));
}

async function setApiKey() {
  const key = (await vscode.window.showInputBox({
    prompt: 'YouTube Data API v3 key', password: true, ignoreFocusOut: true,
    validateInput: (v) => (v.trim().length < 20 ? 'Key terlalu pendek' : undefined),
  }))?.trim();
  if (!key) return;
  await ctx.secrets.store('ytKey', key); // SecretStorage (terenkripsi OS), bukan settings.json
  vscode.window.showInformationMessage('API key disimpan. Silakan cari lagi.');
}

// ---------- pesan dari webview ----------
const find = (id) => [now, ...results, ...lib.history, ...lib.favorites, ...lib.queue].find((x) => x && x.id === id);

// jalankan perubahan library; LimitError -> tawarkan upgrade
function change(fn) {
  try { fn(); save(); push(); }
  catch (e) {
    if (e.limit) needPro(e.message);
    else vscode.window.showErrorMessage(String(e.message || e));
  }
}

const handlers = {
  ready: push,
  play: (m) => play(m.url),
  search: (m) => search(m.q),
  openEditor: openInEditor,
  fav: (m) => change(() => { const it = find(m.id); it && L.toggleFav(lib, it, pro()); }),
  queueAdd: (m) => change(() => { const it = find(m.id); it && L.enqueue(lib, it, pro()); }),
  queueRemove: (m) => change(() => L.dequeue(lib, m.i)),
  queuePlay: (m) => { if (!pro()) return needPro('Queue'); lib.index = m.i; stepQueue(0); },
  next: () => stepQueue(1),
  prev: () => stepQueue(-1),
  sleep: (m) => setSleep(m.min),
  clearHistory: () => change(() => (lib.history = [])),
  activate: () => activate(),
  deactivate,
  upgrade,
};

// ---------- lisensi (nonaktif selama toko belum dikonfigurasi) ----------
async function refreshLicense(force) {
  const l = getLic();
  if (!l || (!force && Date.now() - l.validatedAt < STALE)) return;
  const key = await ctx.secrets.get('key');
  if (!key) return;
  try {
    const r = await lic.validate(key, l.instanceId);
    await ctx.globalState.update('lic', { ...l, status: r.status, validatedAt: Date.now() });
  } catch { /* offline: pakai masa tenggang */ }
}

async function activate() {
  const key = (await vscode.window.showInputBox({
    prompt: 'Masukkan license key YouPlayer Pro', password: true, ignoreFocusOut: true,
  }))?.trim();
  if (!key) return;
  try {
    const { instanceId } = await lic.activate(key, os.hostname());
    await ctx.secrets.store('key', key);
    await ctx.globalState.update('lic', { instanceId, status: 'active', validatedAt: Date.now() });
    vscode.window.showInformationMessage('YouPlayer Pro aktif. Terima kasih!');
  } catch (e) { vscode.window.showErrorMessage('Aktivasi gagal: ' + e.message); }
  push();
}

async function deactivate() {
  const l = getLic(), key = await ctx.secrets.get('key');
  if (!l || !key) return;
  try {
    await lic.deactivate(key, l.instanceId);
    await ctx.secrets.delete('key');
    await ctx.globalState.update('lic', undefined);
    vscode.window.showInformationMessage('License dilepas dari perangkat ini.');
  } catch (e) { vscode.window.showErrorMessage('Deaktivasi gagal: ' + e.message); }
  push();
}

function upgrade() {
  if (!lic.configured())
    return vscode.window.showInformationMessage('Toko belum dikonfigurasi: isi CONFIG di licensing.js (lihat DEVELOPING.md).');
  vscode.env.openExternal(vscode.Uri.parse(lic.CONFIG.checkoutUrl));
}

async function needPro(what) {
  const c = await vscode.window.showInformationMessage(`${what} adalah fitur Pro.`, 'Upgrade', 'Masukkan license key');
  if (c === 'Upgrade') upgrade();
  else if (c) activate();
}

// ---------- export / import ----------
async function exportLibrary() {
  if (!pro()) return needPro('Export library');
  const f = await vscode.window.showSaveDialog({ filters: { JSON: ['json'] }, defaultUri: vscode.Uri.file('youplayer-library.json') });
  if (f) await vscode.workspace.fs.writeFile(f, Buffer.from(JSON.stringify(lib, null, 2)));
}

async function importLibrary() {
  if (!pro()) return needPro('Import library');
  const [f] = (await vscode.window.showOpenDialog({ filters: { JSON: ['json'] }, canSelectMany: false })) || [];
  if (!f) return;
  try {
    const data = JSON.parse(Buffer.from(await vscode.workspace.fs.readFile(f)).toString());
    // bangun ulang item dari URL: isi file tidak dipercaya apa adanya
    const rebuild = (arr) => (Array.isArray(arr) ? arr : []).flatMap((x) => {
      try { return [{ ...media.parse(x.url), title: String(x.title || '').slice(0, 200) || new URL(x.url).hostname }]; }
      catch { return []; }
    });
    const merge = (a, b) => [...a, ...b.filter((x) => !a.some((y) => y.id === x.id))];
    lib.favorites = merge(lib.favorites, rebuild(data.favorites));
    lib.queue = merge(lib.queue, rebuild(data.queue)).slice(0, L.LIMITS.pro.queue);
    save(); push();
  } catch (e) { vscode.window.showErrorMessage('Import gagal: ' + e.message); }
}
