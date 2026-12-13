/*
 * IPTV en Portal (iPhone): le da a IPTVnator (MIT) el "backend" que su versión web espera (/api/*), sin servidor externo.
 * Es un port a JavaScript de las mismas rutas que usan las versiones de Android y escritorio de Portal
 * (provider-targets, parse, xtream, stalker). Las peticiones a los proveedores las hace el servidor local de la app
 * (POST /__fetch) y los trozos de video pasan por GET /__proxy?u=… (así los proveedores sin CORS funcionan).
 */
(function () {
  'use strict';
  if (window.__portalIptvShim) return;
  window.__portalIptvShim = true;
  var ORIGIN = location.origin;
  var targets = Object.create(null);

  // ---------- utilidades ----------
  function sha256(str) {
    var K = [], H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var p = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97, 101, 103, 107, 109, 113, 127, 131, 137, 139, 149, 151, 157, 163, 167, 173, 179, 181, 191, 193, 197, 199, 211, 223, 227, 229, 233, 239, 241, 251];
    for (var i = 0; i < 64; i++) { var c = p[i % 54]; K[i] = i < 54 ? Math.floor(Math.pow(c, 1 / 3) % 1 * 4294967296) : 0; }
    // constantes reales (se calculan para los primeros 64 primos)
    var primes = [], n = 2; while (primes.length < 64) { var ok = true; for (var j = 0; j < primes.length; j++) if (n % primes[j] === 0) { ok = false; break; } if (ok) primes.push(n); n++; }
    for (i = 0; i < 64; i++) K[i] = Math.floor(Math.pow(primes[i], 1 / 3) % 1 * 4294967296);
    for (i = 0; i < 8; i++) H[i] = Math.floor(Math.pow(primes[i], 1 / 2) % 1 * 4294967296);
    var bytes = unescape(encodeURIComponent(str)).split('').map(function (ch) { return ch.charCodeAt(0); });
    var bitLen = bytes.length * 8;
    bytes.push(0x80); while (bytes.length % 64 !== 56) bytes.push(0);
    for (i = 7; i >= 0; i--) bytes.push(i >= 4 ? 0 : (bitLen >>> (i * 8)) & 0xff);
    var rotr = function (x, k) { return (x >>> k) | (x << (32 - k)); };
    for (var off = 0; off < bytes.length; off += 64) {
      var w = [];
      for (i = 0; i < 16; i++) w[i] = (bytes[off + 4 * i] << 24) | (bytes[off + 4 * i + 1] << 16) | (bytes[off + 4 * i + 2] << 8) | bytes[off + 4 * i + 3];
      for (i = 16; i < 64; i++) {
        var s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], cc = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (i = 0; i < 64; i++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25), ch = (e & f) ^ (~e & g), t1 = (h + S1 + ch + K[i] + w[i]) | 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22), mj = (a & b) ^ (a & cc) ^ (b & cc), t2 = (S0 + mj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = cc; cc = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + cc) | 0; H[3] = (H[3] + d) | 0; H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    return H.map(function (x) { return ('00000000' + (x >>> 0).toString(16)).slice(-8); }).join('');
  }
  function enc(v) { return encodeURIComponent(v); }
  function firstValues(sp) { var o = {}; sp.forEach(function (v, k) { if (!(k in o)) { var t = String(v).trim(); if (t) o[k] = t; } }); return o; }
  function err(message, status) { return { message: message, status: status }; }
  function json(status, body) { return { status: status, body: JSON.stringify(body), type: 'application/json; charset=utf-8' }; }
  function guid() { var a = '0123456789abcdefghijklmnopqrstuvwxyz', s = '', n = 10 + Math.floor(Math.random() * 2); for (var i = 0; i < n; i++) s += a[Math.floor(Math.random() * 36)]; return s; }

  // ---------- servidor local de la app ----------
  function provider(url, headers, timeout) {
    return window.fetch(ORIGIN + '/__fetch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: url, method: 'GET', headers: headers || {}, timeout: timeout || 30000 }), __portalRaw: true })
      .then(function (r) { return r.json(); })
      .then(function (r) {
        if (r.error) { var e = new Error(r.error.message || 'network'); e.code = r.error.code || null; e.network = true; throw e; }
        if (r.status >= 400) { var h = new Error('HTTP ' + r.status); h.status = r.status; h.statusText = r.statusText || 'Bad Gateway'; throw h; }
        return r.body;
      });
  }

  // ---------- URLs (port de PortalUrls) ----------
  function origin(u) { return u.protocol + '//' + u.host; }
  function normalizeXtreamServerUrl(value) {
    var t = (value || '').trim(); if (!t) throw new Error('Xtream URL is required');
    var u = new URL(t);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Only http and https Xtream URLs are supported');
    if (u.username || u.password) throw new Error('URL credentials are not supported');
    var path = u.pathname.replace(/\/+$/, '').replace(/\/(?:get|player_api|panel_api)\.php$/i, '');
    return origin(u) + path;
  }
  function withQuery(url, params) {
    var s = url, first = url.indexOf('?') < 0;
    Object.keys(params).forEach(function (k) { s += (first ? '?' : '&') + enc(k) + '=' + enc(params[k]); first = false; });
    return s;
  }
  function encodeStalkerCmdValue(v) {
    var out = '';
    for (var ch of v) {
      var cp = ch.codePointAt(0);
      if (cp < 128 && /^[A-Za-z0-9\-_.~!*()\/:?@$,+=\[\]%]$/.test(ch)) out += ch;
      else { var b = unescape(encodeURIComponent(ch)); for (var i = 0; i < b.length; i++) out += '%' + ('0' + b.charCodeAt(i).toString(16)).slice(-2).toUpperCase(); }
    }
    return out;
  }
  function buildStalkerRequestUrl(portalUrl, params) {
    var u = new URL(portalUrl), q = [];
    Object.keys(params).forEach(function (k) { q.push(k === 'cmd' ? 'cmd=' + encodeStalkerCmdValue(params[k]) : k + '=' + enc(params[k])); });
    if (!params.JsHttpRequest) q.push('JsHttpRequest=1-xml');
    return origin(u) + (u.pathname || '/') + '?' + q.join('&');
  }

  // ---------- Stalker (port de StalkerIdentity) ----------
  var MAG = 'Mozilla/5.0 (QtEmbedded; U; Linux; C) AppleWebKit/533.3 (KHTML, like Gecko) MAG250';
  function stalkerIdentity(mac, params, token, serial) {
    var sn = (serial || '').trim(); if (!sn || sn.toUpperCase() === 'BEDACD4569BAF') sn = null;
    var rp = Object.assign({}, params);
    if (rp.type === 'stb' && rp.action === 'get_profile') {
      if (sn) rp.sn = sn; else delete rp.sn;
      if (rp.metrics != null) { try { var m = JSON.parse(rp.metrics); if (m && typeof m === 'object' && !Array.isArray(m)) { if (sn) m.sn = sn; else delete m.sn; rp.metrics = JSON.stringify(m); } else { var n = {}; if (sn) n.sn = sn; rp.metrics = JSON.stringify(n); } } catch (e) { } }
    } else delete rp.sn;
    var cookie = 'mac=' + (mac || '') + '; stb_lang=en_US@rg=dezzzz; timezone=Europe/Berlin';
    if (sn) { var c = (sn.toLowerCase().replace(/[^a-f0-9]/g, '') + 'e030245495acd6ebfc1').slice(0, 32); while (c.length < 32) c += '0'; cookie += '; __cfduid=' + c; }
    var headers = { 'Cookie': cookie, 'User-Agent': MAG, 'X-User-Agent': MAG, 'Accept': '*/*', 'Connection': 'keep-alive', 'Accept-Language': 'en-US,en;q=0.9' };
    if (sn) headers.SN = sn;
    if (token) headers.Authorization = 'Bearer ' + token;
    return { params: rp, headers: headers };
  }

  function payloadOf(body) {
    if (body == null) return '';
    var t = String(body).trim(); if (t.charCodeAt(0) === 0xFEFF) t = t.slice(1).trim();
    if (/^(\{|\[|"|null$|true$|false$|-?\d)/.test(t)) { try { return JSON.parse(t); } catch (e) { return body; } }
    return body;
  }

  function providerError(e) {
    if (e.status) return err(e.statusText || 'Bad Gateway', e.status);
    var b = err(e.code ? 'Bad Gateway (' + e.code + ')' : 'Bad Gateway', 502); if (e.code) b.code = e.code; return b;
  }
  function connectionFailure(e) {
    if (e.status) return { kind: 'http', status: e.status, canTryHttp: false };
    var code = e.code || ''; if (!code) return { kind: 'unknown', canTryHttp: false };
    var tls = /CERT|TLS|SSL|CRL/.test(code) || code === 'EPROTO' || code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE';
    return { kind: tls ? 'tls' : 'connection', canTryHttp: code === 'ECONNREFUSED' || code === 'ERR_SSL_WRONG_VERSION_NUMBER' };
  }

  // ---------- rutas /api ----------
  function target(q) {
    if (!q.targetId) return { res: json(400, err('Missing targetId', 400)) };
    var u = targets[q.targetId]; if (!u) return { res: json(404, err('Provider target not found', 404)) };
    return { url: u };
  }
  function lastSegment(v) { var s = v.substring(v.lastIndexOf('/') + 1).trim(); return s || 'Playlist without title'; }

  function route(method, path, q, body) {
    if (method === 'OPTIONS') return Promise.resolve({ status: 200, body: '', type: 'text/plain' });
    if (method === 'GET' && (path === '/' || path === '/health')) return Promise.resolve(json(200, { status: 'ok', service: 'portal-iptv-backend' }));
    if (method === 'GET' && path === '/config.js') return Promise.resolve({ status: 200, type: 'application/javascript', body: 'window.__IPTVNATOR_CONFIG__ = {"BACKEND_URL":"/api"};' });
    if (method === 'POST' && path === '/provider-targets') {
      var raw = null; try { var p = JSON.parse(body || '{}'); raw = p && typeof p.url === 'string' ? p.url : null; } catch (e) { }
      if (!raw || !raw.trim()) return Promise.resolve(json(400, err('Missing url', 400)));
      var u; try { u = new URL(raw.trim().replace(/ /g, '%20')); } catch (e) { return Promise.resolve(json(400, err('Provider URL is not valid', 400))); }
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return Promise.resolve(json(400, err('Only http and https provider URLs are supported', 400)));
      var id = sha256(u.href); targets[id] = u.href; return Promise.resolve(json(200, { targetId: id }));
    }
    if (method === 'POST' && path === '/connectivity-guard/reset') return Promise.resolve(json(200, { reset: false }));
    if (method === 'POST' && path === '/parse/cancel') return Promise.resolve({ status: 204, body: '', type: 'application/json' });
    if (method === 'GET' && path === '/parse-xml') return Promise.resolve(json(501, err('EPG (XMLTV) is not available in this build', 501)));
    if (method === 'GET' && path === '/parse') return parse(q);
    if (method === 'GET' && path === '/xtream') return xtream(q);
    if (method === 'GET' && path === '/stalker') return stalker(q);
    return Promise.resolve(json(404, err('Not found', 404)));
  }

  function parse(q) {
    var t = target(q); if (t.res) return Promise.resolve(t.res);
    var headers = {}; if (q.userAgent) headers['User-Agent'] = q.userAgent;
    return provider(t.url, headers, q.background === '1' ? 30000 : 120000).then(function (text) {
      var parsed;
      try { parsed = window.__portalM3u.parse(text); } catch (e) { return json(500, err('Error, something went wrong', 500)); }
      if (!parsed || !parsed.header) return json(500, err('Error, something went wrong', 500));
      parsed.items.forEach(function (it) { it.id = guid(); });
      var title = lastSegment(t.url), id = guid(), now = new Date().toISOString();
      var rec = { id: id, _id: id, filename: title, title: title, playlist: { header: parsed.header, items: parsed.items }, count: parsed.items.length, importDate: now, lastUsage: now, favorites: [], autoRefresh: false, url: t.url };
      if (q.userAgent) rec.userAgent = q.userAgent;
      return json(200, rec);
    }, function (e) {
      if (e.status) return json(e.status, err(e.statusText, e.status));
      var b = err(e.code ? 'Error, something went wrong (' + e.code + ')' : 'Error, something went wrong', 500); if (e.code) b.code = e.code; return json(500, b);
    });
  }
  function xtream(q) {
    var t = target(q); if (t.res) return Promise.resolve(t.res);
    var test = q.connectionTest === 'true', url;
    try {
      var params = {}; Object.keys(q).forEach(function (k) { if (k !== 'targetId' && k !== 'connectionTest' && k !== 'userAgent') params[k] = q[k]; });
      url = withQuery(normalizeXtreamServerUrl(t.url).replace(/\/+$/, '') + '/player_api.php', params);
    } catch (e) { return Promise.resolve(json(200, test ? { connectionFailure: { kind: 'unknown', canTryHttp: false } } : err('Bad Gateway', 502))); }
    var headers = {}; if (q.userAgent) headers['User-Agent'] = q.userAgent;
    return provider(url, headers, 30000).then(function (body) { return json(200, { action: q.action, payload: payloadOf(body) }); },
      function (e) { return json(200, test ? { connectionFailure: connectionFailure(e) } : providerError(e)); });
  }
  function stalker(q) {
    var t = target(q); if (t.res) return Promise.resolve(t.res);
    var url, id;
    try {
      var params = {}; Object.keys(q).forEach(function (k) { if (['targetId', 'macAddress', 'token', 'serialNumber', 'skipConnectionGuard'].indexOf(k) < 0) params[k] = q[k]; });
      if (params.action === 'handshake' && q.token) params.token = q.token;
      id = stalkerIdentity(q.macAddress || '', params, q.token, q.serialNumber);
      if (!q.macAddress) delete id.headers.Cookie;
      url = buildStalkerRequestUrl(t.url, id.params);
    } catch (e) { return Promise.resolve(json(200, err('Bad Gateway', 502))); }
    return provider(url, id.headers, id.params.action === 'create_link' ? 30000 : 15000).then(function (body) { return json(200, { action: q.action, payload: payloadOf(body) }); },
      function (e) { return json(200, providerError(e)); });
  }

  // ---------- XMLHttpRequest y fetch ----------
  function apiPath(u) {
    try { var x = new URL(u, location.href); if (x.origin === ORIGIN && (x.pathname === '/api' || x.pathname.indexOf('/api/') === 0)) return x; } catch (e) { }
    return null;
  }
  function foreign(u) { try { var x = new URL(u, location.href); return (x.protocol === 'http:' || x.protocol === 'https:') && x.origin !== ORIGIN ? x : null; } catch (e) { return null; } }
  function unproxy(u) { var pre = ORIGIN + '/__proxy?u='; return u && u.indexOf(pre) === 0 ? decodeURIComponent(u.slice(pre.length).split('&')[0]) : u; }
  function proxied(u) { return ORIGIN + '/__proxy?u=' + enc(new URL(u, location.href).href); }

  var RealXHR = window.XMLHttpRequest;
  function PXHR() {
    var x = new RealXHR(), api = null, mode = null, state = { readyState: 0, status: 0, statusText: '', responseText: '', response: null, headers: '', url: '' }, listeners = {}, reqHeaders = {}, rt = '';
    var self = this;
    function fire(type) { var ev = new Event(type); if (typeof self['on' + type] === 'function') try { self['on' + type].call(self, ev); } catch (e) { } (listeners[type] || []).slice().forEach(function (f) { try { f.call(self, ev); } catch (e) { } }); }
    function done(r) {
      state.status = r.status; state.statusText = r.status === 200 ? 'OK' : ''; state.responseText = r.body || ''; state.headers = 'content-type: ' + (r.type || 'application/json') + '\r\n'; state.url = api.href;
      var resp = state.responseText;
      if (rt === 'json') { try { resp = JSON.parse(resp); } catch (e) { resp = null; } } else if (rt === 'arraybuffer') { resp = new TextEncoder().encode(resp).buffer; } else if (rt === 'blob') { resp = new Blob([resp]); }
      state.response = resp; state.readyState = 2; fire('readystatechange'); state.readyState = 3; fire('readystatechange'); state.readyState = 4; fire('readystatechange'); fire('load'); fire('loadend');
    }
    Object.defineProperties(this, {
      readyState: { get: function () { return mode === 'api' ? state.readyState : x.readyState; } },
      status: { get: function () { return mode === 'api' ? state.status : x.status; } },
      statusText: { get: function () { return mode === 'api' ? state.statusText : x.statusText; } },
      responseText: { get: function () { return mode === 'api' ? state.responseText : x.responseText; } },
      response: { get: function () { return mode === 'api' ? state.response : x.response; } },
      responseURL: { get: function () { return mode === 'api' ? state.url : unproxy(x.responseURL); } },
      responseType: { get: function () { return mode === 'api' ? rt : x.responseType; }, set: function (v) { rt = v; x.responseType = v; } },
      timeout: { get: function () { return x.timeout; }, set: function (v) { x.timeout = v; } },
      withCredentials: { get: function () { return x.withCredentials; }, set: function (v) { x.withCredentials = v; } },
      upload: { get: function () { return x.upload; } }
    });
    this.open = function (method, url, async, user, pass) {
      var a = apiPath(url);
      if (a) { mode = 'api'; api = a; state.method = method; state.readyState = 1; return; }
      mode = 'real';
      var f = foreign(url); if (f) url = proxied(url);
      x.open(method, url, async !== false, user, pass);
    };
    this.setRequestHeader = function (k, v) { if (mode === 'api') reqHeaders[k] = v; else x.setRequestHeader(k, v); };
    this.send = function (body) {
      if (mode !== 'api') return x.send(body);
      var sp = {}; api.searchParams.forEach(function (v, k) { if (!(k in sp)) sp[k] = v; });
      var q = {}; Object.keys(sp).forEach(function (k) { var t = String(sp[k]).trim(); if (t) q[k] = t; });
      var sp2 = new URLSearchParams(api.search); q = firstValues(sp2);
      route(String(state.method).toUpperCase(), api.pathname.replace(/^\/api/, '') || '/', q, typeof body === 'string' ? body : null).then(done, function () { done({ status: 500, body: JSON.stringify(err('Internal error', 500)) }); });
    };
    this.abort = function () { if (mode === 'api') { state.readyState = 0; fire('abort'); } else x.abort(); };
    this.getAllResponseHeaders = function () { return mode === 'api' ? state.headers : x.getAllResponseHeaders(); };
    this.getResponseHeader = function (n) { if (mode !== 'api') return x.getResponseHeader(n); var m = new RegExp('^' + n + ': (.*)$', 'im').exec(state.headers); return m ? m[1] : null; };
    this.overrideMimeType = function (m) { if (mode !== 'api') x.overrideMimeType(m); };
    this.addEventListener = function (type, fn) {
      (listeners[type] = listeners[type] || []).push(fn);
      // eventos del XHR real (red) reenviados a esta envoltura
      if (!x.__fw) x.__fw = {};
      if (!x.__fw[type]) { x.__fw[type] = 1; x.addEventListener(type, function (ev) { if (mode === 'api') return; var e2 = new ProgressEvent(type, { lengthComputable: ev.lengthComputable, loaded: ev.loaded, total: ev.total }); (listeners[type] || []).slice().forEach(function (f) { try { f.call(self, e2); } catch (e) { } }); if (typeof self['on' + type] === 'function') try { self['on' + type].call(self, e2); } catch (e) { } }); }
    };
    this.removeEventListener = function (type, fn) { listeners[type] = (listeners[type] || []).filter(function (f) { return f !== fn; }); };
    this.dispatchEvent = function (ev) { return x.dispatchEvent(ev); };
    ['onreadystatechange', 'onload', 'onerror', 'onabort', 'ontimeout', 'onloadend', 'onloadstart', 'onprogress'].forEach(function (n) {
      var type = n.slice(2), cb = null;
      Object.defineProperty(self, n, { get: function () { return cb; }, set: function (f) { cb = f; if (f && (!x.__fw || !x.__fw[type])) { self.addEventListener(type, function () { }); } } });
    });
  }
  PXHR.UNSENT = 0; PXHR.OPENED = 1; PXHR.HEADERS_RECEIVED = 2; PXHR.LOADING = 3; PXHR.DONE = 4;
  window.XMLHttpRequest = PXHR;

  var realFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    if (init && init.__portalRaw) { var i2 = Object.assign({}, init); delete i2.__portalRaw; return realFetch(input, i2); }
    var url = typeof input === 'string' ? input : (input && input.url) || String(input);
    var a = apiPath(url);
    if (a) {
      var method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      var body = init && typeof init.body === 'string' ? init.body : null;
      var q = firstValues(new URLSearchParams(a.search));
      return route(method, a.pathname.replace(/^\/api/, '') || '/', q, body).then(function (r) { return new Response(r.status === 204 ? null : r.body, { status: r.status, headers: { 'Content-Type': r.type || 'application/json' } }); });
    }
    if (foreign(url)) {
      var u2 = proxied(url);
      var back = (typeof input === 'string' || input instanceof URL) ? realFetch(u2, init) : realFetch(new Request(u2, input), init);
      return back.then(function (r) { try { Object.defineProperty(r, 'url', { value: new URL(url, location.href).href }); } catch (e) { } return r; });
    }
    return realFetch(input, init);
  };
})();
