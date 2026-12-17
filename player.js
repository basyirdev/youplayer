// YouTube menolak embed tanpa header Referer (Error 153), dan webview (vscode-webview://) tidak mengirimnya.
// Jadi embed YouTube dibungkus halaman dari http://127.0.0.1.
const http = require('http');

const PREFIX = 'https://www.youtube.com/embed/';

function handle(req, res) {
  let src = '';
  // href hasil URL sudah meng-encode " < > sehingga aman di dalam atribut
  try { src = new URL(new URL(req.url, 'http://x').searchParams.get('u')).href; } catch { /* 404 di bawah */ }
  if (!src.startsWith(PREFIX)) return res.writeHead(404).end();
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': "default-src 'none'; frame-src https://www.youtube.com; style-src 'unsafe-inline'",
  }).end('<!DOCTYPE html><style>html,body,iframe{margin:0;width:100%;height:100%;border:0;display:block;overflow:hidden}</style>'
    + `<iframe src="${src.replaceAll('&', '&amp;')}" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`);
}

// port acak, hanya loopback
const start = () => new Promise((resolve, reject) => {
  const server = http.createServer(handle);
  server.once('error', reject).listen(0, '127.0.0.1', () => resolve(server));
});

module.exports = { start };
