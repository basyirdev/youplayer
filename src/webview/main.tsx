import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { MediaItem, Source, ToView, ViewState } from '../types.ts';
import { Player, control, frameBus, hasVideoAudio } from './player.tsx';
import { fmt, send, setTab, st, t, ui } from './vscode.ts';
import './style.css';

/** Pesan dari iframe embed (atau frame di dalamnya) — bukan dari host VS Code. */
const fromEmbed = (src: MessageEventSource | null) => {
  try { for (let w = src as Window | null; w && w !== w.parent; w = w.parent) if (w.parent === window) return true; }
  catch { return true; }
  return false;
};

addEventListener('message', (e: MessageEvent<ToView>) => {
  if (fromEmbed(e.source)) return; // situs yang di-embed tidak boleh memalsukan state/perintah
  const m = e.data;
  if (m?.type === 'frame') frameBus.on?.(m.data);
  else if (m?.type === 'state') st.value = m.state;
  else if (m?.type === 'cmd') m.cmd === 'toggle' ? control.toggle?.() : control.seek?.(m.v || 0);
});
send({ type: 'caps', av: hasVideoAudio() });
send({ type: 'ready' });

const SOURCES: [Source, string][] = [['youtube', 'YouTube'], ['spotify', 'Spotify'], ['archive', 'Movies'], ['radio', 'Radio'], ['podcast', 'Podcasts']];
const PLACEHOLDER: Record<Source, string> = {
  youtube: 'Search YouTube or paste a link',
  spotify: 'Search Spotify or paste a link',
  archive: 'Search free movies (Internet Archive)',
  radio: 'Search radio stations',
  podcast: 'Search podcasts',
};

function Btn(p: { label: string; title: string; on?: () => void; cls?: string; disabled?: boolean }) {
  return <button type="button" class={'ic ' + (p.cls || '')} title={t(p.title)} aria-label={t(p.title)} onClick={p.on} disabled={p.disabled}>{p.label}</button>;
}

function Search({ s }: { s: ViewState }) {
  const [q, setQ] = useState('');
  const submit = (e: Event) => {
    e.preventDefault();
    const v = q.trim();
    if (!v) return;
    if (/^https?:\/\//i.test(v)) send({ type: 'playUrl', url: v });
    else send({ type: 'search', source: s.source, q: v });
  };
  return (
    <header>
      <div class="chips" role="tablist" aria-label={t('Source')}>
        {SOURCES.map(([k, label]) => (
          <button type="button" role="tab" aria-selected={s.source === k} class={s.source === k ? 'chip on' : 'chip'}
            onClick={() => send({ type: 'source', source: k })}>{t(label)}</button>
        ))}
      </div>
      <form onSubmit={submit}>
        <input value={q} onInput={(e) => setQ(e.currentTarget.value)} placeholder={t(PLACEHOLDER[s.source])} aria-label={t(PLACEHOLDER[s.source])} autoFocus />
        <button type="submit">{t('Search')}</button>
        <Btn label="📄" title="Open media file…" on={() => send({ type: 'openFile' })} />
        <Btn label="📁" title="Play a folder…" on={() => send({ type: 'openFolder' })} />
      </form>
    </header>
  );
}

function Now({ s }: { s: ViewState }) {
  const n = s.now;
  const fav = !!n && s.lib.favorites.some((x) => x.id === n.id);
  const canToggle = !!n && (n.native || n.mirror || n.kind === 'youtube');
  const rep = s.lib.repeat;
  return (
    <div class="now">
      {n ? (
        <div class="title">
          <b title={n.title}>{n.title}</b>
          {n.by && <small>{n.by}</small>}
          {!s.player && <small class="muted">{t('Playing in the editor panel')}</small>}
        </div>
      ) : <div class="title muted">{t('Search above, paste a link, or open a media file.')}</div>}
      <div class="transport">
        <Btn label="⏮" title="Previous" on={() => send({ type: 'prev' })} disabled={!s.lib.queue.length} />
        <Btn label={s.playing ? '⏸' : '▶'} title="Play/Pause" on={() => control.toggle?.()} disabled={!canToggle || !s.player} cls="big" />
        <Btn label="⏭" title="Next" on={() => send({ type: 'next' })} disabled={!s.lib.queue.length} />
        <Btn label="⇄" title={s.lib.shuffle ? 'Shuffle: on' : 'Shuffle: off'} on={() => send({ type: 'shuffle' })} cls={s.lib.shuffle ? 'on' : ''} />
        <Btn label={rep === 'one' ? '↻¹' : '↻'} title={rep === 'off' ? 'Repeat: off' : rep === 'all' ? 'Repeat: all' : 'Repeat: one'} on={() => send({ type: 'repeat' })} cls={rep !== 'off' ? 'on' : ''} />
        <span class="sp" />
        {n && <>
          {(n.native || n.mirror) && <Btn label="−10" title="Back 10 seconds" on={() => control.seek?.(-10)} disabled={!s.player} />}
          {(n.native || n.mirror) && <Btn label="+30" title="Forward 30 seconds" on={() => control.seek?.(30)} disabled={!s.player} />}
          {n.kind === 'video' && <Btn label="CC" title="Load subtitles…" on={() => send({ type: 'loadSubs' })} cls={n.vtt ? 'on' : ''} />}
          <Btn label={fav ? '★' : '☆'} title="Favorite" on={() => send({ type: 'fav', id: n.id })} cls={fav ? 'on' : ''} />
          <Btn label="⊕" title="Add to playlist…" on={() => send({ type: 'addToPlaylist', id: n.id })} />
          {s.player && !s.inEditor && <Btn label="⧉" title="Open in editor (bigger)" on={() => send({ type: 'openEditor' })} />}
          <Btn label="▷" title="Play in mpv" on={() => send({ type: 'openMpv' })} />
          <Btn label="↗" title={n.url.startsWith('file:') ? 'Open in system player' : 'Open in browser'} on={() => send({ type: 'openExternal' })} />
          <Btn label="⏹" title="Stop" on={() => send({ type: 'stop' })} />
        </>}
      </div>
    </div>
  );
}

type Act = { label: string; title: string; on: () => void; cls?: string };

function Row({ it, cur, acts, extra, onPlay, dim }: { it: MediaItem; cur?: boolean; acts: Act[]; extra?: string; onPlay?: () => void; dim?: boolean }) {
  const play = onPlay || (() => send({ type: 'play', id: it.id }));
  return (
    <div class={'row' + (cur ? ' cur' : '') + (dim ? ' dim' : '')}>
      {it.thumb ? <img src={it.thumb} alt="" loading="lazy" /> : <span class="noimg">{ICON[it.kind] || '♪'}</span>}
      <button type="button" class="t" title={it.title} onClick={play}>
        <span>{it.title}</span>
        {(it.by || extra || it.date) && <small>{[it.by, it.date, extra].filter(Boolean).join(' · ')}</small>}
      </button>
      {acts.map((a) => <Btn label={a.label} title={a.title} on={a.on} cls={a.cls} />)}
    </div>
  );
}

const ICON: Partial<Record<MediaItem['kind'], string>> = { video: '🎬', audio: '♪', radio: '📻', podcast: '🎙', feed: '🎙', web: '🌐' };

function stdActs(s: ViewState, it: MediaItem): Act[] {
  if (it.kind === 'feed') return [];
  const fav = s.lib.favorites.some((x) => x.id === it.id);
  return [
    { label: fav ? '★' : '☆', title: 'Favorite', on: () => send({ type: 'fav', id: it.id }), cls: fav ? 'on' : '' },
    { label: '＋', title: 'Add to queue', on: () => send({ type: 'queueAdd', id: it.id }) },
    { label: '⊕', title: 'Add to playlist…', on: () => send({ type: 'addToPlaylist', id: it.id }) },
  ];
}

const Empty = ({ text }: { text: string }) => <div class="empty">{t(text)}</div>;

function Playlists({ s }: { s: ViewState }) {
  const [open, setOpen] = useState<number | null>(null);
  const pl = open !== null ? s.lib.playlists[open] : undefined;
  if (pl) return (
    <>
      <div class="bar">
        <Btn label="←" title="Back" on={() => setOpen(null)} />
        <b class="grow">{pl.name}</b>
        <button type="button" onClick={() => send({ type: 'plPlay', i: open! })} disabled={!pl.items.length}>{t('Play all')}</button>
        <Btn label="✎" title="Rename" on={() => send({ type: 'plRename', i: open! })} />
        <Btn label="🗑" title="Delete playlist" on={() => { send({ type: 'plDelete', i: open! }); setOpen(null); }} />
      </div>
      {pl.items.length ? pl.items.map((it, j) => (
        <Row it={it} cur={s.now?.id === it.id} acts={[{ label: '✕', title: 'Remove from playlist', on: () => send({ type: 'plRemove', i: open!, j }) }]} />
      )) : <Empty text="Empty. Use ⊕ on any item to add it here." />}
    </>
  );
  return (
    <>
      <div class="bar"><span class="grow" /><button type="button" onClick={() => send({ type: 'plCreate' })}>{t('New playlist')}</button></div>
      {s.lib.playlists.length ? s.lib.playlists.map((p, i) => (
        <div class="row">
          <span class="noimg">≡</span>
          <button type="button" class="t" onClick={() => setOpen(i)}><span>{p.name}</span><small>{t('{0} items', p.items.length)}</small></button>
          <Btn label="▶" title="Play all" on={() => send({ type: 'plPlay', i })} />
        </div>
      )) : <Empty text="No playlists yet." />}
    </>
  );
}

function Podcasts({ s }: { s: ViewState }) {
  const ep = s.episodes;
  if (ep) {
    const subbed = s.lib.podcasts.some((p) => p.feed === ep.feed);
    const done = new Set(s.lib.done);
    return (
      <>
        <div class="bar">
          <Btn label="←" title="Back" on={() => send({ type: 'closeFeed' })} />
          {ep.thumb && <img class="feedimg" src={ep.thumb} alt="" />}
          <b class="grow">{ep.title}</b>
          <button type="button" onClick={() => send(subbed ? { type: 'unsubscribe', feed: ep.feed } : { type: 'subscribe' })}>
            {t(subbed ? 'Unsubscribe' : 'Subscribe')}
          </button>
        </div>
        {ep.items.length ? ep.items.map((it) => {
          const r = s.lib.resume.find((x) => x.item.id === it.id);
          return <Row it={{ ...it, by: undefined }} cur={s.now?.id === it.id} dim={done.has(it.id)} acts={stdActs(s, it)}
            extra={done.has(it.id) ? '✓' : r ? t('{0} left', fmt(r.d - r.t)) : undefined} />;
        }) : <Empty text="No playable episodes in this feed." />}
      </>
    );
  }
  return s.lib.podcasts.length ? (
    <>{s.lib.podcasts.map((p) => (
      <Row it={{ id: p.feed, kind: 'feed', url: p.feed, title: p.title, thumb: p.thumb, by: p.by }} acts={[
        { label: '✕', title: 'Unsubscribe', on: () => send({ type: 'unsubscribe', feed: p.feed }) },
      ]} onPlay={() => send({ type: 'openFeed', id: p.feed })} />
    ))}</>
  ) : <Empty text="No subscriptions. Pick “Podcasts” above and search to find shows." />;
}

function Spotify({ s }: { s: ViewState }) {
  const sp = s.spotify;
  const act = (action: 'toggle' | 'next' | 'prev' | 'device' | 'connect' | 'disconnect' | 'setup', v?: string) => send({ type: 'spotify', action, v });
  if (!sp.configured) return (
    <div class="card">
      <p>{t('Control the Spotify app on any of your devices (Premium) and search the full catalog.')}</p>
      <p class="muted">{t('Spotify links you paste always play in the embedded player — no setup needed.')}</p>
      <button type="button" onClick={() => act('setup')}>{t('Set up Spotify')}</button>
    </div>
  );
  if (!sp.connected) return (
    <div class="card"><button type="button" onClick={() => act('connect')}>{t('Connect Spotify')}</button></div>
  );
  return (
    <div class="card">
      {sp.track ? (
        <div class="sptrack">
          {sp.track.thumb && <img src={sp.track.thumb} alt="" />}
          <div><b>{sp.track.title}</b><small>{sp.track.by}</small>{sp.device && <small class="muted">🔊 {sp.device}</small>}</div>
        </div>
      ) : <p class="muted">{t('Nothing is playing on Spotify. Open Spotify on a device, or search with the Spotify source above.')}</p>}
      <div class="transport">
        <Btn label="⏮" title="Previous" on={() => act('prev')} />
        <Btn label={sp.playing ? '⏸' : '▶'} title="Play/Pause" on={() => act('toggle')} cls="big" />
        <Btn label="⏭" title="Next" on={() => act('next')} />
        <span class="sp" />
        <select aria-label={t('Device')} onChange={(e) => e.currentTarget.value && act('device', e.currentTarget.value)}>
          <option value="">{t('Device…')}</option>
          {sp.devices.map((d) => <option value={d.id} selected={d.active}>{d.name}</option>)}
        </select>
      </div>
      <button type="button" class="link" onClick={() => act('disconnect')}>{t('Disconnect Spotify')}</button>
    </div>
  );
}

function Tabs({ s }: { s: ViewState }) {
  const [lastSearch, setLastSearch] = useState(0);
  const [lastFeed, setLastFeed] = useState('');
  // tab "Hasil" otomatis dibuka saat pencarian baru, tab Podcast saat feed dibuka
  useEffect(() => { if (s.searchId !== lastSearch) { setLastSearch(s.searchId); if (s.searchId && (s.results.length || s.searchMsg) && !s.episodes) setTab('results'); } }, [s.searchId]);
  useEffect(() => { const f = s.episodes?.feed || ''; if (f !== lastFeed) { setLastFeed(f); if (f) setTab('podcasts'); } }, [s.episodes?.feed]);

  const L = s.lib;
  const tabs: [string, string, number | string][] = [];
  if (s.results.length || (s.searchMsg && !s.episodes)) tabs.push(['results', 'Results', s.results.length]);
  tabs.push(['queue', 'Queue', L.queue.length], ['favorites', '★', L.favorites.length], ['playlists', 'Playlists', L.playlists.length],
    ['history', 'History', L.history.length]);
  if (L.resume.length) tabs.push(['resume', 'Continue', L.resume.length]);
  tabs.push(['podcasts', 'Podcasts', L.podcasts.length], ['spotify', 'Spotify', s.spotify.connected ? '●' : '']);
  const tab = tabs.some(([k]) => k === ui.value.tab) ? ui.value.tab : 'favorites';
  const cur = (it: MediaItem) => s.now?.id === it.id;

  let body;
  if (tab === 'results') body = s.results.length
    ? s.results.map((it) => <Row it={it} cur={cur(it)} acts={stdActs(s, it)} />)
    : null;
  else if (tab === 'queue') body = L.queue.length ? <>
    <div class="bar"><span class="grow muted">{t('{0} items', L.queue.length)}</span><button type="button" class="link" onClick={() => send({ type: 'queueClear' })}>{t('Clear queue')}</button></div>
    {L.queue.map((it, i) => <Row it={it} cur={i === L.index} onPlay={() => send({ type: 'queuePlay', i })} acts={[
      { label: '↑', title: 'Move up', on: () => send({ type: 'queueMove', i, d: -1 }) },
      { label: '↓', title: 'Move down', on: () => send({ type: 'queueMove', i, d: 1 }) },
      { label: '✕', title: 'Remove from queue', on: () => send({ type: 'queueRemove', i }) },
    ]} />)}
  </> : <Empty text="Queue is empty. Use ＋ on any item, or play a folder or playlist." />;
  else if (tab === 'favorites') body = L.favorites.length ? L.favorites.map((it) => <Row it={it} cur={cur(it)} acts={stdActs(s, it)} />) : <Empty text="No favorites yet. Use ☆ to add one." />;
  else if (tab === 'playlists') body = <Playlists s={s} />;
  else if (tab === 'history') body = L.history.length ? <>
    {L.history.map((it) => <Row it={it} cur={cur(it)} acts={stdActs(s, it)} />)}
    <button type="button" class="link" onClick={() => send({ type: 'clearHistory' })}>{t('Clear history')}</button>
  </> : <Empty text="Nothing played yet." />;
  else if (tab === 'resume') body = L.resume.map((r) => (
    <Row it={r.item} cur={cur(r.item)} extra={`${fmt(r.t)} / ${fmt(r.d)}`} acts={[{ label: '✕', title: 'Forget position', on: () => send({ type: 'resumeRemove', id: r.item.id }) }]} />
  ));
  else if (tab === 'podcasts') body = <Podcasts s={s} />;
  else body = <Spotify s={s} />;

  return (
    <>
      <nav role="tablist">
        {tabs.map(([k, label, n]) => (
          <button type="button" role="tab" aria-selected={k === tab} class={k === tab ? 'on' : ''} onClick={() => setTab(k)}>
            {t(label)}{n !== '' && n !== 0 ? <span class="n">{n}</span> : null}
          </button>
        ))}
      </nav>
      <div id="list">{body}</div>
    </>
  );
}

function Footer({ s }: { s: ViewState }) {
  return (
    <footer>
      <select aria-label={t('Sleep timer')} onChange={(e) => { const v = e.currentTarget.value; if (v !== '') send({ type: 'sleep', min: +v }); e.currentTarget.value = ''; }}>
        <option value="">{s.sleepAt ? '⏾ ' + new Date(s.sleepAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '⏾ ' + t('Sleep timer')}</option>
        <option value="0">{t('Off')}</option>
        {[15, 30, 45, 60, 90, 120].map((m) => <option value={m}>{t('{0} minutes', m)}</option>)}
      </select>
      <span class="grow" />
      {s.source === 'youtube' && <button type="button" class="link" onClick={() => send({ type: 'setApiKey' })}>{t('YouTube API key')}</button>}
    </footer>
  );
}

function App() {
  const s = st.value;
  if (!s) return null;
  return (
    <>
      <Search s={s} />
      {s.searchMsg && <div class="status" role="status">{s.searchMsg}</div>}
      {s.player && s.now && <Player now={s.now} seq={s.seq} />}
      <Now s={s} />
      <Tabs s={s} />
      <Footer s={s} />
    </>
  );
}

render(<App />, document.getElementById('app')!);
