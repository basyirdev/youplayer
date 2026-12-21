import * as vscode from 'vscode';
import * as L from './library.ts';
import { spawn } from 'node:child_process';
import { Mirror, findBrowser } from './mirror.ts';
import { enrich, fileItem, isNative, kindOf, mirrorUrl, mpvArgs, parse, playerUrl } from './media.ts';
import { toVtt } from './subtitles.ts';
import { searchYouTube } from './sources/youtube.ts';
import { searchArchive } from './sources/archive.ts';
import { searchRadio } from './sources/radio.ts';
import { fetchFeed, searchPodcasts } from './sources/podcast.ts';
import * as S from './sources/spotify.ts';
import type { Kind, Lib, MediaItem, NowPlaying, Source, SpotifyState, ToHost, ToView, ViewState } from './types.ts';

const t = vscode.l10n.t;
const YT_HELP = 'https://github.com/basyirdev/youplayer#youtube-search-setup';
const MPV_HELP = 'https://github.com/basyirdev/youplayer#external-player-mpv';
const SPOTIFY_HELP = 'https://github.com/basyirdev/youplayer#spotify-setup';
const SOURCES: Source[] = ['youtube', 'spotify', 'archive', 'radio', 'podcast'];
const MAX_ROOTS = 30;
const MAX_SCAN = 2000;

let ctx: vscode.ExtensionContext;
let panel: vscode.WebviewPanel | undefined, side: vscode.WebviewView | undefined;
let lib: Lib;
let now: MediaItem | null = null, seq = 0, startAt = 0, vtt: string | undefined;
let pos = { t: 0, d: 0, playing: false };
// Pemutaran lewat browser tersembunyi bila VS Code ini tak bisa decode audio Opus/AAC (lihat mirror.ts)
const MIRROR_KINDS: Kind[] = ['youtube', 'vimeo', 'dailymotion', 'archive'];
let canDecode: boolean | undefined; // dilaporkan webview
let mirror: Mirror | undefined, mirrorOn = false, mirrorEnded = false, lastFrame = '';
let source: Source = 'youtube', results: MediaItem[] = [], searchMsg = '', searchId = 0;
let episodes: ViewState['episodes'] = null;
let sleepAt = 0, sleepTimer: NodeJS.Timeout | undefined, saveTimer: NodeJS.Timeout | undefined;
let sp: SpotifyState = { configured: false, connected: false, devices: [] };
let roots: string[] = [];
let bar: vscode.StatusBarItem, prevBar: vscode.StatusBarItem, nextBar: vscode.StatusBarItem;

const save = () => { clearTimeout(saveTimer); saveTimer = undefined; return ctx.globalState.update('lib', lib); };
const saveSoon = () => { saveTimer ??= setTimeout(save, 10_000); };
const focusView = () => vscode.commands.executeCommand('youplayer.view.focus');
const hostView = () => (panel ? panel.webview : side?.webview);
const errMsg = (e: any) => t(String(e?.message || e));

export function activate(c: vscode.ExtensionContext) {
  ctx = c;
  lib = L.migrate(ctx.globalState.get('lib'));
  const s = ctx.globalState.get<Source>('source');
  if (s && SOURCES.includes(s)) source = s;
  roots = ctx.globalState.get<string[]>('roots', []).filter((r) => typeof r === 'string').slice(-MAX_ROOTS);

  const item = (prio: number, command: string, text: string, tooltip: string) => {
    const b = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, prio);
    Object.assign(b, { command, text, tooltip });
    ctx.subscriptions.push(b);
    return b;
  };
  prevBar = item(3, 'youplayer.prev', '$(chevron-left)', t('Previous'));
  bar = item(2, 'youplayer.open', '', '');
  nextBar = item(1, 'youplayer.next', '$(chevron-right)', t('Next'));
  bar.show();

  // retainContextWhenHidden: musik tetap jalan saat sidebar ditutup.
  ctx.subscriptions.push(vscode.window.registerWebviewViewProvider('youplayer.view', {
    resolveWebviewView(v) {
      side = v;
      if (!panel) movePlayer();
      setup(v.webview);
      v.onDidChangeVisibility(() => v.visible && refreshSpotify());
      v.onDidDispose(() => { side = undefined; push(); });
    },
  }, { webviewOptions: { retainContextWhenHidden: true } }));

  const cmds: Record<string, (...a: any[]) => unknown> = {
    open: focusView, openInEditor, playUrl, search: searchCmd, openFile, openFolder, playResource,
    togglePlay, next: () => stepQueue(1), prev: () => stepQueue(-1), stop,
    shuffle: () => change(() => (lib.shuffle = !lib.shuffle)), repeat: () => change(() => L.cycleRepeat(lib)),
    sleep: sleepPick, setApiKey, spotifyConnect, spotifyDisconnect, exportLibrary, importLibrary,
  };
  for (const [name, fn] of Object.entries(cmds))
    ctx.subscriptions.push(vscode.commands.registerCommand('youplayer.' + name, fn));

  sp.configured = !!clientId();
  ctx.subscriptions.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (e.affectsConfiguration('youplayer.spotify.clientId')) { sp.configured = !!clientId(); push(); }
  }));
  ctx.secrets.get('spotify').then((v) => { sp.connected = !!v; refreshSpotify(); });
  const poll = setInterval(() => (side?.visible || panel?.visible) && refreshSpotify(), 5000);
  ctx.subscriptions.push({ dispose: () => clearInterval(poll) });
  push();
}

export function deactivate() {
  clearTimeout(sleepTimer);
  closeMirror();
  if (saveTimer) return save();
}

// ---------- tampilan: sidebar + panel editor ----------
function rootUris() {
  return [
    vscode.Uri.joinPath(ctx.extensionUri, 'dist'),
    ...(vscode.workspace.workspaceFolders || []).map((f) => f.uri),
    ...roots.map((r) => vscode.Uri.parse(r)),
  ];
}

/** Izinkan webview membaca file / folder lokal (localResourceRoots). Peka huruf besar kecuali di Windows. */
function allowRoot(dir: vscode.Uri) {
  const p = (u: vscode.Uri) => {
    const s = u.fsPath.replace(/\\/g, '/').replace(/\/+$/, '');
    return process.platform === 'win32' ? s.toLowerCase() : s;
  };
  if (rootUris().some((r) => p(dir) === p(r) || p(dir).startsWith(p(r) + '/'))) return;
  roots = [...roots.filter((r) => r !== dir.toString()), dir.toString()].slice(-MAX_ROOTS);
  ctx.globalState.update('roots', roots);
  for (const w of [panel?.webview, side?.webview]) if (w) w.options = { ...w.options, localResourceRoots: rootUris() };
}

function setup(w: vscode.Webview) {
  w.options = { enableScripts: true, localResourceRoots: rootUris() };
  const dist = (f: string) => w.asWebviewUri(vscode.Uri.joinPath(ctx.extensionUri, 'dist', f));
  const csp = w.cspSource;
  w.html = `<!DOCTYPE html><html><head><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src https:; img-src https: data: ${csp}; media-src https: blob: ${csp}; connect-src https:; style-src ${csp}; script-src ${csp};">
<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="${dist('webview.css')}">
</head><body><div id="app"></div><script src="${dist('webview.js')}"></script></body></html>`;
  w.onDidReceiveMessage((m: ToHost) => {
    try { onMessage(m); } catch (e) { vscode.window.showErrorMessage(errMsg(e)); }
  });
}

/** Player berpindah view: lanjutkan dari posisi terakhir. */
function movePlayer() {
  if (!now) return;
  startAt = pos.t; seq++;
}

function openInEditor() {
  if (panel) return panel.reveal(undefined, true);
  panel = vscode.window.createWebviewPanel('youplayer', 'YouPlayer', vscode.ViewColumn.Beside, { retainContextWhenHidden: true });
  panel.iconPath = vscode.Uri.joinPath(ctx.extensionUri, 'icon.png');
  movePlayer();
  setup(panel.webview);
  panel.onDidChangeViewState(() => panel?.visible && refreshSpotify());
  panel.onDidDispose(() => { panel = undefined; movePlayer(); push(); });
}

function viewState(w: vscode.Webview, player: boolean, inEditor: boolean): ViewState {
  let n: NowPlaying | null = null;
  if (now) {
    const native = isNative(now.kind);
    const play = !native ? playerUrl(now.embed!, startAt)
      : now.src!.startsWith('file:') ? w.asWebviewUri(vscode.Uri.parse(now.src!)).toString() : now.src!;
    n = { ...now, play, native, start: startAt, ...(vtt && { vtt }), ...(mirrorOn && { mirror: true }) };
  }
  return {
    now: n, seq, player, inEditor, playing: pos.playing, source, results, searchMsg, searchId,
    lib, episodes, spotify: sp, sleepAt, l10n: vscode.l10n.bundle,
  };
}

function push() {
  updateBar();
  // hanya SATU view yang memegang player, supaya tidak ada suara ganda
  const host = hostView();
  for (const w of [panel?.webview, side?.webview])
    if (w) w.postMessage({ type: 'state', state: viewState(w, w === host, w === panel?.webview) } satisfies ToView);
}

function cmd(c: Extract<ToView, { type: 'cmd' }>) { hostView()?.postMessage(c); }

function updateBar() {
  if (now) {
    bar.text = (pos.playing ? '$(debug-pause) ' : '$(play) ') + now.title.slice(0, 30);
    bar.tooltip = now.title + (now.by ? ' — ' + now.by : '') + '\n' + t('Click to play/pause');
    bar.command = 'youplayer.togglePlay';
  } else {
    bar.text = '$(play-circle) YouPlayer';
    bar.tooltip = t('Open YouPlayer');
    bar.command = 'youplayer.open';
  }
  for (const b of [prevBar, nextBar]) now && lib.queue.length ? b.show() : b.hide();
}

// ---------- pemutaran ----------
async function play(item: MediaItem, start?: number) {
  if (item.kind === 'feed') return openFeed(item.url);
  if (item.kind === 'spotify' && item.uri && sp.connected) {
    try { await spotify().play(item.uri); setTimeout(refreshSpotify, 500); return; }
    catch (e) { vscode.window.showWarningMessage(errMsg(e) + ' ' + t('Playing the preview player instead.')); }
  }
  vtt = undefined;
  if (item.src?.startsWith('file:')) {
    const f = vscode.Uri.parse(item.src);
    allowRoot(f); // file itu sendiri, bukan foldernya (library impor tidak boleh membuka seluruh drive)
    vtt = await findSubs(f);
  }
  now = item; seq++;
  startAt = start ?? L.resumeAt(lib, item.id);
  pos = { t: startAt, d: 0, playing: true };
  mirrorEnded = false;
  const browser = MIRROR_KINDS.includes(item.kind) ? mirrorBrowser() : undefined;
  if (!browser) closeMirror();
  mirrorOn = !!browser;
  L.addHistory(lib, item);
  save();
  if (!panel && !side?.visible) await focusView();
  push();
  if (browser) startMirror(item, browser);
  // judul menyusul belakangan supaya pemutaran tidak menunggu jaringan
  const e = await enrich(item);
  if (e.title !== item.title || e.thumb !== item.thumb || e.by !== item.by) {
    for (const x of [item, ...lib.history, ...lib.favorites, ...lib.queue]) if (x.id === item.id) Object.assign(x, e);
    save(); push();
  }
}

/** Browser Chromium untuk pemutaran tersembunyi, atau undefined bila tak perlu / tak ada. */
function mirrorBrowser() {
  const cfg = vscode.workspace.getConfiguration('youplayer');
  const mode = cfg.get<string>('playback.useBrowser', 'auto');
  if (mode === 'never' || (mode === 'auto' && canDecode !== false)) return undefined;
  return findBrowser(cfg.get<string>('playback.browserPath', ''));
}

async function startMirror(item: MediaItem, browser: string) {
  mirror ??= new Mirror({
    frame: (d) => { lastFrame = d; hostView()?.postMessage({ type: 'frame', data: d } satisfies ToView); },
    state: (s) => {
      onStatus(s.t, s.d, s.playing);
      if (s.ended && !mirrorEnded) { mirrorEnded = true; onEnded(); }
    },
    exit: () => { // jendela ditutup pengguna / browser mati
      if (!mirrorOn) return;
      mirrorOn = false; pos.playing = false; push();
      vscode.window.showWarningMessage(t('The browser window used for playback was closed.'));
    },
  }, { mute: process.env.YOUPLAYER_MUTE === '1' }); // knob dev: uji otomatis tanpa suara
  try { await mirror.open(browser, mirrorUrl(item.embed!, startAt)); }
  catch (e) {
    if (now?.id !== item.id) return;
    mirrorOn = false; push();
    vscode.window.showErrorMessage(t('Could not start the browser for playback: {0}', errMsg(e)));
  }
}

function closeMirror() { mirrorOn = false; lastFrame = ''; mirror?.close(); }

function stop() {
  closeMirror();
  now = null; seq++; pos = { t: 0, d: 0, playing: false };
  push();
}

async function playUrl() {
  const clip = (await vscode.env.clipboard.readText()).trim();
  const url = await vscode.window.showInputBox({
    prompt: t('YouTube / Spotify / Vimeo / SoundCloud / Dailymotion / Archive link, or a direct .mp4 / .mp3 / .m3u8 URL'),
    value: /^https:\/\//.test(clip) ? clip : '',
    ignoreFocusOut: true,
  });
  if (url) playLink(url);
}

function playLink(url: string) {
  try { play(parse(url)); }
  catch { vscode.window.showErrorMessage(t('Invalid link. Only https:// links are supported.')); }
}

function stepQueue(d: number) {
  const it = L.step(lib, d);
  if (it) play(it, 0);
  else vscode.window.showInformationMessage(d > 0 ? t('Nothing next in the queue.') : t('Nothing before this in the queue.'));
}

function playQueue(i: number) {
  if (!lib.queue[i]) return;
  lib.index = i;
  play(lib.queue[i]);
}

function onEnded() {
  if (!now) return;
  if (lib.repeat === 'one') return play(now, 0);
  if (now.kind === 'podcast') L.markDone(lib, now.id);
  L.setResume(lib, now, pos.d, pos.d); // selesai -> hapus posisi
  pos.playing = false;
  const fromQueue = lib.queue[lib.index]?.id === now.id;
  const it = fromQueue && L.step(lib, 1);
  if (it) play(it, 0);
  else { save(); push(); }
}

function onStatus(t: number, d: number, playing: boolean) {
  const changed = playing !== pos.playing;
  pos = { t, d, playing };
  if (now && Number.isFinite(d) && d >= L.RESUME_MIN && L.setResume(lib, now, t, d)) saveSoon();
  if (changed) push();
}

function togglePlay() {
  if (now && mirrorOn) return mirror?.input({ k: 'toggle' });
  if (now) return cmd({ type: 'cmd', cmd: 'toggle' });
  if (sp.connected) return spotifyAction('toggle');
  focusView();
}

function setSleep(min: number) {
  clearTimeout(sleepTimer);
  min = Math.min(Math.max(Number(min) || 0, 0), 720);
  sleepAt = min ? Date.now() + min * 6e4 : 0;
  if (min) sleepTimer = setTimeout(() => { sleepAt = 0; stop(); if (sp.connected && sp.playing) spotify().toggle(true).catch(() => {}); }, min * 6e4);
  push();
}

async function sleepPick() {
  const p = await vscode.window.showQuickPick(
    [{ label: t('Off'), min: 0 }, ...[15, 30, 45, 60, 90, 120].map((min) => ({ label: t('{0} minutes', min), min }))],
    { placeHolder: t('Sleep timer') });
  if (p) setSleep(p.min);
}

// ---------- file lokal ----------
const MEDIA_FILTER = { [t('Media')]: ['mp4', 'm4v', 'webm', 'mkv', 'mov', 'ogv', 'mp3', 'm4a', 'aac', 'flac', 'ogg', 'oga', 'opus', 'wav'] };

async function openFile() {
  const files = await vscode.window.showOpenDialog({ canSelectMany: true, filters: MEDIA_FILTER, openLabel: t('Play') });
  if (files?.length) playFiles(files);
}

function playResource(uri?: vscode.Uri, all?: vscode.Uri[]) {
  const list = (all?.length ? all : uri ? [uri] : []).filter((u) => u.scheme === 'file');
  if (list.length) playFiles(list);
}

function playFiles(files: vscode.Uri[]) {
  const items = files.flatMap((f) => { try { return [fileItem(f.toString())]; } catch { return []; } });
  if (!items.length) return;
  if (items.length === 1) return play(items[0]);
  const first = L.setQueue(lib, items);
  if (first) play(first);
}

async function openFolder() {
  const [dir] = (await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, openLabel: t('Play folder') })) || [];
  if (!dir) return;
  const items = await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: t('Scanning folder…') }, () => scan(dir));
  if (!items.length) return vscode.window.showInformationMessage(t('No audio or video files found in this folder.'));
  allowRoot(dir);
  const first = L.setQueue(lib, items);
  if (first) play(first);
}

async function scan(dir: vscode.Uri, depth = 0, out: MediaItem[] = []): Promise<MediaItem[]> {
  if (depth > 6 || out.length >= MAX_SCAN) return out;
  let entries: [string, vscode.FileType][] = [];
  try { entries = await vscode.workspace.fs.readDirectory(dir); } catch { return out; }
  entries.sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
  for (const [name, type] of entries) {
    if (out.length >= MAX_SCAN) break;
    const u = vscode.Uri.joinPath(dir, name);
    if (type & vscode.FileType.Directory) { if (!name.startsWith('.')) await scan(u, depth + 1, out); }
    else if (kindOf(name) === 'video' || kindOf(name) === 'audio') out.push(fileItem(u.toString()));
  }
  return out;
}

/** Subtitle bersaudara: film.vtt / film.srt / film.<bahasa>.srt */
async function findSubs(file: vscode.Uri): Promise<string | undefined> {
  const dir = vscode.Uri.joinPath(file, '..');
  const base = file.path.split('/').pop()!.replace(/\.[^.]+$/, '').toLowerCase();
  try {
    const names = (await vscode.workspace.fs.readDirectory(dir)).map(([n]) => n)
      .filter((n) => /\.(srt|vtt)$/i.test(n) && (n.toLowerCase().startsWith(base + '.')))
      .sort((a, b) => a.length - b.length);
    if (names[0]) return await readSubs(vscode.Uri.joinPath(dir, names[0]));
  } catch { /* folder tak terbaca */ }
}

async function readSubs(f: vscode.Uri) {
  const stat = await vscode.workspace.fs.stat(f);
  if (stat.size > 5 * 1024 * 1024) throw new Error(t('Subtitle file is too large.'));
  return toVtt(new TextDecoder().decode(await vscode.workspace.fs.readFile(f)));
}

async function loadSubs() {
  const [f] = (await vscode.window.showOpenDialog({ filters: { [t('Subtitles')]: ['srt', 'vtt'] }, canSelectMany: false })) || [];
  if (!f) return;
  try { vtt = await readSubs(f); push(); }
  catch (e) { vscode.window.showErrorMessage(errMsg(e)); }
}

// ---------- pencarian ----------
async function search(src: Source, q: string) {
  q = String(q || '').trim().slice(0, 200);
  if (!q || !SOURCES.includes(src)) return;
  setSource(src);
  if (src === 'youtube' && !(await ctx.secrets.get('ytKey'))) return needKey();
  if (src === 'spotify' && !sp.connected) return needSpotify();
  const id = ++searchId;
  searchMsg = t('Searching…'); results = []; push();
  let found: MediaItem[] = [], msg = '';
  try {
    const max = vscode.workspace.getConfiguration('youplayer').get<number>('search.maxResults', 15);
    found = src === 'youtube' ? await searchYouTube(q, (await ctx.secrets.get('ytKey'))!, {
      max, safe: vscode.workspace.getConfiguration('youplayer').get('search.safeSearch', 'moderate'),
    })
      : src === 'spotify' ? await spotify().search(q)
      : src === 'archive' ? await searchArchive(q)
      : src === 'radio' ? await searchRadio(q)
      : await searchPodcasts(q);
    if (!found.length) msg = t('No results.');
  } catch (e) { msg = errMsg(e); }
  if (id !== searchId) return; // pencarian yang lebih baru sudah jalan
  results = found; searchMsg = msg; push();
}

function setSource(s: Source) {
  if (!SOURCES.includes(s) || s === source) return;
  source = s;
  ctx.globalState.update('source', s);
}

async function searchCmd() {
  const labels: Record<Source, string> = { youtube: 'YouTube', spotify: 'Spotify', archive: t('Movies (Internet Archive)'), radio: t('Radio'), podcast: t('Podcasts') };
  const pick = await vscode.window.showQuickPick(SOURCES.map((s) => ({ label: labels[s], s, picked: s === source })), { placeHolder: t('Search where?') });
  if (!pick) return;
  await focusView();
  const q = await vscode.window.showInputBox({ prompt: t('Search {0}', pick.label), ignoreFocusOut: true });
  if (q) search(pick.s, q);
}

async function needKey() {
  const enter = t('Enter key'), how = t('How to get one');
  const c = await vscode.window.showInformationMessage(t('YouTube search needs a free API key from Google (one-time setup).'), enter, how);
  if (c === enter) setApiKey();
  else if (c) vscode.env.openExternal(vscode.Uri.parse(YT_HELP));
}

async function setApiKey() {
  const key = (await vscode.window.showInputBox({
    prompt: t('YouTube Data API v3 key'), password: true, ignoreFocusOut: true,
    validateInput: (v) => (v.trim().length < 20 ? t('Key is too short') : undefined),
  }))?.trim();
  if (!key) return;
  await ctx.secrets.store('ytKey', key); // SecretStorage (dienkripsi OS), bukan settings.json
  vscode.window.showInformationMessage(t('API key saved. Search again.'));
}

// ---------- podcast ----------
async function openFeed(feed: string) {
  const id = ++searchId;
  searchMsg = t('Loading episodes…'); push();
  try {
    const f = await fetchFeed(feed);
    if (id !== searchId) return;
    episodes = f; searchMsg = '';
    const sub = lib.podcasts.find((p) => p.feed === feed);
    if (sub && (sub.title !== f.title || sub.thumb !== f.thumb)) { Object.assign(sub, { title: f.title, thumb: f.thumb }); save(); }
  } catch (e) { if (id === searchId) searchMsg = errMsg(e); }
  push();
}

// ---------- Spotify ----------
const clientId = () => vscode.workspace.getConfiguration('youplayer').get<string>('spotify.clientId', '').trim();
const spStore: S.Store = {
  get: async () => { const v = await ctx.secrets.get('spotify'); try { return v ? JSON.parse(v) : undefined; } catch { return undefined; } },
  set: async (tok) => { tok ? await ctx.secrets.store('spotify', JSON.stringify(tok)) : await ctx.secrets.delete('spotify'); },
};
const spotify = () => S.client(clientId(), spStore);

async function spotifySetup() {
  const open = t('Open Spotify Dashboard'), enter = t('Enter Client ID'), guide = t('Setup guide');
  await vscode.env.clipboard.writeText(S.REDIRECT);
  const c = await vscode.window.showInformationMessage(
    t('Create an app in the Spotify Developer Dashboard, add the redirect URI {0} (copied to your clipboard), then enter its Client ID.', S.REDIRECT),
    open, enter, guide);
  if (c === open) vscode.env.openExternal(vscode.Uri.parse('https://developer.spotify.com/dashboard'));
  else if (c === guide) vscode.env.openExternal(vscode.Uri.parse(SPOTIFY_HELP));
  else if (c === enter) {
    const id = (await vscode.window.showInputBox({
      prompt: t('Spotify Client ID'), ignoreFocusOut: true,
      validateInput: (v) => (/^[0-9a-f]{32}$/i.test(v.trim()) ? undefined : t('A Client ID is 32 hexadecimal characters')),
    }))?.trim();
    if (!id) return;
    await vscode.workspace.getConfiguration('youplayer').update('spotify.clientId', id, vscode.ConfigurationTarget.Global);
    sp.configured = true;
    spotifyConnect();
  }
}

async function spotifyConnect() {
  const id = clientId();
  if (!id) return spotifySetup();
  const { verifier, challenge, state } = S.pkce();
  try {
    const code = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: t('Waiting for Spotify sign-in in your browser…') },
      () => S.waitForCode(state, () => vscode.env.openExternal(vscode.Uri.parse(S.authUrl(id, challenge, state)))));
    await spStore.set(await S.exchange(id, code, verifier));
    sp.connected = true;
    vscode.window.showInformationMessage(t('Spotify connected.'));
    refreshSpotify(true);
  } catch (e) { vscode.window.showErrorMessage(errMsg(e)); }
}

async function spotifyDisconnect() {
  await spStore.set(undefined);
  sp = { configured: !!clientId(), connected: false, devices: [] };
  push();
}

async function needSpotify() {
  const go = sp.configured ? t('Connect Spotify') : t('Set up Spotify');
  const c = await vscode.window.showInformationMessage(t('Searching Spotify requires connecting your Spotify account.'), go);
  if (c) spotifyConnect();
}

let spBusy = false;
async function refreshSpotify(force = false) {
  if (!sp.connected || !clientId() || (spBusy && !force)) return;
  spBusy = true;
  try {
    const next = { ...sp, track: undefined, device: undefined, ...(await spotify().state()) };
    if (JSON.stringify(next) !== JSON.stringify(sp)) { sp = next; push(); }
  } catch (e: any) {
    if (e?.code === 'auth') { await spStore.set(undefined); sp.connected = false; push(); }
  } finally { spBusy = false; }
}

async function spotifyAction(action: Extract<ToHost, { type: 'spotify' }>['action'], v?: string) {
  if (action === 'connect') return spotifyConnect();
  if (action === 'disconnect') return spotifyDisconnect();
  if (action === 'setup') return spotifySetup();
  try {
    const c = spotify();
    if (action === 'toggle') await c.toggle(!!sp.playing);
    else if (action === 'next') await c.next();
    else if (action === 'prev') await c.prev();
    else if (action === 'device' && v) await c.transfer(v);
    setTimeout(() => refreshSpotify(true), 400);
  } catch (e) { vscode.window.showWarningMessage(errMsg(e)); }
}

// ---------- playlist ----------
async function askName(value = '') {
  return (await vscode.window.showInputBox({ prompt: t('Playlist name'), value, ignoreFocusOut: true,
    validateInput: (v) => (v.trim() ? undefined : t('Name cannot be empty')) }))?.trim().slice(0, 100);
}

async function addToPlaylist(item: MediaItem) {
  const NEW = '$(add) ' + t('New playlist…');
  const pick = await vscode.window.showQuickPick([NEW, ...lib.playlists.map((p) => p.name)], { placeHolder: t('Add to playlist') });
  const name = pick === NEW ? await askName() : pick;
  if (name) change(() => L.addToPlaylist(lib, name, item));
}

// ---------- pesan dari webview ----------
const find = (id: string) => [now, ...results, ...lib.history, ...lib.favorites, ...lib.queue,
  ...lib.playlists.flatMap((p) => p.items), ...lib.resume.map((r) => r.item), ...(episodes?.items || [])]
  .find((x) => x && x.id === id) || null;

function change(fn: () => unknown) { fn(); save(); push(); }

function onMessage(m: ToHost) {
  const pl = 'i' in m ? lib.playlists[m.i] : undefined;
  switch (m.type) {
    case 'ready': return push();
    case 'play': { const it = find(m.id); return it && play(it); }
    case 'playUrl': return playLink(m.url);
    case 'search': return search(m.source, m.q);
    case 'source': setSource(m.source); return push();
    case 'fav': { const it = find(m.id); return it && change(() => L.toggleFav(lib, it)); }
    case 'queueAdd': { const it = find(m.id); return it && change(() => L.enqueue(lib, it)); }
    case 'addToPlaylist': { const it = find(m.id); return it && addToPlaylist(it); }
    case 'resumeRemove': return change(() => (lib.resume = lib.resume.filter((r) => r.item.id !== m.id)));
    case 'queueRemove': return change(() => L.dequeue(lib, m.i));
    case 'queueMove': return change(() => L.moveQueue(lib, m.i, m.d));
    case 'queuePlay': return playQueue(m.i);
    case 'queueClear': return change(() => { lib.queue = []; lib.index = -1; });
    case 'next': return stepQueue(1);
    case 'prev': return stepQueue(-1);
    case 'shuffle': return change(() => (lib.shuffle = !lib.shuffle));
    case 'repeat': return change(() => L.cycleRepeat(lib));
    case 'stop': return stop();
    case 'ended': return onEnded();
    case 'status': return onStatus(m.t, m.d, m.playing);
    case 'caps': canDecode = m.av; return;
    case 'mirror': if (mirrorOn) mirror?.input(m.ev); return;
    case 'mediaError': return mediaError(m.msg);
    case 'sleep': return setSleep(m.min);
    case 'clearHistory': return change(() => (lib.history = []));
    case 'openEditor': return openInEditor();
    case 'openMpv': return openMpv();
    case 'openExternal': return now && vscode.env.openExternal(vscode.Uri.parse(now.url));
    case 'openFile': return openFile();
    case 'openFolder': return openFolder();
    case 'loadSubs': return loadSubs();
    case 'setApiKey': return setApiKey();
    case 'plCreate': return askName().then((n) => n && !lib.playlists.some((p) => p.name === n) && change(() => lib.playlists.push({ name: n, items: [] })));
    case 'plPlay': { const first = pl && L.setQueue(lib, pl.items); return first && play(first, 0); }
    case 'plRename': return pl && askName(pl.name).then((n) => n && change(() => (pl.name = n)));
    case 'plDelete': {
      if (!pl) return;
      const del = t('Delete');
      return vscode.window.showWarningMessage(t('Delete playlist "{0}"?', pl.name), { modal: true }, del)
        .then((c) => c === del && change(() => lib.playlists.splice(lib.playlists.indexOf(pl), 1)));
    }
    case 'plRemove': return pl && m.j >= 0 && m.j < pl.items.length && change(() => pl.items.splice(m.j, 1));
    case 'openFeed': { const it = find(m.id); return openFeed(it?.kind === 'feed' ? it.url : m.id); }
    case 'closeFeed': episodes = null; return push();
    case 'subscribe': return episodes && !lib.podcasts.some((p) => p.feed === episodes!.feed) &&
      change(() => lib.podcasts.push({ feed: episodes!.feed, title: episodes!.title, ...(episodes!.thumb && { thumb: episodes!.thumb }) }));
    case 'unsubscribe': return change(() => (lib.podcasts = lib.podcasts.filter((p) => p.feed !== m.feed)));
    case 'spotify': return spotifyAction(m.action, m.v);
  }
}

async function mediaError(msg: string) {
  if (!now) return;
  const local = now.src?.startsWith('file:');
  const open = local ? t('Open in system player') : t('Open in browser');
  const mpv = t('Play in mpv');
  const text = local
    ? t('This file cannot be played inside VS Code (unsupported codec, e.g. HEVC/AC3/DTS).')
    : t('This stream cannot be played inside VS Code ({0}).', msg);
  const c = await vscode.window.showErrorMessage(text, mpv, open);
  if (c === open) vscode.env.openExternal(vscode.Uri.parse(now!.url));
  else if (c === mpv) openMpv();
}

/** Putar item sekarang di jendela mpv (pemutar luar, codec lengkap). YouTube butuh yt-dlp terpasang di samping mpv. */
function openMpv() {
  const it = now;
  if (!it) return;
  const bin = vscode.workspace.getConfiguration('youplayer').get<string>('external.mpvPath', '').trim() || 'mpv';
  let args: string[];
  try { args = mpvArgs(it, it.url.startsWith('file:') ? vscode.Uri.parse(it.url).fsPath : undefined); }
  catch { return; }
  const p = spawn(bin, args, { detached: true, stdio: 'ignore', windowsHide: false });
  p.on('error', async () => {
    const how = t('How to install mpv');
    if (await vscode.window.showErrorMessage(t('Could not start mpv. Install mpv (and yt-dlp for YouTube) and make sure it is on your PATH, or set youplayer.external.mpvPath.'), how) === how)
      vscode.env.openExternal(vscode.Uri.parse(MPV_HELP));
  });
  p.unref();
  stop(); // jangan ada dua pemutar sekaligus
}

// ---------- export / import ----------
async function exportLibrary() {
  const f = await vscode.window.showSaveDialog({ filters: { JSON: ['json'] }, defaultUri: vscode.Uri.file('youplayer-library.json') });
  if (f) await vscode.workspace.fs.writeFile(f, new TextEncoder().encode(JSON.stringify(lib, null, 2)));
}

async function importLibrary() {
  const [f] = (await vscode.window.showOpenDialog({ filters: { JSON: ['json'] }, canSelectMany: false })) || [];
  if (!f) return;
  try {
    // dibangun ulang lewat migrate(): isi file tidak dipercaya apa adanya
    const data = JSON.parse(new TextDecoder().decode(await vscode.workspace.fs.readFile(f)));
    change(() => L.mergeInto(lib, L.migrate(data)));
    vscode.window.showInformationMessage(t('Library imported.'));
  } catch (e) { vscode.window.showErrorMessage(t('Import failed: {0}', errMsg(e))); }
}
