/*
 * Portal: catálogo IPTV guardado en el equipo / IPTV catalog kept on the device.
 *
 * La versión web de IPTVnator guarda el catálogo Xtream (categorías, canales, películas, series) solo en memoria,
 * así que lo vuelve a bajar entero cada vez que se abre ("Sincronizando cuenta"). Este archivo guarda esas
 * respuestas en IndexedDB la primera vez y las entrega desde ahí en las aperturas siguientes, al instante.
 * Una vez al día (o al tocar el botón de actualizar) se baja de nuevo en segundo plano, sin interrumpir,
 * y la versión nueva se usa en la siguiente apertura.
 *
 * Seguro por diseño: ante cualquier problema (sin IndexedDB, error, respuesta rara) no hace nada y la app
 * funciona como antes. Solo toca las peticiones GET /api/xtream de listas completas; todo lo demás pasa igual.
 */
(function () {
  'use strict';
  if (window.__portalCatalog) return;
  window.__portalCatalog = 1;

  var Base = window.XMLHttpRequest;
  var idb = null;
  try { idb = window.indexedDB; } catch (e) { idb = null; }
  if (!Base || !idb || !window.Promise || !window.Blob || !window.URL || !URL.createObjectURL) return;

  var ES = /^es\b/i.test(navigator.language || '');
  var T = ES ? {
    btn: 'Actualizar catálogo',
    saved: 'Catálogo guardado ',
    ago: function (s) { return 'hace ' + s; },
    now: 'recién',
    min: ' min', h: ' h', d: ' d',
    updating: 'Actualizando catálogo… ',
    updated: 'Catálogo actualizado.',
    reload: 'Mostrar ahora',
    failed: 'No se pudo actualizar el catálogo. Se sigue usando el guardado.',
    busy: 'Ya se está actualizando…'
  } : {
    btn: 'Refresh catalog',
    saved: 'Catalog saved ',
    ago: function (s) { return s + ' ago'; },
    now: 'just now',
    min: ' min', h: ' h', d: ' d',
    updating: 'Refreshing catalog… ',
    updated: 'Catalog refreshed.',
    reload: 'Show now',
    failed: 'Could not refresh the catalog. Still using the saved one.',
    busy: 'Already refreshing…'
  };

  var DB = 'portal-catalog';
  var HOUR = 3600e3, DAY = 24 * HOUR;
  var STALE = DAY;          // pasado esto se refresca solo, en segundo plano
  var DROP = 30 * DAY;      // lo que no se usa en 30 días se borra
  var LIST = /^(get_(live|vod|series)_categories|get_live_streams|get_vod_streams|get_series)$/;
  var SKIP_PARAMS = { targetId: 1, username: 1, password: 1, userAgent: 1, connectionTest: 1 };

  var targets = {};         // targetId -> URL del proveedor (lo registra la app en cada apertura)
  var session = {};         // clave -> { url, headers, t } de lo que esta apertura pidió
  var serveOk = false;      // se activa cuando la prueba de blob: funciona en este equipo
  var refreshing = false;

  function log(m) { try { console.log('[portal-catalog] ' + m); } catch (e) { } }

  // ---------- IndexedDB ----------
  var dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      var r;
      try { r = idb.open(DB, 1); } catch (e) { rej(e); return; }
      r.onupgradeneeded = function () {
        var d = r.result;
        if (!d.objectStoreNames.contains('data')) d.createObjectStore('data');   // clave -> texto
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');   // clave -> { t, used, size }
      };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
      r.onblocked = function () { rej(new Error('blocked')); };
    });
    dbp.catch(function () { dbp = null; });
    return dbp;
  }
  function req(store, mode, fn) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var tx = d.transaction(store, mode), s = tx.objectStore(store), out;
        var r = fn(s);
        if (r) r.onsuccess = function () { out = r.result; };
        tx.oncomplete = function () { res(out); };
        tx.onerror = tx.onabort = function () { rej(tx.error); };
      });
    });
  }
  function getMeta(k) { return req('meta', 'readonly', function (s) { return s.get(k); }); }
  function getData(k) { return req('data', 'readonly', function (s) { return s.get(k); }); }
  function put(k, text) {
    var now = Date.now();
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var tx = d.transaction(['data', 'meta'], 'readwrite');
        tx.objectStore('data').put(text, k);
        tx.objectStore('meta').put({ t: now, used: now, size: text.length }, k);
        tx.oncomplete = function () { res(now); };
        tx.onerror = tx.onabort = function () { rej(tx.error); };
      });
    });
  }
  function touch(k, m) {
    if (!m || Date.now() - (m.used || 0) < HOUR) return;
    m.used = Date.now();
    req('meta', 'readwrite', function (s) { return s.put(m, k); }).catch(function () { });
  }
  function cleanup() {
    var old = [], lim = Date.now() - DROP;
    db().then(function (d) {
      var tx = d.transaction('meta', 'readonly'), c = tx.objectStore('meta').openCursor();
      c.onsuccess = function () {
        var cur = c.result;
        if (!cur) return;
        if (!cur.value || (cur.value.used || 0) < lim) old.push(cur.key);
        cur.continue();
      };
      tx.oncomplete = function () {
        if (!old.length) return;
        var t2 = d.transaction(['data', 'meta'], 'readwrite');
        old.forEach(function (k) { t2.objectStore('data').delete(k); t2.objectStore('meta').delete(k); });
        log('borradas ' + old.length + ' entradas sin usar');
      };
    }).catch(function () { });
  }

  // ---------- Qué peticiones se guardan ----------
  function hash(s) {   // FNV-1a de 53 bits: solo para no guardar usuario/clave en texto en la clave
    var h1 = 0x811c9dc5, h2 = 0x01000193;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
      h2 = Math.imul(h2 ^ c, 2246822519) >>> 0;
    }
    return h2.toString(36) + h1.toString(36);
  }
  function apiUrl(u) {
    try {
      var x = new URL(u, location.href);
      if (x.origin === location.origin && x.pathname === '/api/xtream') return x;
    } catch (e) { }
    return null;
  }
  function keyOf(method, url) {
    if (String(method).toUpperCase() !== 'GET') return null;
    var x = apiUrl(url);
    if (!x) return null;
    var q = x.searchParams, action = q.get('action'), tid = q.get('targetId');
    if (!action || !LIST.test(action) || !tid || !targets[tid] || q.get('connectionTest')) return null;
    var rest = [];
    q.forEach(function (v, k) { if (!SKIP_PARAMS[k] && k !== 'action') rest.push(k + '=' + v); });
    rest.sort();
    var acct = hash(targets[tid] + '\n' + (q.get('username') || '') + '\n' + (q.get('password') || ''));
    return { key: acct + '|' + action + (rest.length ? '|' + rest.join('&') : ''), acct: acct, url: x.href };
  }
  // Solo respuestas buenas y con datos: { "action": "...", "payload": [ {…}, … ] } (las listas Xtream son arreglos).
  // Errores, listas vacías, respuestas cortadas o avisos de cuenta ({ user_info … }) nunca se guardan.
  function good(text) {
    if (typeof text !== 'string' || text.length < 20) return false;
    var head = text.slice(0, 400);
    return /^\s*\{\s*"action"\s*:\s*"[^"]*"\s*,\s*"payload"\s*:\s*\[\s*\{/.test(head) && !/"user_info"/.test(head) && /\]\s*\}\s*$/.test(text.slice(-20));
  }

  // ---------- Interceptar XMLHttpRequest ----------
  function hook(x) {
    var o = x.open, sh = x.setRequestHeader, sd = x.send, ab = x.abort;
    var w = null;          // petición guardable en curso
    var pt = false;        // POST /api/provider-targets en curso
    x.open = function (method, url) {
      w = null; pt = false;
      try {
        if (String(method).toUpperCase() === 'POST') {
          var u = new URL(url, location.href);
          pt = u.origin === location.origin && u.pathname === '/api/provider-targets';
        } else {
          w = keyOf(method, url);
        }
      } catch (e) { w = null; }
      if (!w) return o.apply(x, arguments);
      w.args = Array.prototype.slice.call(arguments);
      w.hdr = [];
      w.state = 'held';    // la apertura real se hace en send(), tras mirar el catálogo guardado
    };
    x.setRequestHeader = function (k, v) {
      if (w && w.state === 'held') { w.hdr.push([k, v]); return; }
      return sh.apply(x, arguments);
    };
    x.abort = function () {
      if (w && (w.state === 'held' || w.state === 'lookup')) { w.state = 'aborted'; return; }
      return ab.apply(x, arguments);
    };
    x.send = function (body) {
      if (pt) watchTarget(x, body);
      if (!w) return sd.apply(x, arguments);
      var me = w;
      me.state = 'lookup';
      // Si el almacenamiento del equipo no contesta a tiempo, se pide a la red como siempre.
      function within(pr, ms) { return Promise.race([pr, new Promise(function (res) { setTimeout(function () { res(null); }, ms); })]); }
      var hit = !serveOk ? Promise.resolve(null) : within(getMeta(me.key), 5000).then(function (m) {
        if (!m) return null;
        return within(getData(me.key), 60000).then(function (text) { return good(text) ? { m: m, text: text } : null; });
      });
      hit.catch(function () { return null; }).then(function (h) {
        if (me.state === 'aborted' || w !== me) return;
        me.state = 'sent';
        var real = function () {
          o.apply(x, me.args);
          me.hdr.forEach(function (p) { try { sh.call(x, p[0], p[1]); } catch (e) { } });
        };
        if (h) {
          var blob = URL.createObjectURL(new Blob([h.text], { type: 'application/json' }));
          var args = me.args.slice(); args[1] = blob;
          o.apply(x, args);
          try { Object.defineProperty(x, 'responseURL', { configurable: true, get: function () { return me.url; } }); } catch (e) { }
          x.addEventListener('loadend', function () { setTimeout(function () { URL.revokeObjectURL(blob); }, 0); });
          session[me.key] = { url: me.url, headers: me.hdr, t: h.m.t, acct: me.acct };
          touch(me.key, h.m);
          log('desde el equipo: ' + me.key.split('|').slice(1).join(' ') + ' (' + Math.round(h.text.length / 1024) + ' KB)');
          sd.call(x, null);
          return;
        }
        real();
        x.addEventListener('load', function () {
          try {
            if (x.status !== 200) return;
            var rt = x.responseType;
            var text = rt === '' || rt === 'text' ? x.responseText : null;
            if (!good(text)) return;
            put(me.key, text).then(function (t) {
              session[me.key] = { url: me.url, headers: me.hdr, t: t, acct: me.acct };
              ui();
            }).catch(function (e) { log('no se pudo guardar: ' + (e && e.name)); });
          } catch (e) { }
        });
        sd.call(x, body);
      });
    };
  }
  function watchTarget(x, body) {
    var url = null;
    try { url = JSON.parse(body).url; } catch (e) { }
    if (typeof url !== 'string') return;
    x.addEventListener('load', function () {
      try {
        if (x.status !== 200) return;
        var r = JSON.parse(x.responseText);
        if (r && typeof r.targetId === 'string') targets[r.targetId] = url.trim();
      } catch (e) { }
    });
  }

  function PortalXHR(a) {
    var x = new Base(a);
    try { hook(x); } catch (e) { }
    return x;
  }
  PortalXHR.prototype = Base.prototype;
  ['UNSENT', 'OPENED', 'HEADERS_RECEIVED', 'LOADING', 'DONE'].forEach(function (k, i) {
    try { PortalXHR[k] = i; } catch (e) { }
  });
  window.XMLHttpRequest = PortalXHR;

  // Prueba de que este equipo puede leer un blob: con XMLHttpRequest antes de usarlo de verdad.
  (function probe() {
    try {
      var text = '{"action":"probe","payload":[{"ok":1}]}';
      var u = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      var p = new Base();
      p.open('GET', u);
      p.responseType = 'text';
      p.onload = function () { serveOk = p.status === 200 && p.responseText === text; URL.revokeObjectURL(u); if (!serveOk) log('blob: no disponible, sin caché'); };
      p.onerror = function () { serveOk = false; URL.revokeObjectURL(u); log('blob: falló, sin caché'); };
      p.send();
    } catch (e) { serveOk = false; }
  })();

  // ---------- Actualizar en segundo plano ----------
  function playing() {
    var v = document.querySelectorAll('video');
    for (var i = 0; i < v.length; i++) if (!v[i].paused && !v[i].ended && v[i].readyState > 1) return true;
    return false;
  }
  function fetchOne(k, s) {
    return new Promise(function (res) {
      var r = new Base(), done = false, tick = null;
      function end(ok) { if (done) return; done = true; clearInterval(tick); res(ok); }
      try {
        r.open('GET', s.url);
        (s.headers || []).forEach(function (p) { try { r.setRequestHeader(p[0], p[1]); } catch (e) { } });
        r.responseType = 'text';
        r.timeout = 10 * 60e3;
        r.onload = function () {
          var text = r.status === 200 ? r.responseText : null;
          if (!good(text)) { end(false); return; }
          put(k, text).then(function (t) { s.t = t; end(true); }, function () { end(false); });
        };
        r.onerror = r.ontimeout = r.onabort = function () { end(false); };
        r.send();
        if (!s.manual) tick = setInterval(function () { if (playing() || document.hidden) { try { r.abort(); } catch (e) { } end(false); } }, 2000);
      } catch (e) { end(false); }
    });
  }
  function refresh(keys, manual, progress) {
    if (refreshing) return Promise.resolve(null);
    refreshing = true;
    var ok = 0, i = 0;
    function next() {
      if (i >= keys.length) return Promise.resolve();
      var k = keys[i++], s = session[k];
      if (!s) return next();
      if (!manual && (playing() || document.hidden)) return Promise.resolve();
      if (progress) progress(i, keys.length);
      s.manual = manual;
      return fetchOne(k, s).then(function (good1) { if (good1) ok++; return next(); });
    }
    return next().then(function () { refreshing = false; ui(); return { ok: ok, total: keys.length }; },
      function () { refreshing = false; return { ok: ok, total: keys.length }; });
  }
  function autoRefresh() {
    var now = Date.now();
    var stale = Object.keys(session).filter(function (k) { return now - (session[k].t || 0) > STALE; });
    if (!stale.length || refreshing) return;
    if (navigator.connection && navigator.connection.saveData) return;
    log('actualizando en segundo plano: ' + stale.length);
    refresh(stale, false, null).then(function (r) { if (r) log('segundo plano: ' + r.ok + '/' + r.total); });
  }
  setTimeout(function loop() {
    try { if (!document.hidden && !playing()) autoRefresh(); } catch (e) { }
    setTimeout(loop, 10 * 60e3);
  }, 60e3);
  setTimeout(cleanup, 30e3);

  // ---------- Botón y avisos ----------
  var btn = null, toast = null, toastTimer = null;
  function css() {
    var s = document.createElement('style');
    s.textContent =
      '#portal-cat-btn{width:40px;height:40px;border-radius:20px;border:0;margin:0 4px 0 0;flex:none;' +
      'background:transparent;color:inherit;opacity:.8;cursor:pointer;display:none;align-items:center;justify-content:center;padding:0}' +
      '#portal-cat-btn:hover,#portal-cat-btn:focus{opacity:1;background:rgba(127,127,127,.18);outline:none}' +
      '#portal-cat-btn:focus-visible{box-shadow:0 0 0 3px #4f8cff}' +
      '#portal-cat-btn svg{width:22px;height:22px;fill:currentColor}' +
      '#portal-cat-btn.spin svg{animation:portalcatspin 1.2s linear infinite}' +
      '@keyframes portalcatspin{to{transform:rotate(360deg)}}' +
      '#portal-cat-toast{position:fixed;z-index:9001;left:50%;bottom:24px;transform:translateX(-50%);max-width:min(560px,90vw);' +
      'background:rgba(28,28,30,.94);color:#fff;border-radius:12px;padding:10px 14px;font:14px/1.35 system-ui,sans-serif;' +
      'box-shadow:0 6px 24px rgba(0,0,0,.35);display:flex;gap:12px;align-items:center}' +
      '#portal-cat-toast button{background:#4f8cff;color:#fff;border:0;border-radius:8px;padding:7px 12px;font:600 14px system-ui,sans-serif;cursor:pointer}' +
      '#portal-cat-toast button:focus{outline:3px solid #fff}';
    (document.head || document.documentElement).appendChild(s);
  }
  function ageText(t) {
    var d = Date.now() - t;
    if (d < 2 * 60e3) return T.now;
    if (d < HOUR) return T.ago(Math.round(d / 60e3) + T.min);
    if (d < 2 * DAY) return T.ago(Math.round(d / HOUR) + T.h);
    return T.ago(Math.round(d / DAY) + T.d);
  }
  function showToast(msg, action, ms) {
    if (!toast) { toast = document.createElement('div'); toast.id = 'portal-cat-toast'; toast.setAttribute('role', 'status'); document.body.appendChild(toast); }
    toast.textContent = '';
    var span = document.createElement('span'); span.textContent = msg; toast.appendChild(span);
    if (action) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = action.label;
      b.addEventListener('click', action.run); toast.appendChild(b);
      setTimeout(function () { try { b.focus(); } catch (e) { } }, 50);
    }
    toast.style.display = 'flex';
    clearTimeout(toastTimer);
    if (ms) toastTimer = setTimeout(function () { if (toast) toast.style.display = 'none'; }, ms);
  }
  function onXtream() { return /^\/workspace\/xtreams\//.test(location.pathname); }
  function ui() {
    try {
      if (!document.body) return;
      var keys = Object.keys(session);
      if (!btn) {
        css();
        btn = document.createElement('button');
        btn.id = 'portal-cat-btn'; btn.type = 'button'; btn.tabIndex = 0;
        btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.65 6.35A7.96 7.96 0 0 0 12 4a8 8 0 1 0 7.73 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/></svg>';
        btn.addEventListener('click', manualRefresh);
      }
      // Va en la barra de arriba, junto al botón "+" de la app; si la barra cambia, se vuelve a poner.
      var bar = document.querySelector('.header-actions--global');
      if (bar && btn.parentNode !== bar) bar.insertBefore(btn, bar.firstChild);
      var show = !!bar && onXtream() && keys.length > 0;
      btn.style.display = show ? 'flex' : 'none';
      if (!show) return;
      var oldest = Math.min.apply(null, keys.map(function (k) { return session[k].t || Date.now(); }));
      var label = T.btn + ' · ' + T.saved + ageText(oldest);
      btn.title = label; btn.setAttribute('aria-label', label);
      btn.classList.toggle('spin', refreshing);
    } catch (e) { }
  }
  function manualRefresh() {
    if (refreshing) { showToast(T.busy, null, 2500); return; }
    var keys = Object.keys(session);
    if (!keys.length) return;
    refresh(keys, true, function (i, n) { ui(); showToast(T.updating + i + '/' + n, null, 0); }).then(function (r) {
      ui();
      if (!r || !r.ok) { showToast(T.failed, null, 6000); return; }
      showToast(T.updated, { label: T.reload, run: function () { location.reload(); } }, 15000);
    });
  }
  setInterval(ui, 1500);
})();
