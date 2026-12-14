'use strict';
// Portal Cine: inicio con imagen grande, secciones propias y modo edición en el mismo inicio.
// Usa la lista, los favoritos y el dueño de home.js. Los 13 estilos de antes siguen intactos (Personalizar > Estilos de antes).
const cineOn = () => flag('cine', true);
let cxs = {}, secs = [], iptvX = {};
try { cxs = JSON.parse(localStorage.getItem('cxs') || '{}') || {}; secs = JSON.parse(localStorage.getItem('secs') || '[]') || []; iptvX = JSON.parse(localStorage.getItem('iptvx') || '{}') || {}; } catch {}
const saveLocal = () => { try { localStorage.setItem('cxs', JSON.stringify(cxs)); localStorage.setItem('secs', JSON.stringify(secs)); localStorage.setItem('iptvx', JSON.stringify(iptvX)); } catch { toast('Este aparato se quedó sin espacio para imágenes'); } };
const FIELDS = ['img', 'sec', 'desc', 'shape', 'lbl'];
const VIV = ['#4F7BFF', '#8E5BFF', '#22B573', '#FF5A4E', '#FF9F1C', '#FF4FA3', '#17B6C2', '#7C8799'];
const SHAPES = ['Póster', 'Horizontal', 'Cuadrada', 'Grande'];
const FONTS = ['"Instrument Sans"', 'Georgia,"Times New Roman",serif', 'ui-monospace,Menlo,Consolas,monospace', '"Instrument Sans"'];
const THEMES = [
  { name: 'Cine', acc: '#6C9BFF', lite: false, bg: 0, font: 0, rad: 14 },
  { name: 'Claro', acc: '#2864E6', lite: true, bg: 0, font: 0, rad: 14 },
  { name: 'Neón', acc: '#FF2FB0', lite: false, bg: 2, font: 2, rad: 6 },
  { name: 'Atardecer', acc: '#FF9F43', lite: false, bg: 2, font: 3, rad: 24 }
];
const CI = {
  play: '<path d="M7 5l12 7-12 7z"/>', star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8 6.8 19.6l1-5.8L3.5 9.7l5.9-.8z"/>',
  split: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M12 5v14"/>', pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  up: '<path d="M12 19V6M6 11l6-6 6 6"/>', link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  wand: '<path d="M5 19L16 8M14 6l4 4"/><path d="M19 3v3M17.5 4.5h3M7 4v2M6 5h2"/>', undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>', au: '<path d="M6 15l6-6 6 6"/>', ad: '<path d="M6 9l6 6 6-6"/>',
  tv: '<rect x="3" y="5" width="18" height="12.5" rx="2.5"/><path d="M8 21h8"/>', grid: '<rect x="4" y="4" width="7" height="7" rx="1.8"/><rect x="13" y="4" width="7" height="7" rx="1.8"/><rect x="4" y="13" width="7" height="7" rx="1.8"/><rect x="13" y="13" width="7" height="7" rx="1.8"/>'
};
const ci = n => `<svg class="i" viewBox="0 0 24 24">${CI[n] || IC[n]}</svg>`;
const safeImg = u => typeof u === 'string' && (/^https:\/\/[^\s"'()\\]+$/i.test(u) || /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(u)) ? u : '';
const hashOf = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
function cover(it) {
  const c = VIV[it.color] || VIV[0], h = hashOf(it.name);
  const fx = ['repeating-linear-gradient(-28deg,transparent 0 26px,rgba(255,255,255,.12) 26px 29px,transparent 29px 70px)', 'radial-gradient(circle at 72% 32%,rgba(255,255,255,.22) 0 16%,transparent 16.5%)', 'linear-gradient(rgba(255,255,255,.07) 1px,transparent 1px) 0 0/22px 22px,linear-gradient(90deg,rgba(255,255,255,.07) 1px,transparent 1px) 0 0/22px 22px', 'radial-gradient(60% 45% at 50% 0,rgba(255,255,255,.3),transparent)'][h % 4];
  return `${fx},radial-gradient(120% 90% at ${60 + h % 30}% 20%,${mix(c, '#ffffff', .25)} 0,${c} 30%,${mix(c, '#000000', .8)} 100%)`;
}
const bgOf = it => { const u = safeImg(it.img); return u ? `url("${u}") center/cover no-repeat` : cover(it); };

// ---------- datos ----------
function exOf(key, shared) { const l = cxs[key] || {}, r = {}; FIELDS.forEach(f => { r[f] = f in l ? (l[f] === null ? undefined : l[f]) : shared ? shared[f] : undefined; }); return r; }
function cineItems() {
  const all = sites.map((s, i) => ({ key: favKey(s.url), url: s.url, name: s.name || nameOf(s.url), host: hostOf(s.url), color: ((s.color % 8) + 8) % 8, idx: i, ...exOf(favKey(s.url), s) }));
  all.push({ key: FAV_IPTV, url: FAV_IPTV, name: 'IPTV', host: 'Canales de TV en vivo', color: 3, idx: -1, ...exOf(FAV_IPTV, iptvX) });
  all.forEach(x => { x.fav = favs.includes(x.key); if (typeof x.shape !== 'number') x.shape = -1; });
  return all;
}
function secList(all) { const names = secs.map(s => s.name); all.forEach(x => { if (x.sec && !names.includes(x.sec)) { names.push(x.sec); secs.push({ name: x.sec, shape: 1 }); } }); return secs; }
function openItem(it) { if (it.url === FAV_IPTV) window.portal.openIptv(owner); else openSite(it.url, it.name, sites[it.idx] && sites[it.idx].color); }
// Guarda en la lista compartida (dueño) sin avisos; las imágenes que no son enlaces quedan solo en este aparato.
let saveT = 0;
function shareSave() {
  saveLocal(); if (!owner) return;
  clearTimeout(saveT);
  saveT = setTimeout(async () => {
    const iv = { ...iptvX }; if (iv.img && !/^https:/.test(iv.img)) delete iv.img;
    const list = sites.map(s => { const o = { ...s }; if (o.img && !/^https:/.test(o.img)) delete o.img; return o; });
    try {
      const r = await fetch(API, { method: 'PUT', headers: { 'X-Owner-Key': owner, 'Content-Type': 'application/json' }, body: JSON.stringify({ version: 1, sites: list, sections: secs, iptv: iv }) });
      if (r.status === 403) { toast('El código ya no es válido'); owner = ''; localStorage.removeItem('owner'); cineRefresh(); } else if (!r.ok) throw 0; else localStorage.setItem('sites', JSON.stringify(sites));
    } catch { toast('No pude guardar en la lista compartida. Quedó en este aparato.'); }
  }, 700);
}
// El servidor nuevo devuelve "sections"; ahí lo compartido manda y se borra la copia local del dueño.
window.cineLoaded = j => {
  if (Array.isArray(j.sections)) {
    secs = j.sections.filter(s => s && typeof s.name === 'string').map(s => ({ name: s.name.slice(0, 40), shape: Number.isInteger(s.shape) ? s.shape : 1 }));
    if (j.iptv && typeof j.iptv === 'object') iptvX = { ...iptvX, ...j.iptv };
    // El servidor ya guarda estos datos: lo compartido manda y se suelta la copia local que coincide.
    if (owner) Object.keys(cxs).forEach(k => { const s = k === FAV_IPTV ? iptvX : sites.find(x => favKey(x.url) === k); FIELDS.forEach(f => { if (s && f in cxs[k] && JSON.stringify(s[f] ?? null) === JSON.stringify(cxs[k][f])) delete cxs[k][f]; }); if (!Object.keys(cxs[k]).length) delete cxs[k]; });
    saveLocal();
  }
};
function setField(it, f, v) { snap(); applyField(it, f, v); shareSave(); cineRender(); }
// Cambia un dato de una tarjeta sin guardar ni redibujar (para cambiar varias de una vez).
function applyField(it, f, v) {
  const shared = owner && !(f === 'img' && v && !/^https:/.test(v));
  if (it.idx >= 0 && shared) { const s = sites[it.idx]; if (v === undefined || v === '') delete s[f]; else s[f] = v; }
  if (it.url === FAV_IPTV && shared) { if (v === undefined || v === '') delete iptvX[f]; else iptvX[f] = v; }
  // Copia local siempre: así nada se pierde aunque el servidor todavía no guarde estos datos.
  cxs[it.key] = cxs[it.key] || {};
  cxs[it.key][f] = v === '' || v === undefined ? null : v;
}

// ---------- deshacer ----------
const undo = [];
function snap() { undo.push(JSON.stringify({ sites, favs, cxs, secs, iptvX })); if (undo.length > 40) undo.shift(); }
function doUndo() {
  const s = undo.pop(); if (!s) return; const o = JSON.parse(s);
  sites = o.sites; cxs = o.cxs; secs = o.secs; iptvX = o.iptvX;
  if (JSON.stringify(o.favs) !== JSON.stringify(favs)) { favs = o.favs; try { localStorage.setItem('favs', JSON.stringify(favs)); } catch {} pushFavs(); }
  shareSave(); cineRender(); toast('Deshecho');
}
async function pushFavs() { if (!owner) return; try { await fetch(API + '?favs=1', { method: 'PUT', headers: { 'X-Owner-Key': owner, 'Content-Type': 'application/json' }, body: JSON.stringify({ favs }) }); } catch { toast('No pude guardar el orden de favoritos.'); } }

// ---------- tema ----------
const T = () => ({ acc: typeof S.cn_acc === 'string' && /^#[0-9a-f]{6}$/i.test(S.cn_acc) ? S.cn_acc : '#6C9BFF', lite: flag('cn_lite', false), bg: num('cn_bg', 0), font: num('cn_font', 0), rad: num('cn_rad', 14), cz: num('cn_cz', 100), fs: num('cn_fs', 107), mot: num('cn_mot', 0), hero: num('cn_hero', 0), bgc: typeof S.cn_bgc === 'string' ? S.cn_bgc : '#101420' });
function cineTheme() {
  const t = T(), r = document.documentElement.style, b = document.body.classList;
  b.add('cine'); b.toggle('lite', t.lite);
  r.setProperty('--acc', t.acc); r.setProperty('--onacc', lum(t.acc) < .35 ? '#ffffff' : '#06070B');
  r.setProperty('--r', t.rad + 'px'); r.setProperty('--cz', t.cz / 100); r.setProperty('--fs', t.fs / 100);
  r.setProperty('--cf', FONTS[t.font] || FONTS[0]);
  document.body.style.fontWeight = t.font === 3 ? '560' : '';
  const bg = t.lite ? '#F3F5F9' : '#07080C';
  // Ajustes y diálogos de antes usan estas variables: que combinen con el tema nuevo.
  const pal = t.lite ? { paper: bg, card: '#FFFFFF', line: '#DEE3EC', soft: '#EEF1F6', off: '#C9D0DC', text: '#0E1424', muted: '#5B6476' } : { paper: bg, card: '#12151D', line: '#2A3040', soft: '#1A1E29', off: '#3A4152', text: '#F4F6FA', muted: '#9AA2B3' };
  Object.entries(pal).forEach(([k, v]) => r.setProperty('--' + k, v));
  b.toggle('dark', !t.lite); b.remove('scene', 'crt');
  window.portal.theme(t.lite ? 'light' : 'dark');
  window.portal.palette({ paper: bg, card: t.lite ? '#FFFFFF' : '#12151D', line: t.lite ? '#DEE3EC' : '#2A3040', soft: t.lite ? '#EEF1F6' : '#1A1E29', text: t.lite ? '#0E1424' : '#F4F6FA', muted: t.lite ? '#5B6476' : '#9AA2B3', acc: t.acc, onacc: lum(t.acc) < .35 ? '#ffffff' : '#06070B' });
}
function heroBg(it) {
  const t = T();
  if (t.bg === 1) { const p = safeImg(localStorage.getItem('cn_photo') || ''); if (p) return `url("${p}") center/cover no-repeat`; }
  if (t.bg === 2) return `radial-gradient(70% 80% at 80% 10%,${rgba(t.acc, .75)},transparent 65%),radial-gradient(60% 70% at 20% 100%,${rgba(mix(t.acc, '#ff3d7f', .5), .45)},transparent 70%),${t.lite ? '#F3F5F9' : '#07080C'}`;
  if (t.bg === 3) return t.bgc;
  return bgOf(it);
}

// ---------- inicio ----------
let ed = false, ptab = 'card', tab = '', grid = [], kr = 0, kc = 0, selKey = '', moving = false, heroKey = '', layerA = true, nar = false;
function cineRefresh() { applyTheme(); cineTheme(); cineRender(); }
function cineRender() {
  nar = innerWidth < 760;
  const U = nar ? 1 : Math.max(.72, Math.min(1.6, innerWidth / (innerWidth >= innerHeight ? 1280 : 900)));
  const app = $('#app'); app.style.zoom = U; app.style.height = (innerHeight / U) + 'px';
  $('#top').innerHTML = ''; $('#foot').innerHTML = '';
  const t = T(), all = cineItems(), list = secList(all);
  const H = innerHeight / U, hh = t.hero === 2 ? 150 : Math.round(Math.max(330, Math.min(620, H * (t.hero === 1 ? .48 : .63))));
  const home = $('#home'), prevScroll = home.querySelector(".crows") ? home.querySelector(".crows").scrollTop : 0;
  const cn = document.createElement('div');
  cn.className = 'cn' + (ed ? ' ed' : '') + (nar ? ' nar' : '') + (t.mot ? ' m2' : '');
  cn.style.setProperty('--hh', (nar && t.hero !== 2 ? Math.min(hh, 420) : hh) + 'px'); cn.style.setProperty('--pad', nar ? '16px' : '56px'); cn.style.setProperty('--pw', '452px');
  cn.style.setProperty('--fr', t.lite ? '#0E1424' : '#ffffff');
  if (t.mot === 2) cn.style.setProperty('--fs', '1');
  // filas
  const rows = [];
  const tabs = [''].concat(list.map(s => s.name));
  if (tab && !tabs.includes(tab)) tab = '';
  const shapeOf = (it, def) => it.shape >= 0 ? it.shape : def;
  if (!tab) {
    const fv = all.filter(x => x.fav).sort((a, b) => favs.indexOf(a.key) - favs.indexOf(b.key));
    if (flag('cn_favs', true) && fv.length) rows.push({ title: 'Favoritos', sub: fv.length + (fv.length === 1 ? ' app' : ' apps'), kind: 'fav', items: fv, def: 1 });
    list.forEach(s => { const its = all.filter(x => x.sec === s.name); if (its.length || ed) rows.push({ title: s.name, kind: 'sec', sec: s.name, items: its, def: s.shape }); });
    const rest = all.filter(x => !x.sec || !list.some(s => s.name === x.sec));
    if (rest.length) rows.push({ title: list.length ? 'Más apps' : 'Todas las apps', kind: 'rest', items: rest, def: 1 });
  } else {
    const s = list.find(x => x.name === tab); rows.push({ title: tab, kind: 'sec', sec: tab, items: all.filter(x => x.sec === tab), def: s ? s.shape : 1, wrap: true });
  }
  if (flag('cn_tools', true) && !tab) rows.push({ title: 'Herramientas', kind: 'tools', items: [], def: 2 });
  // héroe: la tarjeta elegida, o lo último que abriste
  let heroIt = all.find(x => x.key === selKey) || (last && all.find(x => x.url === last.url)) || rows.flatMap(r => r.items)[0] || null;
  const isLast = heroIt && last && heroIt.url === last.url;
  const nav = ed ? `<div class="ebar"><b>Editando el inicio</b><span class="mu">${moving ? 'Flechas para mover · Enter para soltar' : 'Clic o Enter elige · arrastra o «Mover» para ordenar'}</span><div class="sp"></div><button class="pb2" id="eU" title="Deshacer" aria-label="Deshacer" ${undo.length ? '' : 'disabled'}>${ci('undo')}${nar ? '' : 'Deshacer'}</button><button class="pb2 pri" id="eD">${ico('check')}Listo</button></div>`
    : `<nav><div class="brand"><div class="logo">${ci('play')}</div><span>Portal</span></div>${flag('cn_tabs', true) ? tabs.map(n => `<button class="tab${n === tab ? ' on' : ''}" data-tab="${esc(n)}">${n ? esc(n) : 'Inicio'}</button>`).join('') : ''}<div class="sp"></div>${flag('cn_search', true) ? `<label class="cs">${ico('search')}<input id="q" placeholder="Ir a una página" autocomplete="off" spellcheck="false"></label>` : ''}<span class="clk" id="clock"></span><button class="cb" id="nS" title="Pantalla dividida" aria-label="Pantalla dividida">${ci('split')}</button><button class="cb" id="nE" title="Editar el inicio" aria-label="Editar el inicio">${ci('pen')}</button><button class="cb" id="nG" title="Ajustes" aria-label="Ajustes">${ico('gear')}</button></nav>`;
  cn.innerHTML = `<div class="cnh"><div class="bgl" id="bgA"></div><div class="bgl" id="bgB"></div><div class="shade"></div></div>${nav}
    ${t.hero === 2 || !heroIt ? '' : `<div class="info"><span class="chip" id="hc"></span><h1 id="hn"></h1><div class="meta" id="hm"></div><p class="ds" id="hd"></p><div class="acts" id="ha"></div></div>`}
    <div class="crows" id="rw"><div class="ctabs">${tabs.map(n => `<button class="${n === tab ? 'on' : ''}" data-tab="${esc(n)}">${n ? esc(n) : 'Todo'}</button>`).join('')}</div></div>
`;
  home.innerHTML = ''; home.appendChild(cn);
  const rw = cn.querySelector('#rw');
  grid = [];
  rows.forEach((r, ri) => {
    const sc = document.createElement('div'); sc.className = 'cr';
    sc.innerHTML = `<h2>${esc(r.title)}${r.sub ? `<span>${esc(r.sub)}</span>` : ''}</h2>`;
    const strip = document.createElement('div'); strip.className = r.wrap ? 'gridv' : 'strip';
    const line = [];
    r.items.forEach((it, ci2) => { const c = card(it, shapeOf(it, r.def), r, ri, ci2); strip.appendChild(c); line.push({ el: c, it, row: r }); });
    if (r.kind === 'tools') {
      const tl = [];
      if (owner) tl.push(['plus', 'Agregar sitio', addSite]);
      tl.push(['split', 'Dividir pantalla', openSplitDialog], ['pen', 'Editar el inicio', () => cineEdit('card')], ['gear', 'Ajustes', openSettings]);
      tl.forEach(([i, n, f]) => { const c = document.createElement('button'); c.className = 'card tool s2'; c.innerHTML = `<div class="in"></div><div class="tl">${ci(i)}${esc(n)}</div>`; c.onclick = f; c.onmouseenter = () => kFocus(grid.length - 1, line.indexOf(o), false); const o = { el: c, tool: true }; strip.appendChild(c); line.push(o); });
    }
    // En cada sección (al editar, o en su pestaña) hay una tarjeta para elegir qué páginas van ahí.
    if (r.kind === 'sec' && (ed || r.wrap)) {
      const c = document.createElement('button'); c.className = 'card tool addp s' + (r.def === 3 ? 1 : r.def); c.title = 'Elegir las páginas de ' + r.sec;
      c.innerHTML = `<div class="in"></div><div class="tl">${ci('plus')}${line.length ? 'Agregar páginas' : 'Agregar páginas a esta sección'}</div>`;
      const o = { el: c, tool: true }; c.onclick = () => pickPages(r.sec); c.onmouseenter = () => locate(c, false);
      strip.appendChild(c); line.push(o);
    }
    sc.appendChild(strip); rw.appendChild(sc);
    if (line.length) grid.push(line);
  });
  if (!grid.length) rw.insertAdjacentHTML('beforeend', '<div class="empty">Todavía no hay apps en la lista.</div>');
  rw.insertAdjacentHTML('beforeend', '<div class="cred">Made by Matías Vásquez Gatica</div>');
  rw.scrollTop = prevScroll;
  // eventos de arriba
  cn.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; kr = 0; kc = 0; cineRender(); });
  if (ed) { $('#eU').onclick = doUndo; $('#eD').onclick = () => cineEdit(null); renderPanel2(cn); }
  else {
    $('#nS').onclick = openSplitDialog; $('#nE').onclick = () => cineEdit('card'); $('#nG').onclick = openSettings;
    const q = $('#q'); if (q) q.addEventListener('keydown', e => { if (e.key === 'Enter') { const v = e.target.value.trim(); const hit = v && cineItems().find(x => x.name.toLowerCase().startsWith(v.toLowerCase())); if (hit) { e.target.value = ''; openItem(hit); return; } const u = norm(v); if (u) { e.target.value = ''; openSite(u, nameOf(u)); } else toast('Escribe una dirección, por ejemplo kick.com'); } else if (e.key === 'ArrowDown' || e.key === 'Escape') { e.preventDefault(); e.target.blur(); kPaint(true); } });
    tickClock();
  }
  heroKey = ''; layerA = true;
  if (heroIt) showHero(heroIt, isLast);
  // foco inicial o el que había
  if (!grid[kr]) kr = 0;
  if (!selKey && heroIt) { grid.forEach((l, r) => l.forEach((o, c) => { if (o.it && o.it.key === heroIt.key && !selKey) { kr = r; kc = c; selKey = o.it.key; } })); }
  else grid.forEach((l, r) => l.forEach((o, c) => { if (o.it && o.it.key === selKey && l[0].row && (r === kr || !grid[kr].some(x => x.it && x.it.key === selKey))) { kr = r; kc = c; } }));
  instant = true; kPaint(true); instant = false;
}
function card(it, shape, r, ri, ci2) {
  const c = document.createElement('button');
  const hasImg = !!safeImg(it.img), showName = it.lbl !== false || !hasImg;
  c.className = `card s${shape}${hasImg ? ' img' : ''}`; c.dataset.k = it.key;
  c.innerHTML = `<div class="in" style="background:${bgOf(it)}">${showName ? `<div class="wm" style="--fw:${shape === 3 ? 34 : shape === 1 ? 24 : 20}px">${esc(it.name)}<small>${esc(it.desc || it.host)}</small></div>` : ''}</div>` +
    (it.fav || owner ? `<span class="st${it.fav ? '' : ' off'}" title="${it.fav ? 'Quitar de favoritos' : 'Agregar a favoritos'}">${it.fav ? '★' : '☆'}</span>` : '') +
    (last && it.url === last.url && r.kind !== 'tools' ? '<div class="pr"><i></i></div>' : '');
  const st = c.querySelector('.st'); if (st && owner) st.onclick = e => { e.stopPropagation(); toggleFav(it.url); };
  c.onclick = () => { if (ed) { if (moving) { moving = false; } selKey = it.key; locate(c); ptab = 'card'; cineRender(); } else openItem(it); };
  c.onmouseenter = () => { if (!ed) locate(c, false); };
  c.oncontextmenu = e => { e.preventDefault(); selKey = it.key; cineEdit('card'); };
  if (ed && r.kind !== 'tools') {
    c.draggable = true;
    c.ondragstart = e => { e.dataTransfer.setData('text/plain', it.key + '|' + r.kind + '|' + (r.sec || '')); };
    c.ondragover = e => { e.preventDefault(); c.classList.add('drop'); };
    c.ondragleave = () => c.classList.remove('drop');
    c.ondrop = e => { e.preventDefault(); c.classList.remove('drop'); const [k, kind, sec2] = e.dataTransfer.getData('text/plain').split('|'); dropOn(k, kind, sec2, it, r); };
  }
  return c;
}
function locate(el, scroll = true) { grid.forEach((l, r) => l.forEach((o, c) => { if (o.el === el) { kr = r; kc = c; } })); kPaint(scroll); }
function kFocus(r, c, scroll) { kr = r; kc = c; kPaint(scroll); }
let heroT = 0;
let instant = false;
function kPaint(scroll) {
  document.querySelectorAll('.cn .card.on,.cn .kf').forEach(e => e.classList.remove('on', 'kf', 'mv'));
  if (kr === -1) { const a = [...document.querySelectorAll('#ha .hb')]; kc = Math.max(0, Math.min(a.length - 1, kc)); if (a[kc]) { a[kc].classList.add('kf'); a[kc].focus({ preventScroll: true }); } return; }
  if (kr === -2) { const a = [...document.querySelectorAll('.cn nav .tab,.cn nav .cb')]; kc = Math.max(0, Math.min(a.length - 1, kc)); if (a[kc]) { a[kc].classList.add('kf'); a[kc].focus({ preventScroll: true }); } return; }
  const line = grid[kr]; if (!line) return; kc = Math.max(0, Math.min(line.length - 1, kc));
  const o = line[kc]; o.el.classList.add('on'); if (moving) o.el.classList.add('mv');
  if (document.activeElement !== o.el && !(document.activeElement && document.activeElement.closest && document.activeElement.closest('.pan'))) o.el.focus({ preventScroll: true });
  if (scroll) {
    const bh = T().mot || instant ? 'auto' : 'smooth', st2 = o.el.parentElement, rw = $('#rw'), sc2 = o.el.closest('.cr');
    if (st2 && st2.classList.contains('strip')) { const pad = nar ? 16 : 56, l = o.el.offsetLeft - st2.offsetLeft, w2 = o.el.offsetWidth; if (l - pad < st2.scrollLeft) st2.scrollTo({ left: Math.max(0, l - pad), behavior: bh }); else if (l + w2 + pad > st2.scrollLeft + st2.clientWidth) st2.scrollTo({ left: l + w2 + pad - st2.clientWidth, behavior: bh }); }
    if (rw && sc2) { const top = sc2.offsetTop - 6, ot = o.el.offsetTop - rw.scrollTop; if (kr === 0) rw.scrollTo({ top: 0, behavior: bh }); else if (st2 && st2.classList.contains('gridv')) { if (ot < 40 || ot + o.el.offsetHeight > rw.clientHeight - 30) rw.scrollTo({ top: o.el.offsetTop - 50, behavior: bh }); } else rw.scrollTo({ top, behavior: bh }); }
  }
  if (o.it && !ed) { clearTimeout(heroT); heroT = setTimeout(() => { selKey = o.it.key; showHero(o.it, last && o.it.url === last.url); }, 110); }
  if (o.it && ed && selKey !== o.it.key) { selKey = o.it.key; showHero(o.it, false); renderPanel2(document.querySelector('.cn')); }
}
function showHero(it, isLast) {
  const bg = heroBg(it), a = $('#bgA'), b = $('#bgB'); if (!a) return;
  if (heroKey !== bg) { heroKey = bg; const nx = layerA ? a : b, pv = layerA ? b : a; nx.style.background = bg; nx.classList.add('on'); pv.classList.remove('on'); layerA = !layerA; }
  const hn = $('#hn'); if (!hn) return;
  hn.textContent = it.name;
  const chipTxt = ed ? 'Tarjeta elegida' : isLast ? '<i></i>Seguir viendo' : it.url === FAV_IPTV ? '<i></i>TV en vivo' : it.sec ? esc(it.sec) : it.fav ? 'Favorito' : '';
  $('#hc').innerHTML = chipTxt; $('#hc').style.visibility = chipTxt ? '' : 'hidden';
  $('#hm').innerHTML = `<span>${esc(it.host)}</span>${it.sec ? `<b></b><span>${esc(it.sec)}</span>` : ''}${it.fav ? '<b></b><span class="fv">★ Favorito</span>' : ''}`;
  $('#hd').textContent = it.desc || '';
  const ha = $('#ha'); ha.innerHTML = '';
  const hb = (cls, html, fn) => { const x = document.createElement('button'); x.className = 'hb ' + cls; x.innerHTML = html; x.onclick = fn; ha.appendChild(x); };
  hb('pri', ci('play') + 'Abrir', () => openItem(it));
  if (owner) hb('', `${ci('star')}${it.fav ? 'En favoritos' : 'Favorito'}`, () => toggleFav(it.url));
  hb('', ci('split') + 'Dividir pantalla', openSplitDialog);
  if (!ed) hb('', ci('pen') + 'Editar', () => { selKey = it.key; cineEdit('card'); });
}
// Soltar una tarjeta arrastrada sobre otra: cambia el orden (o la sección si era otra fila).
function dropOn(k, kind, sec2, target, r) {
  if (k === target.key) return;
  const all = cineItems(), it = all.find(x => x.key === k); if (!it) return;
  snap();
  if (r.kind === 'fav') { if (!favs.includes(k)) favs.push(k); const f = favs.filter(x => x !== k); f.splice(f.indexOf(target.key), 0, k); favs = f; try { localStorage.setItem('favs', JSON.stringify(favs)); } catch {} pushFavs(); }
  else {
    if (r.kind === 'sec' && it.sec !== r.sec) { undo.pop(); setField(it, 'sec', r.sec); snap(); }
    if (it.idx >= 0 && target.idx >= 0) { const s = sites.splice(it.idx, 1)[0]; const ti = sites.indexOf(sites.find(x => favKey(x.url) === target.key)); sites.splice(ti, 0, s); }
    shareSave();
  }
  selKey = k; cineRender();
}
function moveSel(d) {
  const line = grid[kr]; if (!line || !line[kc] || !line[kc].it) return;
  const o = line[kc], n = line[kc + d]; if (!n || !n.it) return;
  const a = o.it, b = n.it; snap();
  if (o.row.kind === 'fav') { const i = favs.indexOf(a.key), j = favs.indexOf(b.key); if (i >= 0 && j >= 0) { favs[i] = b.key; favs[j] = a.key; try { localStorage.setItem('favs', JSON.stringify(favs)); } catch {} pushFavs(); } }
  else if (a.idx >= 0 && b.idx >= 0) { const t2 = sites[a.idx]; sites[a.idx] = sites[b.idx]; sites[b.idx] = t2; shareSave(); }
  else { undo.pop(); return; }
  kc += d; cineRender();
}
function cineKey(e) {
  if (!cineOn()) return false;
  if (e.target.matches && e.target.matches('input,select,textarea')) return e.key !== 'Escape' ? true : false;
  if (e.target.closest && e.target.closest('.pan')) { if (e.key === 'Escape') { cineEdit(null); return true; } return true; }
  if (e.key === 'Escape' && ed) { if (moving) { moving = false; kPaint(false); } else cineEdit(null); return true; }
  if (e.key === 'Escape') return false;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l' || e.key === '/') { const q = $('#q'); if (q) { e.preventDefault(); q.focus(); } return true; }
  const cur2 = grid[kr] && grid[kr][kc];
  if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey && owner && cur2 && cur2.it) { e.preventDefault(); toggleFav(cur2.it.url); return true; }
  if (e.key.toLowerCase() === 'e' && !e.ctrlKey && !e.metaKey && cur2 && cur2.it && !ed) { e.preventDefault(); selKey = cur2.it.key; cineEdit('card'); return true; }
  if (e.key === 'Enter' && ed && kr >= 0) { e.preventDefault(); if (cur2 && cur2.it) { moving = !moving; kPaint(false); } else if (cur2 && cur2.tool) cur2.el.click(); return true; }
  if (!e.key.startsWith('Arrow')) return false;
  e.preventDefault();
  if (moving && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { moveSel(e.key === 'ArrowLeft' ? -1 : 1); return true; }
  if (moving) return true;
  const x0 = (() => { const o = grid[kr] && grid[kr][kc]; return o ? o.el.getBoundingClientRect().left : 0; })();
  if (e.key === 'ArrowLeft') kc--; else if (e.key === 'ArrowRight') kc++;
  else {
    const minR = ed ? 0 : $('#ha') ? -2 : -2;
    let nr = kr + (e.key === 'ArrowDown' ? 1 : -1);
    if (nr === -1 && !$('#ha')) nr = -2;
    if (nr < minR || nr >= grid.length) return true;
    if (nr >= 0) { const l = grid[nr]; let best = 0, bd = 1e9; l.forEach((o, i) => { const d = Math.abs(o.el.getBoundingClientRect().left - x0); if (d < bd) { bd = d; best = i; } }); kc = best; } else kc = 0;
    kr = nr;
    if (kr >= 0) { const rw = $('#rw'); if (kr === 0 && rw) rw.scrollTo({ top: 0, behavior: T().mot ? 'auto' : 'smooth' }); }
  }
  kPaint(true); return true;
}

// ---------- modo edición ----------
function cineEdit(which) {
  if (which === null) { ed = false; moving = false; cineRender(); return; }
  ed = true; ptab = which || 'card'; if (panelOpen) closePanel(); cineRender();
}
function renderPanel2(cn) {
  if (!cn || !ed) return;
  let p = cn.querySelector('.pan'); const keep = p && p.querySelector('.pbd') ? p.querySelector('.pbd').scrollTop : 0;
  if (!p) { p = document.createElement('aside'); p.className = 'pan'; cn.appendChild(p); }
  const tabs = [['card', 'Tarjeta'], ['sec', 'Secciones'], ['home', 'Inicio'], ['theme', 'Tema']];
  p.innerHTML = `<div class="ptabs">${tabs.map(([k, n]) => `<button data-pt="${k}" class="${k === ptab ? 'on' : ''}">${n}</button>`).join('')}</div><div class="pbd" id="pbd"></div><div class="pft" id="pft"></div>`;
  p.querySelectorAll('[data-pt]').forEach(b => b.onclick = () => { ptab = b.dataset.pt; renderPanel2(cn); });
  const bd = p.querySelector('#pbd'), ft = p.querySelector('#pft');
  ({ card: pCard, sec: pSecs, home: pHome, theme: pTheme })[ptab](bd, ft);
  bd.scrollTop = keep;
}
const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const lbl = (p, t) => p.appendChild(h('div', 'lb', esc(t)));
function seg(p, opts, cur2, fn, tall) { const s = h('div', 'seg' + (tall ? ' tall' : '')); opts.forEach((o, i) => { const b = h('button', i === cur2 ? 'on' : '', o); b.onclick = () => fn(i); s.appendChild(b); }); p.appendChild(s); return s; }
function tgl(p, t, on, fn) { const b = h('button', 'tg', `<span>${esc(t)}</span><span class="k${on ? ' on' : ''}"></span>`); b.onclick = () => fn(!on); p.appendChild(b); }
function pb(cls, html, fn) { const b = h('button', 'pb2 ' + cls, html); b.onclick = fn; return b; }
function setT(k, v) { put(k, v); cineTheme(); heroKey = ''; cineRender(); }
function pickFile(accept) { return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = () => res(i.files && i.files[0]); i.click(); }); }
// Achica la foto (máx. 1280×720, JPEG) para que pese poco en la tele y en el aparato.
async function shrink(file, maxW = 1280, maxH = 720) {
  const url = URL.createObjectURL(file);
  try {
    const im = await new Promise((ok, no) => { const x = new Image(); x.onload = () => ok(x); x.onerror = no; x.src = url; });
    const k = Math.min(1, maxW / im.width, maxH / im.height), c = document.createElement('canvas');
    c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', .82);
  } finally { URL.revokeObjectURL(url); }
}
async function uploadImg(data) {
  if (!owner) return '';
  try { const r = await fetch(API + '?image=1', { method: 'POST', headers: { 'X-Owner-Key': owner, 'Content-Type': 'application/json' }, body: JSON.stringify({ data }) }); if (!r.ok) return ''; const j = await r.json(); return typeof j.url === 'string' && /^https:/.test(j.url) ? j.url : ''; } catch { return ''; }
}
function pCard(bd, ft) {
  const it = cineItems().find(x => x.key === selKey);
  if (!it) { bd.appendChild(h('div', 'nt', 'Elige una tarjeta del inicio para cambiar su imagen, nombre, forma, sección y color.')); ft.appendChild(pb('pri', 'Listo', () => cineEdit(null))); return; }
  bd.appendChild(h('div', 'pt', `${esc(it.name)}<span>${esc(it.host)}</span>`));
  if (!owner) bd.appendChild(h('div', 'nt', 'Estos cambios quedan solo en este aparato. Con tu código de dueño se ven en todos.'));
  lbl(bd, 'Imagen');
  const g = h('div', 'imgs'); const cur2 = h('div', 'cur'); cur2.style.background = bgOf(it); g.appendChild(cur2);
  const up = h('button', 'opt', ci('up') + 'Subir foto'), ln = h('button', 'opt', ci('link') + 'Pegar enlace');
  up.onclick = async () => {
    const f = await pickFile('image/*'); if (!f) return; let d; try { d = await shrink(f); } catch { toast('No pude leer esa imagen'); return; }
    toast('Subiendo…'); const u = await uploadImg(d);
    if (u) { setField(it, 'img', u); toast('Imagen lista en todos tus aparatos'); } else { setField(it, 'img', d); toast(owner ? 'Imagen guardada en este aparato' : 'Imagen guardada'); }
  };
  ln.onclick = async () => { const v = await ask('Imagen desde un enlace', 'Pega el enlace de una imagen (https://…).', { input: true, ok: 'Usar' }); if (v === null) return; const u = /^https:\/\//i.test(v.trim()) ? v.trim() : ''; if (!safeImg(u)) { toast('Ese enlace no sirve. Debe empezar con https://'); return; } setField(it, 'img', u); };
  g.appendChild(up); g.appendChild(ln); bd.appendChild(g);
  const r2 = h('div', 'seg'); r2.style.marginTop = '8px';
  const cv = h('button', '', ci('wand') + 'Portada automática'); cv.onclick = () => setField(it, 'img', ''); r2.appendChild(cv);
  bd.appendChild(r2);
  lbl(bd, 'Forma de la tarjeta');
  const ic2 = ['<i style="width:18px;height:26px"></i>', '<i style="width:28px;height:17px"></i>', '<i style="width:21px;height:21px"></i>', '<i style="width:38px;height:22px"></i>'];
  seg(bd, ['<i style="width:22px;height:14px;border-style:dashed"></i>De la sección'].concat(SHAPES.map((s, i) => ic2[i] + s)), it.shape + 1, i => setField(it, 'shape', i === 0 ? undefined : i - 1), true);
  const two = h('div', 'two'); bd.appendChild(two);
  const c1 = h('div'), c2 = h('div'); two.appendChild(c1); two.appendChild(c2);
  lbl(c1, 'Nombre'); const nm = h('input', 'fld'); nm.value = it.name; nm.maxLength = 60; c1.appendChild(nm);
  nm.onchange = () => { const v = nm.value.trim(); if (!v || it.idx < 0) { nm.value = it.name; return; } if (!owner) { toast('Para cambiar el nombre necesitas tu código de dueño'); nm.value = it.name; return; } snap(); sites[it.idx].name = v; shareSave(); cineRender(); };
  if (it.idx < 0) nm.disabled = true;
  lbl(c2, 'Sección'); const se = h('select', 'fld'); c2.appendChild(se);
  se.innerHTML = '<option value="">Sin sección</option>' + secs.map(s => `<option${s.name === it.sec ? ' selected' : ''}>${esc(s.name)}</option>`).join('') + '<option value="+">Nueva sección…</option>';
  se.onchange = async () => { let v = se.value; if (v === '+') { v = await newSec(true); if (!v) { renderPanel2(document.querySelector('.cn')); return; } } setField(it, 'sec', v || undefined); };
  lbl(bd, 'Descripción'); const ds = h('input', 'fld'); ds.value = it.desc || ''; ds.maxLength = 140; ds.placeholder = 'Se ve debajo del nombre en la imagen grande'; ds.onchange = () => setField(it, 'desc', ds.value.trim() || undefined); bd.appendChild(ds);
  if (it.idx >= 0) {
    lbl(bd, 'Color');
    const sw = h('div', 'sw'); VIV.forEach((c, i) => { const b = h('button', i === it.color ? 'on' : ''); b.style.background = c; b.title = 'Color ' + (i + 1); b.onclick = () => { if (!owner) { toast('Para cambiar el color necesitas tu código de dueño'); return; } snap(); sites[it.idx].color = i; shareSave(); cineRender(); }; sw.appendChild(b); }); bd.appendChild(sw);
  }
  h; tgl(bd, 'Mostrar el nombre sobre la imagen', it.lbl !== false, v => setField(it, 'lbl', v ? undefined : false));
  const mv = h('div', 'two'); mv.style.marginTop = '10px';
  mv.appendChild(pb('', ci('au').replace('M6 15l6-6 6 6', 'M15 6l-6 6 6 6') + 'Mover antes', () => moveSel(-1)));
  mv.appendChild(pb('', ci('au').replace('M6 15l6-6 6 6', 'M9 6l6 6-6 6') + 'Mover después', () => moveSel(1)));
  bd.appendChild(mv);
  if (it.idx >= 0 && owner) ft.appendChild(pb('danger', 'Quitar del inicio', () => removeSite(it.idx)));
  ft.appendChild(pb('pri', 'Listo', () => cineEdit(null)));
}
function pSecs(bd, ft) {
  bd.appendChild(h('div', 'pt', 'Secciones<span>cada una es una fila y una pestaña</span>'));
  const l = h('div', 'slist'); bd.appendChild(l);
  secs.forEach((s, i) => {
    const r = h('div', 'srw'); const inp = h('input'); inp.value = s.name; inp.maxLength = 40;
    inp.onchange = () => { const v = inp.value.trim(); if (!v || secs.some(x => x !== s && x.name === v)) { inp.value = s.name; return; } snap(); const old = s.name; s.name = v; sites.forEach(x => { if (x.sec === old) x.sec = v; }); Object.values(cxs).forEach(x => { if (x.sec === old) x.sec = v; }); if (iptvX.sec === old) iptvX.sec = v; if (tab === old) tab = v; shareSave(); cineRender(); };
    r.appendChild(inp);
    const b = (ic, t, fn) => { const x = h('button', '', ci(ic)); x.title = t; x.setAttribute('aria-label', t); x.onclick = fn; r.appendChild(x); };
    const n = cineItems().filter(x => x.sec === s.name).length;
    const pk = h('button', 'pk2', `${ci('grid')}<span>${n ? n + (n === 1 ? ' página' : ' páginas') : 'Elegir páginas'}</span>`); pk.title = 'Elegir qué páginas van en ' + s.name; pk.onclick = () => pickPages(s.name); r.appendChild(pk);
    b('au', 'Subir', () => { if (!i) return; snap(); secs.splice(i - 1, 0, secs.splice(i, 1)[0]); shareSave(); cineRender(); });
    b('ad', 'Bajar', () => { if (i === secs.length - 1) return; snap(); secs.splice(i + 1, 0, secs.splice(i, 1)[0]); shareSave(); cineRender(); });
    b('trash', 'Borrar sección', async () => { if (!await ask('Borrar «' + s.name + '»', 'Las apps no se borran: pasan a «Más apps».', { ok: 'Borrar', danger: true })) return; snap(); secs.splice(i, 1); sites.forEach(x => { if (x.sec === s.name) delete x.sec; }); Object.values(cxs).forEach(x => { if (x.sec === s.name) delete x.sec; }); if (iptvX.sec === s.name) delete iptvX.sec; shareSave(); cineRender(); });
    l.appendChild(r);
    const sg = seg(bd, SHAPES, s.shape, k => { snap(); s.shape = k; shareSave(); cineRender(); }); sg.style.margin = '-2px 0 8px';
    l.appendChild(sg);
  });
  bd.appendChild(h('div', 'nt', secs.length ? 'Toca el botón de páginas de una sección para elegir qué páginas van ahí, ya creadas o nuevas.' : 'Todavía no hay secciones. Crea una y elige sus páginas al tiro.'));
  const add = pb('', ci('plus') + 'Nueva sección', async () => { const v = await newSec(); if (v) pickPages(v); });
  add.style.marginTop = '10px'; bd.appendChild(add);
  if (!owner) bd.appendChild(h('div', 'nt', 'Sin el código de dueño, las secciones quedan solo en este aparato.'));
  ft.appendChild(pb('pri', 'Listo', () => cineEdit(null)));
}
function pHome(bd, ft) {
  const t = T();
  bd.appendChild(h('div', 'pt', 'Inicio<span>qué se ve y cómo</span>'));
  lbl(bd, 'Imagen grande de arriba'); seg(bd, ['Grande', 'Chica', 'Sin imagen'], t.hero, i => setT('cn_hero', i));
  lbl(bd, 'Mostrar');
  tgl(bd, 'Fila de favoritos', flag('cn_favs', true), v => setT('cn_favs', v));
  tgl(bd, 'Pestañas de secciones', flag('cn_tabs', true), v => setT('cn_tabs', v));
  tgl(bd, 'Buscador', flag('cn_search', true), v => setT('cn_search', v));
  tgl(bd, 'Reloj', flag('clock', true), v => setT('clock', v));
  tgl(bd, 'Fila de herramientas', flag('cn_tools', true), v => setT('cn_tools', v));
  lbl(bd, 'Tamaño de las tarjetas');
  const sl = h('div', 'sl', `<span>Tarjetas</span><input type="range" min="80" max="130" step="5" value="${t.cz}"><span class="v">${t.cz}%</span>`); sl.querySelector('input').onchange = e => setT('cn_cz', +e.target.value); sl.querySelector('input').oninput = e => { sl.querySelector('.v').textContent = e.target.value + '%'; }; bd.appendChild(sl);
  const sf = h('div', 'sl', `<span>Al elegir</span><input type="range" min="100" max="115" step="1" value="${t.fs}"><span class="v">${t.fs}%</span>`); sf.querySelector('input').onchange = e => setT('cn_fs', +e.target.value); sf.querySelector('input').oninput = e => { sf.querySelector('.v').textContent = e.target.value + '%'; }; bd.appendChild(sf);
  ft.appendChild(pb('pri', 'Listo', () => cineEdit(null)));
}
function pTheme(bd, ft) {
  const t = T();
  bd.appendChild(h('div', 'pt', 'Tema<span>se ve al instante</span>'));
  lbl(bd, 'Temas');
  const th = h('div', 'themes'); bd.appendChild(th);
  const mine = Array.isArray(S.cn_themes) ? S.cn_themes : [];
  const same = x => x.acc.toLowerCase() === t.acc.toLowerCase() && !!x.lite === t.lite && x.bg === t.bg && x.font === t.font && x.rad === t.rad;
  THEMES.concat(mine).forEach(x => {
    const b = h('button', same(x) ? 'on' : '', `<span style="color:${x.lite ? '#0E1424' : '#fff'}">${esc(x.name)}</span>`);
    b.style.background = `radial-gradient(80% 90% at 80% 10%,${x.acc},transparent 70%),${x.lite ? '#F3F5F9' : '#07080C'}`;
    b.onclick = () => { ['acc', 'lite', 'bg', 'font', 'rad'].forEach(k => put('cn_' + k, x[k])); if (x.bgc) put('cn_bgc', x.bgc); cineTheme(); heroKey = ''; cineRender(); };
    th.appendChild(b);
  });
  const sv = h('button', '', `<span style="color:var(--mu)">+ Guardar actual</span>`); sv.style.background = 'var(--s2)';
  sv.onclick = async () => { const n = await ask('Guardar tema', 'Ponle un nombre.', { input: true, value: 'Mi tema', ok: 'Guardar' }); if (!n) return; const list = mine.concat({ name: n.slice(0, 18), acc: t.acc, lite: t.lite, bg: t.bg, font: t.font, rad: t.rad, bgc: t.bgc }).slice(-8); setT('cn_themes', list); };
  th.appendChild(sv);
  lbl(bd, 'Color principal');
  const [r0, g0, b0] = hex(t.acc).map(v => v / 255), mx = Math.max(r0, g0, b0), mn = Math.min(r0, g0, b0); let hu = 0;
  if (mx !== mn) { const d = mx - mn; hu = mx === r0 ? ((g0 - b0) / d) % 6 : mx === g0 ? (b0 - r0) / d + 2 : (r0 - g0) / d + 4; hu = Math.round(hu * 60); if (hu < 0) hu += 360; }
  const hr = h('input', 'hue'); hr.type = 'range'; hr.min = 0; hr.max = 359; hr.value = hu;
  const fromHue = v => { const f = n => { const k = (n + v / 30) % 12; return .62 - .55 * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return toHex([f(0), f(8), f(4)].map(x => x * 255)); };
  hr.oninput = () => document.documentElement.style.setProperty('--acc', fromHue(+hr.value));
  hr.onchange = () => setT('cn_acc', fromHue(+hr.value)); bd.appendChild(hr);
  const sw = h('div', 'sw'); ['#6C9BFF', '#FF7A6B', '#5EE0A8', '#B9A2FF', '#FFB432', '#FF5C8A', '#5CC8FF', '#F4F6FA'].forEach(c => { const b = h('button', c.toLowerCase() === t.acc.toLowerCase() ? 'on' : ''); b.style.background = c; b.title = c; b.onclick = () => setT('cn_acc', c); sw.appendChild(b); });
  const hx = h('input', 'fld'); hx.value = t.acc.toUpperCase(); hx.maxLength = 7; hx.style.cssText = 'width:96px;height:32px;margin-left:auto;font-size:13px'; hx.onchange = () => { const v = hx.value.trim(); if (/^#?[0-9a-f]{6}$/i.test(v)) setT('cn_acc', v.startsWith('#') ? v : '#' + v); else { hx.value = t.acc; toast('Usa un color como #6C9BFF'); } }; sw.appendChild(hx);
  bd.appendChild(sw);
  lbl(bd, 'Modo'); seg(bd, ['Oscuro', 'Claro'], t.lite ? 1 : 0, i => setT('cn_lite', i === 1));
  lbl(bd, 'Fondo'); seg(bd, ['De la tarjeta', 'Mi foto', 'Degradado', 'Color'], t.bg, async i => {
    if (i === 1 && !localStorage.getItem('cn_photo')) { const f = await pickFile('image/*'); if (!f) return; try { localStorage.setItem('cn_photo', await shrink(f, 1920, 1080)); } catch { toast('No pude guardar esa foto'); return; } }
    setT('cn_bg', i);
  });
  if (t.bg === 1) { const b = pb('', ci('up') + 'Cambiar mi foto', async () => { const f = await pickFile('image/*'); if (!f) return; try { localStorage.setItem('cn_photo', await shrink(f, 1920, 1080)); } catch { toast('No pude guardar esa foto'); return; } heroKey = ''; cineRender(); }); b.style.marginTop = '8px'; bd.appendChild(b); }
  if (t.bg === 3) { const c = h('input'); c.type = 'color'; c.value = t.bgc; c.style.cssText = 'margin-top:8px;width:100%;height:36px;border:0;background:none'; c.onchange = () => setT('cn_bgc', c.value); bd.appendChild(c); }
  lbl(bd, 'Letra');
  const fo = h('div', 'fonts'); ['Moderna', 'Clásica', 'Técnica', 'Gruesa'].forEach((n, i) => { const b = h('button', i === t.font ? 'on' : '', `<b style="font-family:${FONTS[i].replace(/"/g, "'")};${i === 3 ? 'font-weight:700;letter-spacing:-.06em' : ''}">Aa</b><span>${n}</span>`); b.onclick = () => setT('cn_font', i); fo.appendChild(b); }); bd.appendChild(fo);
  lbl(bd, 'Esquinas');
  const sr = h('div', 'sl', `<span>Esquinas</span><input type="range" min="0" max="30" step="2" value="${t.rad}"><span class="v">${t.rad} px</span>`); sr.querySelector('input').oninput = e => { sr.querySelector('.v').textContent = e.target.value + ' px'; document.documentElement.style.setProperty('--r', e.target.value + 'px'); }; sr.querySelector('input').onchange = e => setT('cn_rad', +e.target.value); bd.appendChild(sr);
  lbl(bd, 'Movimiento'); seg(bd, ['Suave', 'Mínimo', 'Sin animación'], t.mot, i => setT('cn_mot', i));
  ft.appendChild(pb('', 'Estilos de antes (13)', () => { ed = false; put('cine', false); document.body.classList.remove('cine', 'lite'); document.body.style.fontWeight = ''; refresh(); openPanel('c'); }));
  ft.appendChild(pb('pri', 'Listo', () => cineEdit(null)));
}

// Arranque: home.js ya dibujó el inicio de antes; si Portal Cine está activo lo reemplazamos.
if (cineOn()) refresh();

// ---------- elegir páginas de una sección ----------
// Pide el nombre y crea la sección (si ya existe, la usa). Devuelve el nombre, o null si se canceló.
async function newSec(quiet) {
  let v = await ask('Nueva sección', 'Por ejemplo: Deportes, Anime, Películas.', { input: true, ok: 'Crear' });
  if (!v) return null; v = v.slice(0, 40);
  if (!secs.some(s => s.name === v)) { if (!quiet) snap(); secs.push({ name: v, shape: 1 }); if (!quiet) { shareSave(); cineRender(); } }
  return v;
}
// Lista con todas las páginas (ya creadas e IPTV): las marcadas quedan en la sección, las desmarcadas salen de ella.
function pickPages(secName) {
  const all = cineItems(), m = $('#modal'), was = new Set(all.filter(x => x.sec === secName).map(x => x.key)), on = new Set(was);
  if (panelOpen) closePanel();
  m.hidden = false;
  m.innerHTML = `<div class="dlg pkd"><h2>Páginas de «${esc(secName)}»</h2><p>Marca las páginas que van en esta sección. Una página está en una sola sección.</p>
    <input id="pkq" placeholder="Buscar página" autocomplete="off" spellcheck="false">
    <div class="pkl" id="pkl"></div>
    <div class="bt">${owner ? `<button class="btn" id="pkn" style="margin-right:auto">${ci('plus')}Página nueva</button>` : ''}<button class="btn" id="pkc">Cancelar</button><button class="btn primary" id="pko">Guardar</button></div></div>`;
  const l = $('#pkl');
  const draw = () => {
    const q = $('#pkq').value.trim().toLowerCase();
    const list = all.filter(x => !q || x.name.toLowerCase().includes(q) || x.host.toLowerCase().includes(q));
    // primero las que ya están en la sección, después las demás
    list.sort((a, b) => (was.has(b.key) - was.has(a.key)));
    l.innerHTML = list.length ? '' : '<div class="pke">No hay páginas con ese nombre.</div>';
    list.forEach(it => {
      const r = document.createElement('label'); r.className = 'pkr';
      const other = it.sec && it.sec !== secName ? `<em>ahora en ${esc(it.sec)}</em>` : '';
      r.innerHTML = `<input type="checkbox"${on.has(it.key) ? ' checked' : ''}><i style="background:${bgOf(it)}"></i><span><b>${esc(it.name)}</b><small>${esc(it.host)}</small></span>${other}`;
      r.querySelector('input').onchange = e => { if (e.target.checked) on.add(it.key); else on.delete(it.key); count(); };
      l.appendChild(r);
    });
  };
  const count = () => { const n = on.size; $('#pko').textContent = n ? `Guardar (${n})` : 'Guardar'; };
  const save = () => {
    const ch = all.filter(x => on.has(x.key) !== was.has(x.key));
    closeModal(null);
    if (!ch.length) return;
    snap();
    if (!secs.some(s => s.name === secName)) secs.push({ name: secName, shape: 1 });
    ch.forEach(x => applyField(x, 'sec', on.has(x.key) ? secName : undefined));
    shareSave(); cineRender();
    toast(on.size ? `«${secName}» tiene ${on.size} ${on.size === 1 ? 'página' : 'páginas'}` : `«${secName}» quedó vacía`);
  };
  $('#pkq').oninput = draw;
  $('#pkc').onclick = () => closeModal(null);
  $('#pko').onclick = save;
  if ($('#pkn')) $('#pkn').onclick = () => { closeModal(null); addSite(secName); };
  m.onmousedown = e => { if (e.target === m) closeModal(null); };
  // flechas arriba y abajo para moverse por la lista; Escape cierra
  m.querySelector('.dlg').onkeydown = e => {
    if (e.key === 'Escape') { e.preventDefault(); closeModal(null); return; }
    if (e.key === 'Enter' && e.target.id === 'pkq') { e.preventDefault(); const f = l.querySelector('input'); if (f) f.focus(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const f = [$('#pkq'), ...l.querySelectorAll('input'), ...m.querySelectorAll('.bt .btn')], i = f.indexOf(document.activeElement);
    e.preventDefault(); const n = f[Math.max(0, Math.min(f.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]; if (n) n.focus();
  };
  draw(); count(); $('#pkq').focus();
}
// Al agregar una página nueva: en qué sección va. Devuelve el nombre, '' (sin sección) o null (cancelar).
function chooseSec(name) {
  return new Promise(res => {
    const m = $('#modal'); m.hidden = false; modalRes = res;
    m.innerHTML = `<div class="dlg pkd"><h2>¿En qué sección va ${esc(name)}?</h2><p>Puedes cambiarla después en Editar el inicio.</p><div class="pkl pks">
      <button class="btn" data-s="">Sin sección</button>${secs.map(s => `<button class="btn" data-s="${esc(s.name)}">${esc(s.name)}</button>`).join('')}<button class="btn" data-s="+">${ci('plus')}Nueva sección…</button></div>
      <div class="bt"><button class="btn" id="csc">Cancelar</button></div></div>`;
    m.querySelectorAll('[data-s]').forEach(b => b.onclick = () => closeModal(b.dataset.s));
    $('#csc').onclick = () => closeModal(null);
    m.onmousedown = e => { if (e.target === m) closeModal(null); };
    const bs = [...m.querySelectorAll('.btn')];
    m.querySelector('.dlg').onkeydown = e => { if (e.key === 'Escape') { e.preventDefault(); closeModal(null); return; } if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return; e.preventDefault(); const i = bs.indexOf(document.activeElement); const n = bs[Math.max(0, Math.min(bs.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]; if (n) n.focus(); };
    bs[0].focus();
  });
}
