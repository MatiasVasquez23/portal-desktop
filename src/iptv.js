// IPTV dentro de Portal: ejecuta IPTVnator (reproductor IPTV de código abierto, licencia MIT, carpeta iptv/).
// Su servidor (listas M3U, Xtream y Stalker) corre dentro de la app y solo escucha en este equipo.
const { app, session } = require('electron');
const http = require('http');
const net = require('net');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const PORT = 43331;                       // fijo: los datos de la página pertenecen a su dirección
const ORIGIN = 'http://127.0.0.1:' + PORT;
const PARTITION = 'persist:iptv';
const root = () => app.isPackaged ? path.join(process.resourcesPath, 'iptv') : path.join(__dirname, '..', 'iptv');

const MIME = { html: 'text/html; charset=utf-8', js: 'application/javascript; charset=utf-8', mjs: 'application/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8', webmanifest: 'application/manifest+json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', txt: 'text/plain; charset=utf-8', map: 'application/json', wasm: 'application/wasm' };
const DISABLED = new Set(['/ngsw-worker.js', '/ngsw.json', '/safety-worker.js', '/worker-basic.min.js']);

let server = null, child = null, childPort = 0, starting = null, corsDone = false;

const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.once('error', rej); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const wait = ms => new Promise(r => setTimeout(r, ms));

async function startBackend() {
  childPort = await freePort();
  const dir = path.join(root(), 'backend');
  child = spawn(process.execPath, ['--max-old-space-size=4096', path.join(dir, 'main.cjs')], {
    stdio: 'ignore', windowsHide: true,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', PORT: String(childPort), HOST: '127.0.0.1', CLIENT_URL: ORIGIN, IPTVNATOR_PROXY_ALLOW_PRIVATE_NETWORKS: '1', IPTVNATOR_MAX_PROVIDER_RESPONSE_MB: '1024', NODE_PATH: path.join(dir, 'stubs') }
  });
  child.on('exit', () => { child = null; });
  for (let i = 0; i < 80; i++) {            // hasta ~8 s
    if (!child) throw new Error('el servidor de IPTV se cerró al iniciar');
    const ok = await new Promise(res => { const r = http.get({ host: '127.0.0.1', port: childPort, path: '/health', timeout: 800 }, x => { x.resume(); res(x.statusCode === 200); }); r.on('error', () => res(false)); r.on('timeout', () => { r.destroy(); res(false); }); });
    if (ok) return;
    await wait(100);
  }
  throw new Error('el servidor de IPTV no respondió');
}

function serveStatic(req, res) {
  let p;
  try { p = decodeURIComponent(new URL(req.url, ORIGIN).pathname); } catch { res.writeHead(400); return res.end(); }
  if (p.includes('..')) { res.writeHead(403); return res.end(); }
  if (p === '/assets/app-config.js') {
    res.writeHead(200, { 'Content-Type': MIME.js, 'Cache-Control': 'no-store' });
    return res.end('window.__IPTVNATOR_CONFIG__ = {"BACKEND_URL":"/api"};\n');
  }
  if (DISABLED.has(p)) { res.writeHead(404); return res.end(); }   // el paquete va dentro de la app: un caché solo atrasaría las actualizaciones
  const www = path.join(root(), 'www');
  let file = path.join(www, p === '/' ? 'index.html' : p);
  if (!file.startsWith(www) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(www, 'index.html');
  const ext = path.extname(file).slice(1).toLowerCase();
  const hashed = /^\/(chunk-|main-|polyfills-|styles-|scripts-)[A-Za-z0-9_-]{6,}\.(js|css)$/.test(p) || p.startsWith('/media/');
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-store' });
  fs.createReadStream(file).pipe(res);
}

function proxyApi(req, res) {
  const u = new URL(req.url, ORIGIN);
  const headers = { ...req.headers, host: '127.0.0.1:' + childPort };
  const up = http.request({ host: '127.0.0.1', port: childPort, method: req.method, path: u.pathname.slice(4) + u.search, headers }, r => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  up.on('error', () => { if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' }); res.end('{"message":"IPTV server unavailable","status":502}'); });
  res.on('close', () => up.destroy());
  req.pipe(up);
}

// ---- Contenedores que Chromium no reproduce (MKV, AVI, WMV…): se reempaquetan al vuelo con ffmpeg (incluido en la app) ----
const NEEDS_FFMPEG = /\.(mkv|avi|wmv|flv|mpg|mpeg|divx|m2ts|vob|asf)(\?|#|$)/i;
const VLC_UA = 'VLC/3.0.18 LibVLC/3.0.18';
function ffmpegPath() {
  if (process.env.PORTAL_FFMPEG) return process.env.PORTAL_FFMPEG;
  const exe = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const cands = app.isPackaged ? [path.join(process.resourcesPath, 'ffmpeg', exe)]
    : [path.join(__dirname, '..', 'ffmpeg', `${process.platform === 'darwin' ? 'mac' : process.platform === 'win32' ? 'win' : 'linux'}-${process.arch}`, exe)];
  return cands.find(f => fs.existsSync(f)) || null;
}
// Mira qué trae el archivo para copiar lo que Chromium ya entiende (H.264, AAC, MP3) y convertir solo lo demás.
function probe(bin, url) {
  return new Promise(res => {
    const ff = spawn(bin, ['-hide_banner', '-user_agent', VLC_UA, '-i', url], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let err = '';
    const done = () => { clearTimeout(t); try { ff.kill('SIGKILL'); } catch {} const v = /Video: (\w+)([^\n]*)/.exec(err), a = /Audio: (\w+)/.exec(err); res({ v: v && v[1], vInfo: v ? v[2] : '', a: a && a[1] }); };
    const t = setTimeout(done, 15000);
    ff.stderr.on('data', d => { err += d; if (err.length > 65536) done(); });
    ff.on('close', done); ff.on('error', done);
  });
}
async function serveFfmpeg(req, res) {
  const u = new URL(req.url, ORIGIN).searchParams.get('u') || '';
  if (!/^https?:\/\//i.test(u)) { res.writeHead(400); return res.end(); }
  const bin = ffmpegPath();
  if (!bin) { res.writeHead(501, { 'Content-Type': 'text/plain' }); return res.end('ffmpeg no está disponible'); }
  const info = await probe(bin, u);
  if (res.destroyed) return;
  const vCopy = info.v === 'h264' && !/High 10|4:2:2|4:4:4|10 ?bit/i.test(info.vInfo);
  const aCopy = info.a === 'aac' || info.a === 'mp3';
  const args = ['-hide_banner', '-loglevel', 'error', '-user_agent', VLC_UA, '-i', u, '-map', '0:v:0?', '-map', '0:a:0?', '-sn', '-dn']
    .concat(vCopy ? ['-c:v', 'copy'] : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p'])
    .concat(aCopy ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '192k', '-ac', '2'])
    .concat(['-f', 'mp4', '-movflags', 'frag_keyframe+empty_moov+default_base_moof', 'pipe:1']);
  const ff = spawn(bin, args, { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  res.writeHead(200, { 'Content-Type': 'video/mp4', 'Cache-Control': 'no-store', 'Accept-Ranges': 'none' });
  ff.stdout.pipe(res);
  ff.on('error', () => res.end());
  ff.on('close', () => res.end());
  res.on('close', () => { try { ff.kill('SIGKILL'); } catch {} });
}

function onRequest(req, res) {
  // Solo la propia página: ni otra aplicación ni otra web puede usar este servidor.
  const host = req.headers.host, origin = req.headers.origin;
  if (host !== '127.0.0.1:' + PORT && host !== 'localhost:' + PORT) { res.writeHead(403); return res.end('forbidden'); }
  if (origin && origin !== ORIGIN) { res.writeHead(403); return res.end('forbidden'); }
  const p = (req.url || '').split('?')[0];
  if (p === '/api' || p.startsWith('/api/')) return proxyApi(req, res);
  if (p === '/__ffmpeg' && req.method === 'GET') return serveFfmpeg(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  serveStatic(req, res);
}

// Los proveedores IPTV casi nunca permiten CORS: a las respuestas que piden las páginas de IPTV (solo esas) se les pone el permiso.
function allowStreams() {
  if (corsDone) return; corsDone = true;
  const ses = session.fromPartition(PARTITION);
  // Los proveedores esperan un reproductor (VLC), no un navegador: se quitan Origin/Referer/Sec-* y se identifica como VLC, igual que hacen las apps de IPTV.
  ses.webRequest.onBeforeRequest((d, cb) => {
    const fromUs = (d.referrer && d.referrer.startsWith(ORIGIN)) || (d.webContents && d.webContents.getURL && d.webContents.getURL().startsWith(ORIGIN));
    if (fromUs && d.resourceType === 'media' && /^https?:/.test(d.url) && !d.url.startsWith(ORIGIN) && NEEDS_FFMPEG.test(d.url) && ffmpegPath())
      return cb({ redirectURL: ORIGIN + '/__ffmpeg?u=' + encodeURIComponent(d.url) });
    cb({});
  });
  ses.webRequest.onBeforeSendHeaders((d, cb) => {
    const h = d.requestHeaders || {};
    const fromUs = (d.referrer && d.referrer.startsWith(ORIGIN)) || (d.webContents && d.webContents.getURL && d.webContents.getURL().startsWith(ORIGIN));
    if (!fromUs || d.url.startsWith(ORIGIN) || !/^https?:/.test(d.url)) return cb({ requestHeaders: h });
    for (const k of Object.keys(h)) if (/^(origin|referer|sec-fetch-.*|sec-ch-ua.*)$/i.test(k)) delete h[k];
    const ua = Object.keys(h).find(k => k.toLowerCase() === 'user-agent');
    h[ua || 'User-Agent'] = 'VLC/3.0.18 LibVLC/3.0.18';
    cb({ requestHeaders: h });
  });
  ses.webRequest.onHeadersReceived((d, cb) => {
    const h = d.responseHeaders || {};
    const fromUs = (d.referrer && d.referrer.startsWith(ORIGIN)) || (d.webContents && d.webContents.getURL && d.webContents.getURL().startsWith(ORIGIN));
    if (!fromUs || d.url.startsWith(ORIGIN) || !/^https?:/.test(d.url)) return cb({ responseHeaders: h });
    for (const k of Object.keys(h)) if (/^access-control-/i.test(k)) delete h[k];
    h['Access-Control-Allow-Origin'] = [ORIGIN];
    h['Access-Control-Expose-Headers'] = ['Content-Length, Content-Range, Accept-Ranges, Content-Type'];
    if (d.method === 'OPTIONS') { h['Access-Control-Allow-Headers'] = ['*']; h['Access-Control-Allow-Methods'] = ['GET, HEAD, OPTIONS']; return cb({ responseHeaders: h, statusLine: 'HTTP/1.1 204 No Content' }); }
    cb({ responseHeaders: h });
  });
}

function start() {
  if (starting) return starting;
  starting = (async () => {
    if (!server) {
      await startBackend();
      await new Promise((res, rej) => { server = http.createServer(onRequest); server.once('error', rej); server.listen(PORT, '127.0.0.1', res); });
    }
    allowStreams();
    return ORIGIN + '/';
  })().catch(e => { starting = null; stop(); throw e; });
  return starting;
}
function stop() { try { if (server) server.close(); } catch {} try { if (child) child.kill(); } catch {} server = null; child = null; starting = null; }
app.on('before-quit', stop);

module.exports = { start, stop, PARTITION, ORIGIN, PORT };
