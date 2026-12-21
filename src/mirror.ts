// Memutar video di browser Chromium sungguhan (Chrome/Edge/Brave yang sudah terpasang) di jendela tersembunyi,
// lalu menyalin gambarnya ke view lewat CDP screencast dan meneruskan klik/tombol balik. Suara keluar langsung dari browser.
// Dipakai saat build VS Code ini tak punya decoder Opus/AAC (YouTube, Vimeo, ...). Sambungan lewat --remote-debugging-pipe:
// tanpa port jaringan, dan browser otomatis tertutup bila VS Code mati (pipa terputus).
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MirrorEvent } from './types.ts';

export const VIEW = { w: 1280, h: 720 };
const REFERRER = 'https://basyirdev.github.io/youplayer/'; // YouTube menolak embed tanpa Referer (Error 153)

export function browserCandidates(platform: NodeJS.Platform, env: Record<string, string | undefined>): string[] {
  if (platform === 'win32') {
    const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean) as string[];
    const rel = ['Google\\Chrome\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe',
      'BraveSoftware\\Brave-Browser\\Application\\brave.exe', 'Chromium\\Application\\chrome.exe'];
    return rel.flatMap((r) => roots.map((b) => join(b, r)));
  }
  if (platform === 'darwin') return ['Google Chrome', 'Microsoft Edge', 'Brave Browser', 'Chromium']
    .map((n) => `/Applications/${n}.app/Contents/MacOS/${n}`);
  return ['google-chrome', 'google-chrome-stable', 'microsoft-edge', 'brave-browser', 'chromium', 'chromium-browser']
    .flatMap((n) => [`/usr/bin/${n}`, `/usr/local/bin/${n}`, `/snap/bin/${n}`]);
}

export const findBrowser = (override = '') =>
  override.trim() ? (existsSync(override.trim()) ? override.trim() : undefined)
    : browserCandidates(process.platform, process.env).find((p) => existsSync(p));

const clamp = (n: unknown, lo: number, hi: number) => Math.min(Math.max(Number(n) || 0, lo), hi);
const VK: Record<string, number> = { Enter: 13, Escape: 27, Space: 32, ' ': 32, PageUp: 33, PageDown: 34, End: 35, Home: 36,
  ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Tab: 9, Backspace: 8 };

/** Event dari view -> perintah CDP. Tidak dipercaya: angka dibatasi, teks dipotong. null = abaikan. */
export function toCdp(ev: MirrorEvent): { method: string; params: object } | null {
  if (ev.k === 'move' || ev.k === 'down' || ev.k === 'up') {
    const b = ev.b === 2 ? 'right' : ev.b === 1 ? 'middle' : 'left';
    return { method: 'Input.dispatchMouseEvent', params: {
      type: ev.k === 'move' ? 'mouseMoved' : ev.k === 'down' ? 'mousePressed' : 'mouseReleased',
      x: clamp(ev.x, 0, 1) * VIEW.w, y: clamp(ev.y, 0, 1) * VIEW.h,
      button: ev.k === 'move' ? 'none' : b, clickCount: ev.k === 'move' ? 0 : 1 } };
  }
  if (ev.k === 'wheel') return { method: 'Input.dispatchMouseEvent', params: {
    type: 'mouseWheel', x: clamp(ev.x, 0, 1) * VIEW.w, y: clamp(ev.y, 0, 1) * VIEW.h,
    deltaX: clamp(ev.dx, -1000, 1000), deltaY: clamp(ev.dy, -1000, 1000) } };
  if (ev.k === 'key') {
    const key = String(ev.key).slice(0, 20), code = String(ev.code).slice(0, 20);
    const vk = VK[key] ?? VK[code] ?? (key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0);
    const text = key.length === 1 ? key : undefined;
    return { method: 'Input.dispatchKeyEvent', params: {
      type: !ev.down ? 'keyUp' : text ? 'keyDown' : 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, ...(ev.down && text && { text }) } };
  }
  return null;
}

const VIDEO = "document.querySelector('video')";
export const STATE_JS = `(()=>{const v=${VIDEO};return v?JSON.stringify({t:v.currentTime,d:v.duration,p:v.paused,e:v.ended,a:!!document.querySelector('.ad-showing,.ad-interrupting')}):''})()`;
export const TOGGLE_JS = `(()=>{const v=${VIDEO};if(v)v.paused?v.play():v.pause()})()`;
export const seekJs = (d: number) => `(()=>{const v=${VIDEO};if(v)v.currentTime=Math.max(0,v.currentTime+${clamp(d, -3600, 3600)})})()`;

export interface MirrorState { t: number; d: number; playing: boolean; ended: boolean }
interface Hooks { frame(b64: string): void; state(s: MirrorState): void; exit(): void }

export class Mirror {
  private proc?: ChildProcess;
  private dir?: string;
  private session?: string;
  private id = 0;
  private buf = '';
  private wait = new Map<number, (m: any) => void>();
  private timer?: NodeJS.Timeout;
  private opening?: Promise<void>;

  private hooks: Hooks;
  private opts: { mute?: boolean };
  constructor(hooks: Hooks, opts: { mute?: boolean } = {}) { this.hooks = hooks; this.opts = opts; }

  get running() { return !!this.proc; }

  async open(browser: string, url: string) {
    this.opening ??= this.start(browser).finally(() => { this.opening = undefined; });
    await this.opening;
    await this.send('Page.navigate', { url, referrer: REFERRER }, true);
  }

  private async start(browser: string) {
    if (this.proc) return;
    this.dir = mkdtempSync(join(tmpdir(), 'youplayer-browser-'));
    const p = spawn(browser, [
      '--remote-debugging-pipe', '--user-data-dir=' + this.dir,
      '--no-first-run', '--no-default-browser-check', '--hide-crash-restore-bubble', '--disable-extensions',
      '--disable-features=Translate', '--autoplay-policy=no-user-gesture-required',
      // tetap merender walau jendela di luar layar, kalau tidak screencast beku
      '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
      '--window-position=-32000,-32000', `--window-size=${VIEW.w},${VIEW.h}`, ...(this.opts.mute ? ['--mute-audio'] : []), 'about:blank',
    ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
    this.proc = p;
    p.on('exit', () => this.cleanup());
    p.on('error', () => this.cleanup());
    (p.stdio[4] as NodeJS.ReadableStream).on('data', (d) => this.onData(String(d)));
    for (let i = 0; i < 40 && !this.session && this.proc === p; i++) {
      await new Promise((r) => setTimeout(r, 150));
      const t = (await this.send('Target.getTargets').catch(() => null))?.result?.targetInfos?.find((x: any) => x.type === 'page');
      if (t) this.session = (await this.send('Target.attachToTarget', { targetId: t.targetId, flatten: true })).result?.sessionId;
    }
    if (!this.session) { this.close(); throw new Error('Browser did not start'); }
    await this.send('Page.enable', {}, true);
    await this.send('Emulation.setDeviceMetricsOverride', { width: VIEW.w, height: VIEW.h, deviceScaleFactor: 1, mobile: false }, true);
    await this.startScreencast();
    this.timer = setInterval(() => this.poll(), 1000);
  }

  private startScreencast() {
    return this.send('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: VIEW.w, maxHeight: VIEW.h, everyNthFrame: 2 }, true);
  }
  /** Minta gambar baru (mis. view baru dipasang saat video sedang jeda): restart screencast memancarkan satu frame. */
  resync() { if (this.session) this.send('Page.stopScreencast', {}, true).then(() => this.startScreencast()).catch(() => {}); }

  private onData(chunk: string) {
    this.buf += chunk;
    for (let i; (i = this.buf.indexOf('\0')) >= 0;) {
      const raw = this.buf.slice(0, i); this.buf = this.buf.slice(i + 1);
      let m: any; try { m = JSON.parse(raw); } catch { continue; }
      if (m.id && this.wait.has(m.id)) { this.wait.get(m.id)!(m); this.wait.delete(m.id); }
      else if (m.method === 'Page.screencastFrame') {
        this.send('Page.screencastFrameAck', { sessionId: m.params.sessionId }, true).catch(() => {});
        this.hooks.frame(m.params.data);
      }
    }
  }

  private send(method: string, params: object = {}, session = false): Promise<any> {
    const out = this.proc?.stdio[3] as NodeJS.WritableStream | undefined;
    if (!out || (session && !this.session)) return Promise.reject(new Error('closed'));
    return new Promise((resolve) => {
      const id = ++this.id;
      this.wait.set(id, resolve);
      out.write(JSON.stringify({ id, method, params, ...(session && { sessionId: this.session }) }) + '\0');
      setTimeout(() => { if (this.wait.delete(id)) resolve({}); }, 8000); // tak ada balasan: jangan menggantung
    });
  }

  private async poll() {
    const r = await this.send('Runtime.evaluate', { expression: STATE_JS, returnByValue: true }, true).catch(() => null);
    const v = r?.result?.result?.value;
    if (!v) return;
    try {
      const s = JSON.parse(v);
      if (s.a) return; // iklan: durasi/`ended` miliknya, bukan video yang dipilih (jangan memicu lagu berikutnya)
      this.hooks.state({ t: Number(s.t) || 0, d: Number.isFinite(s.d) ? s.d : 0, playing: !s.p && !s.e, ended: !!s.e });
    } catch { /* abaikan */ }
  }

  input(ev: MirrorEvent) {
    if (ev.k === 'toggle') this.eval(TOGGLE_JS);
    else if (ev.k === 'seek') this.eval(seekJs(ev.d));
    else if (ev.k === 'sync') this.resync();
    else { const c = toCdp(ev); if (c) this.send(c.method, c.params, true).catch(() => {}); }
  }
  private eval(expression: string) { this.send('Runtime.evaluate', { expression, userGesture: true }, true).catch(() => {}); }

  close() {
    const p = this.proc;
    if (!p) return;
    clearInterval(this.timer);
    // pipa putus -> browser keluar sendiri; yang membandel dimatikan
    for (const i of [3, 4]) (p.stdio[i] as any)?.destroy?.();
    setTimeout(() => { if (p.exitCode === null) { if (process.platform === 'win32' && p.pid) spawn('taskkill', ['/pid', String(p.pid), '/T', '/F'], { stdio: 'ignore' }); else p.kill(); } }, 2000).unref();
    this.cleanup();
  }

  private cleanup() {
    if (!this.proc && !this.dir) return;
    const had = !!this.proc, dir = this.dir;
    this.proc = undefined; this.session = undefined; this.dir = undefined; this.buf = '';
    clearInterval(this.timer);
    for (const r of this.wait.values()) r({});
    this.wait.clear();
    if (dir) setTimeout(() => { try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 }); } catch { /* terpakai: sisa di tmp */ } }, 3000).unref();
    if (had) this.hooks.exit();
  }
}
