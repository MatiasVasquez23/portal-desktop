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

// ---- Todo video directo pasa por ffmpeg (incluido en la app): copia lo que el navegador ya entiende y convierte solo lo que no
// (audio Dolby/DTS/MP2, HEVC, 10 bits, MKV/AVI/TS…). Así el audio y el video suenan y se ven igual que en un reproductor nativo. ----
// El proveedor limita a ~2 Mbps a cualquier cliente salvo a mpv (el reproductor de la app nativa), que recibe ~16 Mbps: se presenta igual que mpv.
const VLC_UA = 'mpv/0.38.0';
const dirName = () => `${process.platform === 'darwin' ? 'mac' : process.platform === 'win32' ? 'win' : 'linux'}-${process.arch}`;
function ffmpegPath() {
  if (process.env.PORTAL_FFMPEG) return process.env.PORTAL_FFMPEG;
  const exe = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const f = app.isPackaged ? path.join(process.resourcesPath, 'ffmpeg', exe) : path.join(__dirname, '..', 'ffmpeg', dirName(), exe);
  return fs.existsSync(f) ? f : null;
}
function logFf(msg) {
  try {
    const f = path.join(app.getPath('userData'), 'ffmpeg.log');
    try { if (fs.statSync(f).size > 400000) fs.writeFileSync(f, ''); } catch {}
    fs.appendFileSync(f, `[${new Date().toISOString()}] ${msg}\n`);
  } catch {}
}
// Mira qué trae el video (contenedor y códecs) con una lectura corta.
const dlUrl = u => ORIGIN + '/__dl?u=' + encodeURIComponent(u);
function probe(bin, url) {
  return new Promise(res => {
    const ff = spawn(bin, ['-hide_banner', '-user_agent', VLC_UA, '-rw_timeout', '10000000', '-analyzeduration', '2000000', '-probesize', '3000000', '-i', dlUrl(url)], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let err = '', end = false;
    const done = () => {
      if (end) return; end = true; clearTimeout(t); try { ff.kill('SIGKILL'); } catch {}
      const fmt = /Input #0, ([^,]+(?:,[^,]+)*), from/.exec(err);
      const v = /Stream #0:\d+[^\n]*Video: (\w+)([^\n]*)/.exec(err), a = /Stream #0:\d+[^\n]*Audio: (\w+)/.exec(err);
      const size = v && /, (\d{2,5})x(\d{2,5})/.exec(v[2]);
      const du = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(err);
      res({ fmt: fmt ? fmt[1] : '', v: v && v[1], vInfo: v ? v[2] : '', a: a && a[1], h: size ? +size[2] : 0, dur: du ? (+du[1]) * 3600 + (+du[2]) * 60 + parseFloat(du[3]) : 0 });
    };
    const t = setTimeout(done, 20000);
    ff.stderr.on('data', d => { err += d; if (err.length > 65536) done(); });
    ff.on('close', done); ff.on('error', done);
  });
}
// Codificador de video: el de la tarjeta gráfica si existe (así no se traba); si no, x264 rápido.
let encPromise = null;
function pickEncoder(bin) {
  if (encPromise) return encPromise;
  const cands = process.platform === 'darwin' ? ['h264_videotoolbox'] : process.platform === 'win32' ? ['h264_nvenc', 'h264_qsv', 'h264_amf'] : [];
  encPromise = (async () => {
    for (const c of cands) {
      const ok = await new Promise(r => {
        const p = spawn(bin, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25', '-frames:v', '5', '-c:v', c, '-pix_fmt', 'yuv420p', '-f', 'null', '-'], { stdio: 'ignore', windowsHide: true });
        const t = setTimeout(() => { try { p.kill('SIGKILL'); } catch {} r(false); }, 8000);
        p.on('close', code => { clearTimeout(t); r(code === 0); }); p.on('error', () => { clearTimeout(t); r(false); });
      });
      if (ok) { logFf('codificador de video: ' + c); return c; }
    }
    logFf('codificador de video: libx264'); return 'libx264';
  })();
  return encPromise;
}
const MP4_FMT = /mov,mp4|mp4|m4a|3gp/;
const ST = { 'Accept-Ranges': 'bytes' };
// Si ya viene en MP4 con H.264 + AAC/MP3, se entrega tal cual (con búsqueda de tiempo y sin gastar CPU).
const finalHost = new Map();   // dirección original -> dirección final que respondió (así todas las lecturas del mismo video van al mismo servidor)
function passthroughRaw(req, res, url, hops = 0, attempt = 0, orig = url) {
  let u; try { u = new URL(url); } catch { res.writeHead(400); return res.end(); }
  const h = { 'User-Agent': VLC_UA, Accept: '*/*' };
  if (req.headers.range) h.Range = req.headers.range;
  const lib = u.protocol === 'https:' ? require('https') : http;
  const retry = why => {
    if (res.destroyed || res.headersSent || attempt >= 3) return false;
    logFf(`reproducción directa: ${why}, se reintenta (${attempt + 1}) ${pxSafe(orig)}`);
    finalHost.delete(orig);
    setTimeout(() => passthroughRaw(req, res, orig, 0, attempt + 1, orig), 900 + attempt * 600);
    return true;
  };
  if (hops === 0 && attempt === 0) { const f = finalHost.get(orig); if (f && Date.now() - f.t < 120000) { url = f.url; try { u = new URL(url); } catch {} } }
  const up = lib.request(u, { method: 'GET', headers: h }, r => {
    if ([301, 302, 303, 307, 308].includes(r.statusCode) && r.headers.location && hops < 6) { r.resume(); return passthroughRaw(req, res, new URL(r.headers.location, u).href, hops + 1, attempt, orig); }
    if ((r.statusCode === 403 || r.statusCode === 429 || r.statusCode >= 500) && retry('HTTP ' + r.statusCode + ' ' + u.host)) { r.resume(); return; }
    if (r.statusCode < 300) finalHost.set(orig, { url: u.href, t: Date.now() });
    const oh = { ...r.headers }; delete oh['set-cookie'];
    res.writeHead(r.statusCode, oh); r.pipe(res);
  });
  up.setTimeout(15000, () => up.destroy(new Error('ETIMEDOUT')));
  up.on('error', e => { if (retry((e.code || e.message) + ' ' + u.host)) return; if (!res.headersSent) res.writeHead(502); res.end(); });
  res.on('close', () => up.destroy());
  up.end();
}

// ---- Descarga en paralelo ----
// Este proveedor limita cada conexión a ~2 Mbps (las que caen "sin límite" son pocas y al azar), pero deja abrir varias a la vez:
// ocho conexiones juntas alcanzan para video 4K. El video se pide por trozos en paralelo y se entrega en orden, con soporte de saltos (Range).
const DL_CONNS = 20;
const dlMeta = new Map();
function dlRequest(url, from, to, hops, jar, hold) {
  return new Promise((resolve, reject) => {
    let u; try { u = new URL(url); } catch (e) { return reject(e); }
    if (hops > 6) return reject(new Error('demasiadas redirecciones'));
    const lib = u.protocol === 'https:' ? require('https') : http;
    const h = { 'User-Agent': VLC_UA, Accept: '*/*', Connection: 'close', Range: `bytes=${from}-${to}` };
    if (jar.length) h.Cookie = jar.join('; ');
    const rq = lib.request(u, { method: 'GET', headers: h, rejectUnauthorized: false }, r => {
      for (const c of [].concat(r.headers['set-cookie'] || [])) jar.push(c.split(';')[0]);
      if ([301, 302, 303, 307, 308].includes(r.statusCode) && r.headers.location) { r.resume(); return resolve(dlRequest(new URL(r.headers.location, u).href, from, to, hops + 1, jar, hold)); }
      const chunks = []; let n = 0; const t0 = Date.now();
      r.on('data', d => { chunks.push(d); n += d.length; });
      r.on('end', () => resolve({ status: r.statusCode, headers: r.headers, body: Buffer.concat(chunks, n), final: u.href }));
      r.on('error', e => { e.msg2 = `tras ${n} bytes, ${Date.now() - t0} ms (status ${r.statusCode})`; reject(e); }); r.on('aborted', () => reject(new Error('conexión cortada')));
    });
    if (hold) hold.add(rq);
    rq.setTimeout(20000, () => rq.destroy(new Error('ETIMEDOUT')));
    const tq = Date.now();
    rq.on('error', e => { e.msg2 = (e.msg2 || '') + ` [req ${Date.now() - tq} ms, ${e.syscall || ''} ${hold ? hold.size : '-'} act]`; reject(e); }); rq.end();
  });
}
async function dlMetaFor(url) {
  const c = dlMeta.get(url);
  if (c && Date.now() - c.t < 300000) return c.p;
  const p = (async () => {
    for (let i = 0; i < 4; i++) {
      try {
        const jar = [];
        const r = await dlRequest(url, 0, 0, 0, jar);
        const cr = /\/(\d+)$/.exec(String(r.headers['content-range'] || ''));
        if (r.status === 206 && cr) return { final: r.final, total: +cr[1], type: r.headers['content-type'] || 'application/octet-stream', jar };
        if (r.status === 200) return null;                       // no admite rangos
      } catch {}
      await sleepMs(700);
    }
    return null;
  })();
  dlMeta.set(url, { t: Date.now(), p });
  if (dlMeta.size > 100) dlMeta.delete(dlMeta.keys().next().value);
  const m = await p; if (!m) dlMeta.delete(url);
  return m;
}
// Conexiones al proveedor, compartidas por todos los videos de este equipo. Si el proveedor empieza a rechazar
// (por ejemplo porque otro aparato está viendo con la misma cuenta), se abren menos; cuando vuelve a responder bien, se suben de a una.
const dlLimits = new Map();
function dlLimit(url) {
  let h; try { h = new URL(url).hostname; } catch { h = url; }
  let L = dlLimits.get(h); if (!L) { L = { cur: DL_CONNS, act: 0, ok: 0, cut: 0 }; dlLimits.set(h, L); }
  return L;
}
function dlBad(L, why) {
  if (Date.now() - L.cut < 2000) return;
  L.cut = Date.now(); L.ok = 0;
  const n = Math.max(2, Math.floor(L.cur * 0.6));
  if (n < L.cur) { L.cur = n; logFf(`el proveedor rechaza conexiones (${why}): se usan ${n}`); }
}
function dlGood(L) { if (++L.ok >= L.cur && L.cur < DL_CONNS) { L.cur++; L.ok = 0; } }
// Un trozo no se da por perdido mientras el reproductor siga conectado (antes, 5 fallos cortaban el video y quedaba en pausa).
async function dlChunk(m, url, a, b, isClosed, hold) {
  const L = dlLimit(url), t0 = Date.now();
  for (let t = 0; !isClosed() && Date.now() - t0 < 180000; t++) {
    L.act++;
    try {
      const r = await dlRequest(m.final, a, b, 0, m.jar.slice(), hold);
      if ((r.status === 206 || r.status === 200) && r.body.length === b - a + 1) { dlGood(L); return r.body; }
      if (r.status === 403 || r.status === 429 || r.status === 458 || r.status >= 500) dlBad(L, 'HTTP ' + r.status);
      logFf(`trozo ${a}-${b}: HTTP ${r.status} (${r.body.length} bytes), se reintenta`);
    } catch (e) { if (isClosed()) break; dlBad(L, e.code || e.message); logFf(`trozo ${a}-${b}: ${e.code || e.message} ${e.msg2 || ''}, se reintenta`); }
    finally { L.act--; }
    await sleepMs(Math.min(5000, 400 + t * 600));
    if (t % 4 === 1) { dlMeta.delete(url); const nm = await dlMetaFor(url); if (nm) { m.final = nm.final; m.jar = nm.jar; } }
  }
  throw new Error('trozo fallido');
}
async function serveDl(req, res, url) {
  const m = await dlMetaFor(url);
  if (res.destroyed) return;
  if (!m) return passthroughRaw(req, res, url);
  let start = 0, end = m.total - 1, partial = false;
  const rg = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (rg && (rg[1] !== '' || rg[2] !== '')) {
    partial = true;
    if (rg[1] === '') start = Math.max(0, m.total - +rg[2]);
    else { start = +rg[1]; if (rg[2] !== '') end = Math.min(end, +rg[2]); }
  }
  if (start > end || start >= m.total) { res.writeHead(416, { 'Content-Range': `bytes */${m.total}` }); return res.end(); }
  const hdr = { 'Content-Type': m.type, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, 'Cache-Control': 'no-store' };
  if (partial) { hdr['Content-Range'] = `bytes ${start}-${end}/${m.total}`; res.writeHead(206, hdr); } else res.writeHead(200, hdr);
  if (req.method === 'HEAD') return res.end();
  let pos = start, nextIdx = 0, nextW = 0, inflight = 0, waiting = false, closed = false, wrote = 0; const tS = Date.now();
  const ready = new Map();
  const hold = new Set();
  res.on('close', () => { logFf(`dl ${pxSafe(url).slice(-40)} rango ${start}-${end} entregó ${(wrote / 1048576).toFixed(1)} MB en ${((Date.now() - tS) / 1000).toFixed(1)} s`); closed = true; ready.clear(); for (const q of hold) { try { q.destroy(); } catch {} } hold.clear(); });
  const sizeOf = i => (i < 6 ? 262144 : 1048576);
  const fail = () => { if (!closed) { closed = true; logFf('descarga en paralelo: no se pudo continuar ' + pxSafe(url)); res.destroy(); } };
  const pump = () => {
    if (closed) return;
    while (ready.has(nextW)) {
      const b = ready.get(nextW); ready.delete(nextW); nextW++;
      wrote += b.length; if (res.write(b) === false) { waiting = true; res.once('drain', () => { waiting = false; pump(); }); break; }
    }
    const L = dlLimit(url);
    // Siempre al menos un trozo en curso por video; el resto, según lo que el proveedor acepte en este momento.
    while (!closed && !waiting && inflight < DL_CONNS && (inflight === 0 || L.act < L.cur) && pos <= end && inflight + ready.size < DL_CONNS + 10) {
      const i = nextIdx++, a = pos, b = Math.min(end, a + sizeOf(i) - 1);
      pos = b + 1; inflight++;
      dlChunk(m, url, a, b, () => closed, hold).then(buf => { inflight--; if (!closed) { ready.set(i, buf); pump(); } }, () => { inflight--; if (!closed) fail(); });
    }
    if (!closed && pos > end && inflight === 0 && ready.size === 0 && nextW === nextIdx) { closed = true; res.end(); }
  };
  pump();
}
function passthrough(req, res, url) { return serveDl(req, res, url); }
// Muchos proveedores IPTV dejan abrir una sola conexión a la vez por cuenta: si se abren varias seguidas (sonda, video, lecturas previas),
// las rechazan (403 / conexión cortada). Aquí solo hay un video por proveedor a la vez, y se espera un poco a que el proveedor suelte la anterior.
const gate = new Map();
const sleepMs = ms => new Promise(r => setTimeout(r, ms));
async function gateEnter(url, close) {
  let h; try { h = new URL(url).hostname; } catch { return () => {}; }
  let g = gate.get(h); if (!g) { g = { act: new Set(), last: 0 }; gate.set(h, g); }
  let killed = false;
  for (const c of [...g.act]) { try { c(); } catch {} g.act.delete(c); killed = true; }
  const wait = 900 - (Date.now() - g.last);
  if (killed) await sleepMs(900); else if (wait > 0) await sleepMs(wait);
  if (close) g.act.add(close);
  return () => { if (close) g.act.delete(close); g.last = Date.now(); };
}
const probeCache = new Map();
async function probeCached(bin, u) {
  const c = probeCache.get(u);
  if (c && Date.now() - c.t < 600000) return c.p;
  const p = (async () => {
    let r = null;
    for (let i = 0; i < 3; i++) {
      const leave = await gateEnter(u, null);
      r = await probe(bin, u);
      leave();
      if (r && (r.v || r.a)) break;
      logFf('sonda sin datos, se reintenta (' + (i + 1) + ')');
      await sleepMs(1500);
    }
    return r;
  })();
  probeCache.set(u, { t: Date.now(), p });
  if (probeCache.size > 200) probeCache.delete(probeCache.keys().next().value);
  const r = await p;
  if (!(r && (r.v || r.a))) probeCache.delete(u);
  return r;
}
// mode: auto (copia lo que se pueda), remux (siempre pasa por ffmpeg), sw (recodifica video y audio: máxima compatibilidad)
function decide(info, mode) {
  // HEVC: Chromium lo decodifica con la tarjeta de video, así que en modo automático se entrega tal cual (sin recodificar).
  // Si ese equipo no puede, el reproductor pasa solo al modo siguiente, que sí lo convierte.
  const hevcOk = mode === 'auto' && info.v === 'hevc';
  const vOk = hevcOk || (mode !== 'sw' && info.v === 'h264' && !/High 10|High 4:2:2|High 4:4:4|10 ?bit|yuv4(22|44)|p10|p12/i.test(info.vInfo));
  const aOk = mode !== 'sw' && (!info.a || info.a === 'aac' || info.a === 'mp3');
  const pass = mode === 'auto' && MP4_FMT.test(info.fmt) && vOk && aOk && !!info.fmt;
  return { vOk, aOk, pass };
}
async function serveFfmpeg(req, res) {
  const q = new URL(req.url, ORIGIN).searchParams;
  const u = q.get('u') || '';
  if (!/^https?:\/\//i.test(u)) { res.writeHead(400); return res.end(); }
  const mode = ['auto', 'remux', 'sw'].includes(q.get('mode')) ? q.get('mode') : 'auto';
  const ss = Math.max(0, parseFloat(q.get('ss')) || 0);
  const bin = ffmpegPath();
  if (q.get('info') === '1') {
    // El reproductor pregunta si este video sale por ffmpeg (sin duración propia ni saltos) y cuánto dura de verdad.
    const info = bin ? await probeCached(bin, u) : null;
    const pass = !info || decide(info, mode).pass;
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
    return res.end(JSON.stringify({ pipe: !pass && !!bin, dur: info ? info.dur : 0 }));
  }
  if (!bin) return passthrough(req, res, u);          // sin ffmpeg: se comporta como antes
  const info = await probeCached(bin, u);
  if (res.destroyed) return;
  const { vOk, aOk, pass } = decide(info, mode);
  if (!ss) logFf(`${u.replace(/[?#].*/, '').slice(-60)} fmt=${info.fmt} v=${info.v}${vOk ? '' : '*'} a=${info.a}${aOk ? '' : '*'} h=${info.h} modo=${mode} dur=${Math.round(info.dur)}`);
  if (pass) return passthrough(req, res, u);
  // Decodificación por la tarjeta de video (si existe) para que 4K/HEVC alcance tiempo real; si no hay, ffmpeg usa la CPU solo.
  const hwdec = (mode !== 'sw' && !vOk && process.platform === 'win32') ? ['-hwaccel', 'auto'] : (mode !== 'sw' && !vOk && process.platform === 'darwin') ? ['-hwaccel', 'videotoolbox'] : [];
  const args = ['-hide_banner', '-loglevel', 'warning', '-nostdin', '-user_agent', VLC_UA,
    '-rw_timeout', '10000000', '-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '5',
    '-fflags', '+genpts+discardcorrupt', '-analyzeduration', '2000000', '-probesize', '3000000'].concat(hwdec)
    .concat((ss ? ['-ss', String(ss)] : []).concat(['-i', dlUrl(u)]), ['-map', '0:v:0?', '-map', '0:a:0?', '-sn', '-dn']);
  if (vOk) { args.push('-c:v', 'copy'); if (info.v === 'hevc') args.push('-tag:v', 'hvc1'); }
  else {
    const enc = await pickEncoder(bin);
    if (res.destroyed) return;
    args.push('-vf', "scale='min(1920,iw)':'min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2", '-pix_fmt', 'yuv420p');
    if (enc === 'libx264') args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'zerolatency', '-crf', '24', '-threads', '0');
    else args.push('-c:v', enc, '-b:v', '8M');
    args.push('-g', '50');
  }
  if (aOk) { args.push('-c:a', 'copy'); if (info.a === 'aac') args.push('-bsf:a', 'aac_adtstoasc'); } else args.push('-c:a', 'aac', '-b:a', '192k', '-ac', '2', '-af', 'aresample=async=1:first_pts=0');
  args.push('-avoid_negative_ts', 'make_zero', '-max_muxing_queue_size', '4096');
  args.push('-f', 'mp4', '-movflags', 'frag_keyframe+empty_moov+default_base_moof', '-frag_duration', '1000000', 'pipe:1');
  let sent = false, ff = null, leave = () => {}, attempt = 0;
  const kill = () => { try { ff && ff.kill('SIGKILL'); } catch {} };
  res.on('close', () => { kill(); leave(); });
  const BAD = /HTTP error (403|429|5\d\d)|Connection (reset|refused|to tcp)|Server returned (403|429|5\d\d)|Input\/output error|timed out|Error number -?\d+|Network is unreachable|Operation timed out|End of file|Immediate exit/i;
  const run = async () => {
    leave(); leave = await gateEnter(u, kill);
    if (res.destroyed) { leave(); return; }
    ff = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let errTxt = ''; ff.stderr.on('data', d => { if (errTxt.length < 4000) errTxt += d; });
    const t0 = Date.now(); let nb = 0, tl = t0;
    ff.stdout.on('data', d => {
      if (res.destroyed) return;
      nb += d.length; if (Date.now() - tl > 5000) { logFf(`ffmpeg enviado ${(nb / 1048576).toFixed(1)} MB en ${Math.round((Date.now() - t0) / 1000)} s`); tl = Date.now(); }
      if (!sent) { sent = true; logFf(`ffmpeg primer dato en ${Date.now() - t0} ms (modo=${mode}${ss ? ' ss=' + Math.floor(ss) : ''}${attempt ? ' intento=' + (attempt + 1) : ''})`); res.writeHead(200, { 'Content-Type': 'video/mp4', 'Cache-Control': 'no-store' }); }
      if (res.write(d) === false) { ff.stdout.pause(); res.once('drain', () => ff.stdout.resume()); }
    });
    ff.on('error', e => { logFf('ffmpeg error ' + e.message); if (!sent && !res.destroyed) { sent = true; leave(); passthrough(req, res, u); } });
    ff.on('close', code => {
      if (errTxt || (code && code !== 255)) logFf('ffmpeg terminó código=' + code + (errTxt ? ': ' + errTxt.trim().split('\n').slice(-4).join(' | ').slice(0, 400) : ''));
      if (!sent && !res.destroyed && BAD.test(errTxt) && attempt < 4) { attempt++; logFf('el proveedor rechazó la conexión, se reintenta (' + attempt + ')'); leave(); setTimeout(run, 1500); return; }
      if (!sent && !res.destroyed) { sent = true; leave(); logFf('sin datos de ffmpeg: se usa reproducción directa'); return passthrough(req, res, u); }
      if (!res.destroyed) res.end();
      leave();
    });
  };
  run();
}


// ---- Proxy local: todo lo que la página IPTV pide a un proveedor sale con la identidad de VLC, las redirecciones se siguen aquí
// (sin CORS ni orígenes raros) y las listas HLS se reescriben para que sus partes también pasen por aquí. ----
const HLS_URI = /URI="([^"]+)"/g;
function pxEnc(u) { return '/__px?u=' + encodeURIComponent(u); }
function rewriteHls(text, base) {
  const abs = r => { try { return pxEnc(new URL(r.trim(), base).href); } catch { return r; } };
  return text.split(/\r?\n/).map(line => {
    if (!line.trim()) return line;
    if (line.startsWith('#')) return line.replace(HLS_URI, (_m, g) => 'URI="' + abs(g) + '"');
    return abs(line);
  }).join('\n');
}
function pxFetch(req, res, url, hops, jar) {
  let u; try { u = new URL(url); } catch { res.writeHead(400); return res.end(); }
  if (!/^https?:$/.test(u.protocol) || hops > 8) { res.writeHead(502); return res.end(); }
  const lib = u.protocol === 'https:' ? require('https') : http;
  const h = { 'User-Agent': VLC_UA, Accept: '*/*', Connection: 'close' };
  if (req.headers.range) h.Range = req.headers.range;
  if (jar.length) h.Cookie = jar.join('; ');
  const up = lib.request(u, { method: req.method === 'HEAD' ? 'HEAD' : 'GET', headers: h, rejectUnauthorized: false }, r => {
    for (const c of [].concat(r.headers['set-cookie'] || [])) jar.push(c.split(';')[0]);
    const code = r.statusCode;
    if ([301, 302, 303, 307, 308].includes(code) && r.headers.location) { r.resume(); return pxFetch(req, res, new URL(r.headers.location, u).href, hops + 1, jar); }
    if (code >= 400) logFf(`HTTP ${code} (proxy) ${req.method} ${pxSafe(u.href)}`);
    const ct = String(r.headers['content-type'] || '');
    const looksHls = /mpegurl/i.test(ct) || /\.m3u8?(\?|$)/i.test(u.pathname + u.search);
    const oh = {};
    for (const k of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag']) if (r.headers[k]) oh[k] = r.headers[k];
    oh['Cache-Control'] = 'no-store';
    if (looksHls && code < 300) {
      const chunks = []; let n = 0; const t0 = Date.now();
      r.on('data', d => { n += d.length; if (n < 8 * 1024 * 1024) chunks.push(d); });
      r.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        if (!text.startsWith('#EXTM3U')) { res.writeHead(code, { ...oh, 'content-length': Buffer.byteLength(text) }); return res.end(text); }
        const out = rewriteHls(text, u.href);
        res.writeHead(code, { 'content-type': 'application/vnd.apple.mpegurl', 'Cache-Control': 'no-store', 'content-length': Buffer.byteLength(out) });
        res.end(out);
      });
      return;
    }
    res.writeHead(code, oh);
    r.pipe(res);
  });
  up.on('error', e => { logFf(`ERROR ${e.code || e.message} (proxy) ${pxSafe(u.href)}`); if (!res.headersSent) res.writeHead(502); res.end(); });
  up.setTimeout(30000, () => up.destroy());
  res.on('close', () => up.destroy());
  up.end();
}
function pxSafe(u) { try { const x = new URL(u); return x.host + x.pathname.replace(/\/(live|movie|series)\/[^/]+\/[^/]+\//, '/$1/***/***/').slice(0, 90); } catch { return '?'; } }
function serveProxy(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  const u = new URL(req.url, ORIGIN).searchParams.get('u') || '';
  pxFetch(req, res, u, 0, []);
}

function onRequest(req, res) {
  // Solo la propia página: ni otra aplicación ni otra web puede usar este servidor.
  const host = req.headers.host, origin = req.headers.origin;
  if (host !== '127.0.0.1:' + PORT && host !== 'localhost:' + PORT) { res.writeHead(403); return res.end('forbidden'); }
  const p = (req.url || '').split('?')[0];
  const isPx = p === '/__px' || p === '/__ffmpeg' || p === '/__log' || p === '/__dl';
  // Tras una redirección el navegador manda origen "null": solo el proxy local y el conversor lo aceptan.
  if (origin && origin !== ORIGIN && !(isPx && origin === 'null')) { res.writeHead(403); return res.end('forbidden'); }
  if (isPx) { res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges, Content-Type'); }
  if (p === '/api' || p.startsWith('/api/')) return proxyApi(req, res);
  if (p === '/__ffmpeg' && req.method === 'GET') return serveFfmpeg(req, res);
  if (p === '/__px') return serveProxy(req, res);
  if (p === '/__dl' && (req.method === 'GET' || req.method === 'HEAD')) { const du = new URL(req.url, ORIGIN).searchParams.get('u') || ''; if (!/^https?:\/\//i.test(du)) { res.writeHead(400); return res.end(); } return serveDl(req, res, du); }
  if (p === '/__log') { const m = new URL(req.url, ORIGIN).searchParams.get('m') || ''; logFf('[reproductor] ' + m.replace(/[\u0000-\u001f]/g, ' ').slice(0, 300)); res.writeHead(204, { 'Access-Control-Allow-Origin': '*' }); return res.end(); }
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
    if (!fromUs || d.url.startsWith(ORIGIN) || !/^https?:/.test(d.url)) return cb({});
    // Video directo (no lista HLS): lo convierte ffmpeg si hace falta.
    if (d.resourceType === 'media' && !/\.(m3u8|mpd)(\?|#|$)/i.test(d.url) && ffmpegPath())
      return cb({ redirectURL: ORIGIN + '/__ffmpeg?u=' + encodeURIComponent(d.url) });
    // Lecturas de datos (listas HLS, segmentos, cabeceras de películas, TS en vivo): pasan por el proxy local.
    if ((d.resourceType === 'xhr' || d.resourceType === 'fetch' || d.resourceType === 'other') && (d.method === 'GET' || d.method === 'HEAD') && !/(^|\.)supabase\.co$/i.test(new URL(d.url).hostname))
      return cb({ redirectURL: ORIGIN + pxEnc(d.url) });
    cb({});
  });
  ses.webRequest.onBeforeSendHeaders((d, cb) => {
    const h = d.requestHeaders || {};
    const fromUs = (d.referrer && d.referrer.startsWith(ORIGIN)) || (d.webContents && d.webContents.getURL && d.webContents.getURL().startsWith(ORIGIN));
    if (!fromUs || d.url.startsWith(ORIGIN) || !/^https?:/.test(d.url)) return cb({ requestHeaders: h });
    for (const k of Object.keys(h)) if (/^(origin|referer|sec-fetch-.*|sec-ch-ua.*)$/i.test(k)) delete h[k];
    cb({ requestHeaders: h });   // como la app nativa: el User-Agent no se cambia
  });
  // Registro de lo que sale mal (sin usuario ni clave): así cada falla queda explicada.
  const safe = u => { try { const x = new URL(u); return x.host + x.pathname.replace(/\/(live|movie|series)\/[^/]+\/[^/]+\//, '/$1/***/***/').slice(0, 90); } catch { return '?'; } };
  const mine = d => (d.webContents && d.webContents.getURL && d.webContents.getURL().startsWith(ORIGIN)) && !d.url.startsWith(ORIGIN) && /^https?:/.test(d.url);
  ses.webRequest.onCompleted(d => { if (mine(d) && d.statusCode >= 400) logFf(`HTTP ${d.statusCode} ${d.method} ${d.resourceType} ${safe(d.url)}`); });
  ses.webRequest.onErrorOccurred(d => { if (mine(d) && d.error !== 'net::ERR_ABORTED') logFf(`ERROR ${d.error} ${d.resourceType} ${safe(d.url)}`); });
  ses.webRequest.onHeadersReceived((d, cb) => {
    const h = d.responseHeaders || {};
    const fromUs = (d.referrer && d.referrer.startsWith(ORIGIN)) || (d.webContents && d.webContents.getURL && d.webContents.getURL().startsWith(ORIGIN));
    if (!fromUs || d.url.startsWith(ORIGIN) || !/^https?:/.test(d.url)) return cb({ responseHeaders: h });
    for (const k of Object.keys(h)) if (/^access-control-/i.test(k)) delete h[k];
    h['Access-Control-Allow-Origin'] = ['*'];   // tras un redirect a otro servidor el origen pasa a ser "nulo": solo '*' lo acepta (la app nativa lo trata igual)
    h['Access-Control-Expose-Headers'] = ['Content-Length, Content-Range, Accept-Ranges, Content-Type'];
    if (d.method === 'OPTIONS') { h['Access-Control-Allow-Headers'] = ['*']; h['Access-Control-Allow-Methods'] = ['GET, HEAD, POST, PUT, DELETE, OPTIONS']; return cb({ responseHeaders: h, statusLine: 'HTTP/1.1 204 No Content' }); }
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
