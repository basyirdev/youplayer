// Player di webview: <video> native (file lokal, URL langsung, HLS, radio, podcast) atau iframe embed.
// YouTube lewat halaman pembungkus di GitHub Pages yang me-relay event IFrame API (docs/player.html).
import { useEffect, useMemo, useRef } from 'preact/hooks';
import Hls from 'hls.js/light';
import { PLAYER_ORIGIN } from '../media.ts';
import type { NowPlaying } from '../types.ts';
import { send, t } from './vscode.ts';

/** Diisi player yang sedang aktif; dipakai tombol transport & perintah dari host. */
export const control: { toggle?: () => void; seek?: (d: number) => void } = {};

// Situs video ini mengirim audio Opus atau AAC. Sebagian build VS Code tidak punya decoder keduanya:
// player embed lalu hanya hitam tanpa pesan. Deteksi lebih dulu dan beri jalan keluar.
const AV_EMBEDS = ['youtube', 'vimeo', 'dailymotion', 'archive'];
export const hasVideoAudio = () => typeof MediaSource !== 'undefined' &&
  ['audio/webm; codecs="opus"', 'audio/mp4; codecs="mp4a.40.2"'].some((c) => MediaSource.isTypeSupported(c));

/** Frame dari browser tersembunyi (host mengirim JPEG base64). */
export const frameBus: { on?: (b64: string) => void } = {};

export function Player({ now, seq }: { now: NowPlaying; seq: number }) {
  if (now.mirror) return <MirrorView key={seq} />;
  if (!now.native && AV_EMBEDS.includes(now.kind) && !hasVideoAudio()) return <NoCodec key={seq} />;
  return now.native ? <Native key={seq} now={now} /> : <Embed key={seq} now={now} />;
}

function MirrorView() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = ref.current!, g = c.getContext('2d')!;
    let busy = false;
    frameBus.on = (data) => {
      if (busy) return; // frame yang lebih baru menggantikan; jangan menumpuk
      busy = true;
      const im = new Image();
      im.onload = () => { if (c.width !== im.width) { c.width = im.width; c.height = im.height; } g.drawImage(im, 0, 0); busy = false; };
      im.onerror = () => { busy = false; };
      im.src = 'data:image/jpeg;base64,' + data;
    };
    control.toggle = () => send({ type: 'mirror', ev: { k: 'toggle' } });
    control.seek = (d) => send({ type: 'mirror', ev: { k: 'seek', d } });
    send({ type: 'mirror', ev: { k: 'sync' } }); // gambar pertama untuk view yang baru dipasang
    const wheel = (e: WheelEvent) => { e.preventDefault(); const p = pt(e); send({ type: 'mirror', ev: { k: 'wheel', ...p, dx: e.deltaX, dy: e.deltaY } }); };
    c.addEventListener('wheel', wheel, { passive: false });
    return () => { frameBus.on = undefined; control.toggle = control.seek = undefined; c.removeEventListener('wheel', wheel); };
  }, []);

  const pt = (e: { clientX: number; clientY: number }) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  let lastMove = 0;
  const key = (down: boolean) => (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; // biarkan shortcut VS Code
    e.preventDefault();
    send({ type: 'mirror', ev: { k: 'key', down, key: e.key, code: e.code } });
  };

  return (
    <div class="player mirror">
      <canvas ref={ref} width={1280} height={720} tabIndex={0} aria-label={t('Video')}
        onPointerMove={(e) => { if (Date.now() - lastMove > 33) { lastMove = Date.now(); send({ type: 'mirror', ev: { k: 'move', ...pt(e) } }); } }}
        onPointerDown={(e) => { e.currentTarget.focus(); send({ type: 'mirror', ev: { k: 'down', b: e.button, ...pt(e) } }); }}
        onPointerUp={(e) => send({ type: 'mirror', ev: { k: 'up', b: e.button, ...pt(e) } })}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={key(true)} onKeyUp={key(false)} />
      <small class="hint">{t('Playing through a hidden browser window; the sound comes from the browser.')}</small>
    </div>
  );
}

function NoCodec() {
  useEffect(() => { send({ type: 'status', t: 0, d: 0, playing: false }); }, []);
  return (
    <div class="player nocodec" role="alert">
      <p>{t('This VS Code build has no Opus/AAC audio decoder, which this video needs, so it cannot play here.')}</p>
      <div class="btns">
        <button type="button" onClick={() => send({ type: 'openMpv' })}>{t('Play in mpv')}</button>
        <button type="button" class="alt" onClick={() => send({ type: 'openExternal' })}>{t('Open in browser')}</button>
      </div>
      <p><small>{t('Tip: install Chrome, Edge or Brave and YouPlayer will play it through a hidden window.')}</small></p>
      <p><small>{t('Local files, radio, podcasts and Spotify still work.')}</small></p>
    </div>
  );
}

function statusSender() {
  let last = 0;
  return (t: number, d: number, playing: boolean, force = false) => {
    if (!force && Date.now() - last < 1000) return;
    last = Date.now();
    send({ type: 'status', t, d: Number.isFinite(d) ? d : 0, playing });
  };
}

function Native({ now }: { now: NowPlaying }) {
  const ref = useRef<HTMLVideoElement>(null);
  const isVideo = now.kind === 'video';

  useEffect(() => {
    const v = ref.current!;
    const status = statusSender();
    const report = (force = false) => status(v.currentTime, v.duration, !v.paused, force);
    let hls: Hls | undefined;
    if (now.hls && !v.canPlayType('application/vnd.apple.mpegurl') && Hls.isSupported()) {
      hls = new Hls({ enableWorker: false });
      hls.on(Hls.Events.ERROR, (_e, d) => d.fatal && send({ type: 'mediaError', msg: d.details }));
      hls.loadSource(now.play);
      hls.attachMedia(v);
    } else v.src = now.play;
    v.onloadedmetadata = () => { if (now.start > 0 && now.start < v.duration) v.currentTime = now.start; };
    v.ontimeupdate = () => report();
    v.onplay = v.onpause = () => report(true);
    v.onended = () => { report(true); send({ type: 'ended' }); };
    v.onerror = () => send({ type: 'mediaError', msg: v.error?.message || 'code ' + v.error?.code });
    v.play().catch(() => report(true));
    control.toggle = () => (v.paused ? v.play().catch(() => {}) : v.pause());
    control.seek = (d) => { v.currentTime = Math.max(0, v.currentTime + d); };

    // tombol media keyboard / OS
    const ms = navigator.mediaSession;
    if (ms) {
      ms.metadata = new MediaMetadata({ title: now.title, artist: now.by || '', artwork: now.thumb ? [{ src: now.thumb }] : [] });
      ms.setActionHandler('play', () => v.play());
      ms.setActionHandler('pause', () => v.pause());
      ms.setActionHandler('nexttrack', () => send({ type: 'next' }));
      ms.setActionHandler('previoustrack', () => send({ type: 'prev' }));
    }
    return () => {
      hls?.destroy();
      v.onpause = v.onerror = null;
      v.removeAttribute('src'); v.load();
      control.toggle = control.seek = undefined;
    };
  }, []);

  const track = useMemo(() => (now.vtt ? URL.createObjectURL(new Blob([now.vtt], { type: 'text/vtt' })) : ''), [now.vtt]);
  useEffect(() => () => { if (track) URL.revokeObjectURL(track); }, [track]);

  return (
    <div class="player">
      {!isVideo && now.thumb && <img class="art" src={now.thumb} alt="" />}
      <video ref={ref} class={isVideo ? 'video' : 'audio'} controls playsInline poster={isVideo ? now.thumb : undefined}>
        {track && <track key={track} kind="subtitles" src={track} default label="Subtitles" />}
      </video>
    </div>
  );
}

function Embed({ now }: { now: NowPlaying }) {
  const ref = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (now.kind !== 'youtube') { send({ type: 'status', t: 0, d: 0, playing: true }); return; }
    const status = statusSender();
    let t = 0, playing = true;
    const post = (m: object) => ref.current?.contentWindow?.postMessage(m, PLAYER_ORIGIN);
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== PLAYER_ORIGIN || e.source !== ref.current?.contentWindow || !e.data?.yp) return;
      const d = e.data;
      if (d.ended) { send({ type: 'status', t: d.d || t, d: d.d || 0, playing: false }); send({ type: 'ended' }); return; }
      if (d.error) { send({ type: 'mediaError', msg: 'YouTube error ' + d.error }); return; }
      if (typeof d.t === 'number') {
        const changed = d.playing !== playing;
        t = d.t; playing = !!d.playing;
        status(t, d.d, playing, changed);
      }
    };
    addEventListener('message', onMsg);
    control.toggle = () => post({ cmd: playing ? 'pause' : 'play' });
    control.seek = (d) => post({ cmd: 'seek', v: Math.max(0, t + d) });
    return () => { removeEventListener('message', onMsg); control.toggle = control.seek = undefined; };
  }, []);

  return (
    <div class="player">
      <iframe ref={ref} class={'embed ' + now.kind} src={now.play} title={now.title}
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write" allowFullScreen
        // halaman web sembarang: tanpa navigasi top-frame / popup
        sandbox={now.kind === 'web' ? 'allow-scripts allow-same-origin allow-presentation allow-forms' : undefined}
        referrerpolicy="strict-origin-when-cross-origin" />
    </div>
  );
}
