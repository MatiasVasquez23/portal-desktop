// Portal: las playlists y ajustes de IPTV son iguales en todos los aparatos del dueño.
// El aparato dueño (con su código) sube los cambios; los demás los reciben solos.
(function () {
  'use strict';
  var API = 'https://arnkorlffgghzwfqegts.supabase.co/functions/v1/portal-iptv';
  function ck(n) { var m = document.cookie.match(new RegExp('(?:^|; )' + n + '=([^;]*)')); return m ? decodeURIComponent(m[1]) : ''; }
  var owner = ck('portal_owner'); API = ck('portal_sync_api') || API;
  var STATE = 'portal.sync.state', DBS = /^(iptvnator|ngStorage)$/, SKIP = /^(portal\.sync|workspace-last-restorable-route|volume|playlist-switcher:|xtream-(collection-items|recent-items|playback-positions)|.*(position|recent|history|progress|last-|lastplayed|resume|cache|epg).*)/i;
  var busy = false;
  // Aviso breve en pantalla: así se ve qué hace la sincronización (nada queda en silencio).
  function note(text) {
    try {
      var d = document.getElementById('portal-sync-note');
      if (!d) { d = document.createElement('div'); d.id = 'portal-sync-note'; d.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483647;background:#111c;color:#fff;font:14px system-ui,sans-serif;padding:10px 16px;border-radius:10px;max-width:90vw;text-align:center;pointer-events:none'; (document.body || document.documentElement).appendChild(d); }
      d.textContent = text; d.style.display = 'block'; clearTimeout(d._t); d._t = setTimeout(function () { d.style.display = 'none'; }, 6000);
    } catch (e) {}
  }

  function readState() { try { return JSON.parse(localStorage.getItem(STATE)) || { v: 0, h: '' }; } catch (e) { return { v: 0, h: '' }; } }
  function writeState(s) { try { localStorage.setItem(STATE, JSON.stringify(s)); } catch (e) {} }
  function hash(s) { var h1 = 0xdeadbeef, h2 = 0x41c6ce57; for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (h2 >>> 0).toString(16) + (h1 >>> 0).toString(16); }

  // Valores de IndexedDB a texto y de vuelta (fechas y binarios incluidos).
  function b64(buf) { var b = new Uint8Array(buf), s = ''; for (var i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return btoa(s); }
  function unb64(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function enc(v) {
    if (v === undefined) return { $u: 1 };
    if (v === null || typeof v !== 'object') return v;
    if (v instanceof Date) return { $d: v.getTime() };
    if (v instanceof ArrayBuffer) return { $b: b64(v) };
    if (ArrayBuffer.isView(v)) return { $b: b64(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)), $t: v.constructor.name };
    if (Array.isArray(v)) return v.map(enc);
    var o = {}; for (var k in v) o[k] = enc(v[k]); return o;
  }
  function dec(v) {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(dec);
    if ('$u' in v) return undefined;
    if ('$d' in v) return new Date(v.$d);
    if ('$b' in v) { var u = unb64(v.$b); return v.$t && self[v.$t] && v.$t !== 'Uint8Array' ? new self[v.$t](u.buffer) : (v.$t ? u : u.buffer); }
    var o = {}; for (var k in v) o[k] = dec(v[k]); return o;
  }
  function req(r) { return new Promise(function (ok, no) { r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); }; }); }
  function openDb(name, ver) { return new Promise(function (ok, no) { var r = ver ? indexedDB.open(name, ver) : indexedDB.open(name); r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); }; r.onblocked = function () { no(new Error('bloqueada')); }; }); }

  async function names() { return (await indexedDB.databases()).map(function (d) { return d.name; }).filter(function (n) { return DBS.test(n); }); }

  async function snapshot() {
    var out = { ls: {}, idb: {} }, i;
    for (i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (!SKIP.test(k)) out.ls[k] = localStorage.getItem(k); }
    var list = await names();
    for (var n = 0; n < list.length; n++) {
      var db = await openDb(list[n]), d = { stores: {} };
      for (var s = 0; s < db.objectStoreNames.length; s++) {
        var sn = db.objectStoreNames[s], st = db.transaction(sn).objectStore(sn);
        var rows = await req(st.getAll()), keys = await req(st.getAllKeys());
        d.stores[sn] = { rows: rows.map(function (r, j) { return { k: enc(keys[j]), v: enc(r) }; }), kp: st.keyPath };
      }
      db.close(); out.idb[list[n]] = d;
    }
    return out;
  }
  function count(snap) { var p = snap.idb.iptvnator && snap.idb.iptvnator.stores.playlists; return p ? p.rows.length : 0; }

  async function pack(text) {
    if (typeof CompressionStream === 'function') {
      var cs = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
      return 'gz:' + b64(await new Response(cs).arrayBuffer());
    }
    return 'js:' + text;
  }
  async function unpack(s) {
    if (s.slice(0, 3) === 'gz:') { var ds = new Blob([unb64(s.slice(3))]).stream().pipeThrough(new DecompressionStream('gzip')); return await new Response(ds).text(); }
    return s.slice(3);
  }

  async function apply(snap) {
    var k, i;
    var del = []; for (i = 0; i < localStorage.length; i++) { k = localStorage.key(i); if (!SKIP.test(k) && !(k in snap.ls)) del.push(k); }
    del.forEach(function (x) { localStorage.removeItem(x); });
    for (k in snap.ls) if (!SKIP.test(k)) localStorage.setItem(k, snap.ls[k]);
    for (var name in snap.idb) {
      var have = await names();
      for (var t = 0; t < 30 && have.indexOf(name) < 0 && name === 'iptvnator'; t++) { await new Promise(function (r) { setTimeout(r, 500); }); have = await names(); }
      if (have.indexOf(name) < 0) continue;
      var db = await openDb(name), src = snap.idb[name].stores;
      for (var sn in src) {
        if (!db.objectStoreNames.contains(sn)) continue;
        var tx = db.transaction(sn, 'readwrite'), st = tx.objectStore(sn);
        await req(st.clear());
        src[sn].rows.forEach(function (r) { if (st.keyPath !== null) st.put(dec(r.v)); else st.put(dec(r.v), dec(r.k)); });
        await new Promise(function (ok, no) { tx.oncomplete = ok; tx.onerror = function () { no(tx.error); }; tx.onabort = function () { no(tx.error); }; });
      }
      db.close();
    }
  }

  async function tick() {
    if (busy) return; busy = true;
    try {
      var meta = await (await fetch(API + '?meta=1', { cache: 'no-store' })).json();
      var snap = await snapshot(), json = JSON.stringify(snap), h = hash(json), st = readState();
      var pull = meta.v > st.v && (!owner || h === st.h || (st.v === 0 && count(snap) === 0));
      if (pull) {
        var full = await (await fetch(API, { cache: 'no-store' })).json();
        if (full.data) {
          await apply(JSON.parse(await unpack(full.data))); writeState({ v: full.v, h: hash(JSON.stringify(await snapshot())) });
          // Recargar solo cuando no se está viendo nada (nunca cortar una película ni una serie).
          var wait = setInterval(function () {
            var vids = document.querySelectorAll('video'), busyVid = false;
            for (var i = 0; i < vids.length; i++) if (!vids[i].paused || vids[i].currentTime > 0) busyVid = true;
            if (!busyVid) { clearInterval(wait); note('Playlists actualizadas desde tu otro aparato'); setTimeout(function () { location.reload(); }, 800); }
          }, 3000);
          busy = false; return;
        }
      } else if (!owner && count(snap) > 0 && meta.v === 0) {
        if (!localStorage.getItem('portal.sync.hint')) { localStorage.setItem('portal.sync.hint', '1'); note('Para que tus otros aparatos reciban estas playlists, ingresa tu código de dueño en Portal'); }
      } else if (owner && h !== st.h && (count(snap) > 0 || st.v > 0)) {
        var v = Date.now();
        var r = await fetch(API, { method: 'PUT', headers: { 'X-Owner-Key': owner, 'Content-Type': 'application/json' }, body: JSON.stringify({ v: v, data: await pack(json) }) });
        if (r.ok) { writeState({ v: v, h: h }); }
        else if (r.status === 403) { if (!sessionStorage.getItem('portal.sync.bad')) { sessionStorage.setItem('portal.sync.bad', '1'); note('Código de dueño no válido: vuelve a ingresarlo en Portal para sincronizar'); } }
      }
    } catch (e) { try { localStorage.setItem('portal.sync.err', String((e && e.message) || e)); } catch (x) {} }
    busy = false;
  }
  setTimeout(tick, 1500);
  setInterval(tick, 20000);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') tick(); });
})();
