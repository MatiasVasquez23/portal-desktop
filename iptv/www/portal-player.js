// Portal: reproductor de IPTV más cercano a la app nativa.
// 1) Cuando el video sale convertido por ffmpeg (sin duración ni saltos propios), le entrega al reproductor la duración real
//    y permite adelantar/retroceder: Portal pide el video de nuevo desde el minuto elegido.
// 2) Si un título falla (error, se queda cargando o no suena), cambia solo de modo de reproducción; y hay un botón para cambiarlo a mano.
(function () {
  'use strict';
  var O = location.origin, MODES = ['auto', 'remux', 'sw'], NAMES = ['Automático', 'Compatible', 'Máxima compatibilidad'];
  var S = new WeakMap(), lastMove = 0, btn = null, toastEl = null;
  var dProto = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'duration').get;
  var tProto = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime');
  var sProto = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'seekable').get;

  function log(m) { try { new Image().src = O + '/__log?m=' + encodeURIComponent(m) + '&_=' + Date.now(); } catch (e) {} }
  function diag(v, st) { var e = v.error; return 'modo=' + MODES[st.lvl] + ' t=' + tProto.get.call(v).toFixed(1) + ' off=' + Math.round(st.off) + ' rs=' + v.readyState + ' ns=' + v.networkState + ' err=' + (e ? e.code + ':' + (e.message || '') : '-') + ' a=' + v.webkitAudioDecodedByteCount + ' v=' + v.webkitVideoDecodedByteCount + ' paused=' + v.paused; }
  function toast(t) {
    try {
      if (!toastEl) { toastEl = document.createElement('div'); toastEl.style.cssText = 'position:fixed;left:50%;bottom:72px;transform:translateX(-50%);z-index:2147483647;background:#111d;color:#fff;font:14px system-ui,sans-serif;padding:10px 16px;border-radius:10px;max-width:90vw;text-align:center;pointer-events:none'; document.documentElement.appendChild(toastEl); }
      toastEl.textContent = t; toastEl.style.display = 'block'; clearTimeout(toastEl._t); toastEl._t = setTimeout(function () { toastEl.style.display = 'none'; }, 5000);
    } catch (e) {}
  }
  // Dirección original del video (la que pidió la app), aunque ya lo estemos sirviendo desde /__ffmpeg.
  function srcOf(v) {
    var s = v.currentSrc || v.src || '';
    if (!s || /^(blob|data):/.test(s)) return '';
    try { var u = new URL(s); if (u.origin === O) return u.pathname === '/__ffmpeg' ? (u.searchParams.get('u') || '') : ''; } catch (e) { return ''; }
    return /^https?:/i.test(s) ? s : '';
  }
  function url(st, ss) { return O + '/__ffmpeg?u=' + encodeURIComponent(st.orig) + '&mode=' + MODES[st.lvl] + (ss > 0 ? '&ss=' + Math.floor(ss) : ''); }
  function range(st) { return { length: 1, start: function () { return 0; }, end: function () { return st.dur; } }; }

  // Marca el momento en que el video avisa que cargó (antes que los avisos de IPTVnator, que escuchan en el mismo video).
  document.addEventListener('loadedmetadata', function (e) {
    var v = e.target; if (!v || v.tagName !== 'VIDEO') return;
    var st = S.get(v); if (!st) return;
    // Título nuevo en el mismo reproductor: su "seguir desde" sí vale.
    var o = srcOf(v); if (o && o !== st.orig) st.resumeDone = false;
    st.lmNow = true; setTimeout(function () { st.lmNow = false; }, 0);
  }, true);
  function install(v, st, dur) {
    st.pipe = true; st.dur = dur;
    if (!st.installed) {
      st.installed = true;
      Object.defineProperty(v, 'duration', { configurable: true, get: function () { return st.pipe && st.dur > 0 ? st.dur : dProto.call(v); } });
      Object.defineProperty(v, 'currentTime', { configurable: true,
        get: function () { var t = tProto.get.call(v); return st.pipe ? st.off + t : t; },
        set: function (x) {
          // IPTVnator vuelve a poner su "seguir desde" cada vez que el video carga. Portal recarga el video en cada salto,
          // cambio de modo o reconexión: eso devolvía la película al punto donde se abrió. Solo vale la primera vez por título.
          if (st.lmNow) { if (st.resumeDone) { log('se ignora el salto automático a ' + Math.round(+x) + ' s'); return; } st.resumeDone = true; }
          if (st.pipe) seekTo(v, st, +x); else tProto.set.call(v, x);
        } });
      Object.defineProperty(v, 'seekable', { configurable: true, get: function () { return st.pipe && st.dur > 0 ? range(st) : sProto.call(v); } });
    }
    try { v.dispatchEvent(new Event('durationchange')); } catch (e) {}
  }
  function seekTo(v, st, t) {
    if (!isFinite(t) || !st.dur) return;
    t = Math.max(0, Math.min(t, st.dur - 1));
    var cur = st.off + tProto.get.call(v);
    if (Math.abs(t - cur) < 1 && !st.forceNext) return;
    st.forceNext = false;
    var wasPlaying = !v.paused || st.forcePlay; st.forcePlay = false;
    st.off = t; st.stall = 0; st.noAud = 0;
    try { v.dispatchEvent(new Event('seeking')); } catch (e) {}
    v.src = url(st, t); v.load();
    var done = function () { v.removeEventListener('canplay', done); try { v.dispatchEvent(new Event('seeked')); } catch (e) {} if (wasPlaying) { var p = v.play(); if (p && p.catch) p.catch(function () {}); } };
    v.addEventListener('canplay', done);
  }
  async function info(st) {
    try { var r = await fetch(O + '/__ffmpeg?u=' + encodeURIComponent(st.orig) + '&info=1&mode=' + MODES[st.lvl], { cache: 'no-store' }); return await r.json(); } catch (e) { return null; }
  }
  async function setMode(v, st, lvl, why) {
    var pos = st.off + tProto.get.call(v);
    st.lvl = lvl; st.stall = 0; st.noAud = 0;
    var i = await info(st);
    install(v, st, (i && i.dur) || st.dur || 0);
    st.pipe = true; st.forceNext = true; st.forcePlay = true;
    toast((why ? why + ' ' : '') + 'Reproductor: ' + NAMES[lvl]);
    seekTo(v, st, pos > 2 ? pos : 0);
  }
  function escalate(v, st, why) {
    if (st.busy || Date.now() - (st.lastSwitch || 0) < 10000) return;
    log('cambio de modo (' + why + ') ' + diag(v, st));
    st.lastSwitch = Date.now();
    if (st.lvl < 2) { st.busy = true; setMode(v, st, st.lvl + 1, why).then(function () { st.busy = false; }); }
    else if (!st.gaveUp) { st.gaveUp = true; toast('No se pudo reproducir este título con ningún modo. Prueba otro.'); }
  }
  // Se quedó cargando (red lenta, el proveedor cortó, otro aparato usando la cuenta): primero se reconecta en el mismo punto y modo;
  // solo si vuelve a pasar pronto se prueba otro modo.
  function stalled(v, st) {
    if (st.pipe && !st.busy && Date.now() - (st.stallTry || 0) > 120000) {
      st.stallTry = Date.now();
      var pos = st.off + tProto.get.call(v);
      log('se reconecta en ' + Math.round(pos) + ' s ' + diag(v, st));
      st.forceNext = true; st.forcePlay = true; seekTo(v, st, pos);
      return;
    }
    escalate(v, st, 'Se quedó cargando.');
  }
  async function watch(v, st, o) {
    st.resumeDone = false; st.stallTry = 0; st.orig = o; st.lvl = 0; st.off = 0; st.dur = 0; st.pipe = false; st.stall = 0; st.noAud = 0; st.gaveUp = false; st.lastT = -1;
    var i = await info(st);
    log('video nuevo: ' + (i ? 'pipe=' + i.pipe + ' dur=' + Math.round(i.dur) : 'sin info'));
    if (st.orig === o && i && i.pipe && i.dur > 0) install(v, st, i.dur);
  }
  function tick() {
    var vids = document.querySelectorAll('video'), any = false;
    for (var k = 0; k < vids.length; k++) {
      var v = vids[k], st = S.get(v); if (!st) { st = { orig: '' }; S.set(v, st); }
      var o = srcOf(v);
      if (o && o !== st.orig) { watch(v, st, o); continue; }
      if (!o) { if (st.orig && !(v.currentSrc || v.src)) { st.orig = ''; st.pipe = false; } continue; }
      any = true;
      var nt = tProto.get.call(v);
      if (v.error && v.error.code !== 1) { escalate(v, st, 'Falló.'); continue; }
      if (v.readyState < 3 && !v.ended && !v.paused) { st.stall = (nt === st.lastT) ? st.stall + 1 : 0; if (st.stall >= 25) { st.stall = 0; stalled(v, st); } } else st.stall = 0;
      st.lastT = nt;
      var ad = v.webkitAudioDecodedByteCount, vd = v.webkitVideoDecodedByteCount;
      if (typeof ad === 'number' && ad === 0 && vd > 50000 && nt > 8 && !v.muted && v.volume > 0 && !v.paused) { st.noAud++; if (st.noAud >= 5) { st.noAud = 0; escalate(v, st, 'Sin audio.'); } } else st.noAud = 0;
    }
    showBtn(any);
  }
  function showBtn(any) {
    if (!btn) {
      btn = document.createElement('button'); btn.type = 'button';
      btn.style.cssText = 'position:fixed;top:12px;right:12px;z-index:2147483646;background:#111d;color:#fff;border:1px solid #fff4;border-radius:10px;padding:8px 12px;font:13px system-ui,sans-serif;cursor:pointer;display:none';
      btn.addEventListener('click', function () {
        var vids = document.querySelectorAll('video');
        for (var k = 0; k < vids.length; k++) { var st = S.get(vids[k]); if (st && st.orig) { setMode(vids[k], st, (st.lvl + 1) % 3, ''); break; } }
      });
      document.documentElement.appendChild(btn);
    }
    var vids = document.querySelectorAll('video'), cur = null;
    for (var k = 0; k < vids.length; k++) { var st = S.get(vids[k]); if (st && st.orig) cur = st; }
    btn.style.display = (any && cur && Date.now() - lastMove < 3500) ? 'block' : 'none';
    if (cur) btn.textContent = 'Reproductor: ' + NAMES[cur.lvl] + ' · cambiar';
  }
  ['mousemove', 'keydown', 'touchstart', 'click'].forEach(function (e) { document.addEventListener(e, function () { lastMove = Date.now(); }, true); });
  setInterval(tick, 1000);
})();

// Portal: el reproductor del IPTV rechazaba .mkv/.avi (canPlayType vacío en Electron) antes de pedir el video.
// Como Portal convierte esos formatos con ffmpeg, se declaran reproducibles.
(function () {
  try {
    var cp = HTMLMediaElement.prototype.canPlayType;
    HTMLMediaElement.prototype.canPlayType = function (t) {
      var r = cp.call(this, t);
      if (!r && /matroska|mkv|msvideo|avi|x-ms-wmv|x-flv|quicktime/i.test(String(t))) return 'maybe';
      return r;
    };
  } catch (e) {}
})();
