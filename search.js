// Pencarian YouTube lewat YouTube Data API v3 (search.list). API key milik pengguna sendiri:
// tidak ada key bersama yang ditanam di kode (akan bocor dan kuotanya habis). Murni, dites di test.js.
const API = 'https://www.googleapis.com/youtube/v3/search';

const MSG = {
  quotaExceeded: 'Kuota harian YouTube API habis. Coba lagi besok.',
  dailyLimitExceeded: 'Kuota harian YouTube API habis. Coba lagi besok.',
  rateLimitExceeded: 'Terlalu banyak permintaan. Coba lagi sebentar.',
  keyInvalid: 'API key tidak valid. Jalankan "YouPlayer: Set YouTube API Key".',
  accessNotConfigured: 'YouTube Data API v3 belum diaktifkan di project key ini.',
  ipRefererBlocked: 'API key dibatasi (IP/referrer) sehingga ditolak. Pakai pembatasan "API restrictions" saja.',
};

class SearchError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

// snippet.title dari API berisi entity HTML (&amp; &#39; ...). Satu pass supaya "&amp;lt;" tidak ter-decode dua kali.
const ENT = { '#39': "'", quot: '"', amp: '&', lt: '<', gt: '>' };
const decode = (s) => String(s || '').replace(/&(#39|quot|amp|lt|gt);/g, (_, e) => ENT[e]);

async function searchYouTube(q, key, { max = 10, safe = 'moderate' } = {}) {
  const u = new URL(API);
  u.search = new URLSearchParams({
    part: 'snippet', type: 'video', q, key, safeSearch: safe,
    maxResults: String(Math.min(Math.max(Number(max) || 10, 1), 25)),
  });
  const r = await fetch(u, { signal: AbortSignal.timeout(8000) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const code = d.error?.errors?.[0]?.reason || 'http' + r.status;
    throw new SearchError(code, MSG[code] || 'Pencarian gagal: ' + (d.error?.message || 'HTTP ' + r.status));
  }
  return (d.items || [])
    .filter((i) => /^[\w-]+$/.test(i.id?.videoId || ''))
    .map((i) => ({ videoId: i.id.videoId, title: decode(i.snippet?.title), by: decode(i.snippet?.channelTitle) }));
}

module.exports = { searchYouTube, SearchError, decode };
