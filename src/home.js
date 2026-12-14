'use strict';
const API = 'https://arnkorlffgghzwfqegts.supabase.co/functions/v1/portal';
const $ = s => document.querySelector(s);
const COLORS = ['#3552c8', '#6c43b0', '#1d7a4c', '#b43a3a', '#b06a17', '#aa3a72', '#10777d', '#4b5566'];
const NAMES = ['Portal', 'Liquid Glass', 'Cuadrícula', 'Cine', 'Barra', 'Galería', 'Mosaico', 'Launchpad', 'Neón', 'Terminal', 'Pastel', 'Aurora', 'Lista'];
const HELP = ['Tarjetas limpias con ícono, nombre y dirección.', 'Vidrio líquido sobre luces que se mueven.', 'Todas las apps a la vista.', 'Pósters altos y foco de escenario.', 'Íconos chicos en una barra, con título gigante.', 'Tarjetas oscuras con el nombre abajo.', 'Baldosas planas pegadas, sin bordes.', 'Íconos redondeados centrados sobre un fondo suave.', 'Contornos de luz sobre una rejilla.', 'Lista verde sobre pantalla vieja.', 'Colores suaves y muy redondeados.', 'Vidrio sobre cielo de aurora.', 'Lista a la izquierda y vista previa a la derecha.'];
const ROW = 0, GRID = 1, LIST = 2;
const B_GLOW = 0, B_MESH = 1, B_AURORA = 2, B_NEON = 3, B_CRT = 4, B_SPOT = 5, B_PASTEL = 6, B_SUNSET = 7, B_BLACK = 8;
const F_SOLID = 0, F_GLASS = 1, F_TINT = 2, F_OUTLINE = 3, F_PASTEL = 4, F_FLAT = 5, F_CARD = 6;
const L_IN = 0, L_BELOW = 1, L_FOCUS = 2, L_NONE = 3;
const ACC_DARK = ['#FFB432', '#5CC8FF', '#5EE0A8', '#FF7A6B', '#B9A2FF', '#6C9BFF'];
const ACC_LIGHT = ['#D98A00', '#0A8FD6', '#0E9F6E', '#E5533F', '#7C5CE6', '#2864E6'];
const ACC_NAMES = ['Ámbar', 'Celeste', 'Menta', 'Coral', 'Lila', 'Azul'];
const TONES = ['#101217', '#000000', '#0A1024'];

// ---------- almacenamiento ----------
let S = {};
try { S = JSON.parse(localStorage.getItem('ps') || '{}'); } catch {}
const num = (k, d) => typeof S[k] === 'number' ? S[k] : d;
const flag = (k, d) => typeof S[k] === 'boolean' ? S[k] : d;
const put = (k, v) => { S[k] = v; try { localStorage.setItem('ps', JSON.stringify(S)); } catch {} };
let sites = [], owner = '', last = null, favs = [];
try { sites = JSON.parse(localStorage.getItem('sites') || '[]'); owner = localStorage.getItem('owner') || ''; last = JSON.parse(localStorage.getItem('last') || 'null'); favs = JSON.parse(localStorage.getItem('favs') || '[]'); } catch {}
// Favoritos compartidos: los pone solo el dueño y llegan a todos los aparatos con la lista. Llave = dirección sin esquema/www/barra final.
const FAV_IPTV = 'portal:iptv';
const favKey = u => { let k = String(u || '').trim().toLowerCase(); const i = k.indexOf('://'); if (i >= 0) k = k.slice(i + 3); if (k.startsWith('www.')) k = k.slice(4); while (k.endsWith('/')) k = k.slice(0, -1); return k; };
favs = favs.map(k => (k === FAV_IPTV ? k : favKey(k)));
const isFav = u => favs.includes(u === FAV_IPTV ? u : favKey(u));
async function toggleFav(u) {
  if (!owner) return;
  const k = u === FAV_IPTV ? u : favKey(u), prev = favs;
  favs = favs.includes(k) ? favs.filter(x => x !== k) : favs.concat(k);
  try { localStorage.setItem('favs', JSON.stringify(favs)); } catch {}
  refresh();
  try {
    const r = await fetch(API + '?favs=1', { method: 'PUT', headers: { 'X-Owner-Key': owner, 'Content-Type': 'application/json' }, body: JSON.stringify({ favs }) });
    if (!r.ok) throw 0;
  } catch { favs = prev; try { localStorage.setItem('favs', JSON.stringify(favs)); } catch {} refresh(); toast('No pude guardar el favorito. Revisa tu internet.'); }
}

// ---------- color ----------
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const toHex = a => '#' + a.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => { const x = hex(a), y = hex(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)); };
const lum = c => { const [r, g, b] = hex(c).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * r + .7152 * g + .0722 * b; };
const rgba = (c, a) => { const [r, g, b] = hex(c); return `rgba(${r},${g},${b},${a})`; };

// ---------- estilos ----------
const P = (layout, bg, fill, radius, label, scale, gap, tw, ratio, x = {}) => ({ layout, bg, fill, radius, label, scale, gap, tw, ratio, alpha: 100, heroSize: 54, cols: 0, hero: true, mono: false, center: false, ink: false, ...x });
const PRESETS = [
  P(ROW, B_GLOW, F_CARD, 16, L_IN, 1.05, 16, 196, .66),
  P(ROW, B_MESH, F_GLASS, 30, L_IN, 1.08, 20, 210, .62),
  P(GRID, B_GLOW, F_CARD, 16, L_IN, 1.04, 16, 0, .66, { cols: 5, hero: false }),
  P(ROW, B_SPOT, F_SOLID, 10, L_IN, 1.15, 16, 150, 1.5, { heroSize: 44 }),
  P(ROW, B_SUNSET, F_TINT, 30, L_FOCUS, 1.2, 14, 118, 1, { heroSize: 72, center: true }),
  P(ROW, B_GLOW, F_TINT, 18, L_BELOW, 1.05, 20, 226, .56),
  P(GRID, B_BLACK, F_FLAT, 0, L_IN, 1.06, 6, 0, .75, { cols: 5, hero: false }),
  P(GRID, B_AURORA, F_SOLID, 26, L_BELOW, 1.14, 22, 0, 1, { cols: 6, hero: false, center: true }),
  P(GRID, B_NEON, F_OUTLINE, 8, L_IN, 1.07, 20, 0, .62, { cols: 5, hero: false, mono: true }),
  P(LIST, B_CRT, F_FLAT, 0, L_IN, 1, 6, 0, .5, { mono: true }),
  P(ROW, B_PASTEL, F_PASTEL, 36, L_IN, 1.1, 18, 190, .7, { ink: true }),
  P(ROW, B_AURORA, F_GLASS, 22, L_IN, 1.08, 20, 200, .6, { alpha: 80, heroSize: 60 }),
  P(LIST, B_GLOW, F_CARD, 14, L_IN, 1, 8, 0, .5)
];
function lookOf() {
  const l = { ...PRESETS[((num('home', 0) % 13) + 13) % 13] };
  l.size = Math.max(0, Math.min(2, num('cards', 1)));
  let v = num('lk_radius', 0); if (v > 0) l.radius = [0, 10, 22, 34, 60][v - 1];
  v = num('lk_fill', 0); if (v > 0) l.fill = v - 1;
  v = num('lk_alpha', 0); if (v > 0) l.alpha = [100, 70, 45][v - 1];
  v = num('lk_focus', 0); if (v > 0) l.scale = [1.03, 1.07, 1.16][v - 1];
  v = num('lk_label', 0); if (v > 0) l.label = v - 1;
  v = num('lk_gap', 0); if (v > 0) l.gap = [8, 18, 30][v - 1];
  v = num('lk_bgs', 0); if (v > 0) l.bg = [B_GLOW, B_MESH, B_AURORA, B_NEON, B_BLACK, B_SUNSET, B_SPOT, B_PASTEL][v - 1];
  v = num('lk_hero', 0); if (v === 1) l.hero = true; else if (v === 2) l.hero = false;
  if (l.fill === F_PASTEL) l.ink = true; else if (num('lk_fill', 0) > 0) l.ink = false;
  return l;
}
const sizeFactor = l => [.8, 1, 1.26][l.size];

// ---------- paleta ----------
let look, light = true, ACC = '#2864E6', PAPER = '#edf3fc';
const mq = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  look = lookOf();
  const mode = num('mode', 0);
  light = mode === 0 ? true : mode === 1 ? false : !mq.matches;
  if (look.bg !== B_GLOW) light = false;
  const a = ((num('accent', 5) % 6) + 6) % 6;
  ACC = (light ? ACC_LIGHT : ACC_DARK)[a];
  const r = document.documentElement.style, set = (k, v) => r.setProperty(k, v);
  let P2;
  if (light) P2 = { paper: '#EDF3FC', card: '#FFFFFF', line: '#DCE6F5', soft: '#E3EDFB', off: '#C3D3EA', text: '#0F1941', muted: '#526586' };
  else {
    const bg = TONES[((num('theme', 2) % 3) + 3) % 3];
    P2 = { paper: bg, card: bg === '#000000' ? '#0D0F14' : mix(bg, '#ffffff', .07), line: mix(bg, '#ffffff', .15), soft: mix(bg, '#ffffff', .11), off: mix(bg, '#ffffff', .26), text: '#F5F6F7', muted: '#98A0AD' };
  }
  PAPER = P2.paper;
  Object.entries(P2).forEach(([k, v]) => set('--' + k, v));
  set('--acc', ACC); set('--onacc', lum(ACC) < .3 ? '#ffffff' : '#101217');
  set('--r', look.radius + 'px'); set('--gap', look.gap + 'px'); set('--sc', look.scale);
  set('--al', look.alpha / 100); set('--al5', Math.max(look.alpha / 100, .5));
  const b = document.body.classList;
  b.toggle('dark', !light); b.toggle('scene', look.bg !== B_GLOW); b.toggle('crt', look.bg === B_CRT);
  window.portal.theme(mode === 0 ? 'light' : mode === 1 ? 'dark' : 'auto');
  window.portal.palette({ paper: P2.paper, card: P2.card, line: P2.line, soft: P2.soft, text: P2.text, muted: P2.muted, acc: ACC, onacc: lum(ACC) < .3 ? '#ffffff' : '#101217' });
}
mq.addEventListener('change', () => { if (num('mode', 0) === 2) refresh(); });

// ---------- íconos ----------
const IC = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  chev: '<path d="M6 9l6 6 6-6"/>',
  ring: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/>'
};
const ico = n => `<svg class="i" viewBox="0 0 24 24">${IC[n]}</svg>`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nameOf = u => { try { const h = new URL(u).hostname.replace(/^www\./, '').split('.'); const n = h.length > 1 ? h[h.length - 2] : h[0]; return n.charAt(0).toUpperCase() + n.slice(1); } catch { return u; } };
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
function norm(u) { u = (u || '').trim(); if (!u || /\s/.test(u)) return null; if (!/^https?:\/\//i.test(u)) u = 'https://' + u; try { const x = new URL(u); return x.hostname.includes('.') ? x.href.replace(/\/$/, '') : null; } catch { return null; } }
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2600); }

// ---------- fondo animado ----------
const cv = $('#bd'), cx = cv.getContext('2d');
let tint = null, bt = 0, bdTimer = 0;
function blob(x, y, r, color, alpha) { const g = cx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, rgba(color, alpha / 255)); g.addColorStop(1, rgba(color, 0)); cx.fillStyle = g; cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fill(); }
function drawBackdrop() {
  const dpr = devicePixelRatio || 1, w = innerWidth, h = innerHeight;
  if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const m = Math.max(w, h), t = bt, k = look.bg, sn = Math.sin, cs = Math.cos;
  const T = (c, x) => tint ? mix(c, tint, x) : c;
  if (k === B_MESH) {
    cx.fillStyle = '#05070F'; cx.fillRect(0, 0, w, h);
    blob(w * (.16 + .07 * sn(t)), h * (.22 + .08 * cs(t * .8)), m * .55, T('#2A63FF', .5), 192);
    blob(w * (.86 + .06 * cs(t * .7)), h * (.20 + .09 * sn(t * .9)), m * .5, '#FF2E93', 160);
    blob(w * (.52 + .1 * sn(t * .6)), h * (.98 + .05 * cs(t)), m * .55, '#12D8C4', 160);
    blob(w * (.92 + .04 * sn(t * 1.1)), h * (.86 + .06 * cs(t * .5)), m * .38, ACC, 144);
  } else if (k === B_AURORA) {
    const g = cx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#03121C'); g.addColorStop(.5, '#0A1030'); g.addColorStop(1, '#000'); cx.fillStyle = g; cx.fillRect(0, 0, w, h);
    cx.save(); cx.scale(2.4, 1);
    blob(w * (.22 + .05 * sn(t)) / 2.4, h * .08, m * .3, T('#1BE3A0', .4), 176);
    blob(w * (.30 + .06 * cs(t * .8)) / 2.4, h * .2, m * .26, '#8A4DFF', 144);
    cx.restore(); blob(w * .9, h, m * .4, '#2A63FF', 80);
  } else if (k === B_NEON) {
    cx.fillStyle = '#05020D'; cx.fillRect(0, 0, w, h);
    const vy = h * .46, g = cx.createLinearGradient(0, vy, 0, h); g.addColorStop(0, 'rgba(255,46,200,.4)'); g.addColorStop(1, 'rgba(255,46,200,0)'); cx.fillStyle = g; cx.fillRect(0, vy, w, h - vy);
    cx.strokeStyle = 'rgba(18,229,255,.25)'; cx.lineWidth = 1; cx.beginPath();
    for (let i = -12; i <= 12; i++) { cx.moveTo(w / 2, vy); cx.lineTo(w / 2 + i * w * .11, h); } cx.stroke();
    const sh = t % 1;
    for (let q = 0; q < 9; q++) { const f = (q + sh) / 9, y = vy + (h - vy) * f * f; cx.strokeStyle = `rgba(18,229,255,${(.31 * f + .06).toFixed(3)})`; cx.beginPath(); cx.moveTo(0, y); cx.lineTo(w, y); cx.stroke(); }
  } else if (k === B_CRT) {
    cx.fillStyle = '#020806'; cx.fillRect(0, 0, w, h); blob(w / 2, h / 2, m * .7, '#0F4A2A', 85);
    cx.fillStyle = 'rgba(0,255,112,.08)'; for (let y = 0; y < h; y += 4) cx.fillRect(0, y, w, 1);
  } else if (k === B_SPOT) {
    cx.fillStyle = '#06070B'; cx.fillRect(0, 0, w, h); blob(w * .5, -h * .05, m * .85, tint ? mix(ACC, tint, .7) : ACC, 102);
  } else if (k === B_PASTEL) {
    cx.fillStyle = '#15121B'; cx.fillRect(0, 0, w, h);
    blob(w * .1, h * .1, m * .5, '#B9A2FF', 85); blob(w * .95, h * .35, m * .4, '#FFB4A2', 64); blob(w * .5, h * 1.05, m * .5, '#9CE8C8', 64);
  } else if (k === B_SUNSET) {
    const g = cx.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#140A2E'); g.addColorStop(.5, T('#5B2380', .45)); g.addColorStop(1, '#0B2A5C'); cx.fillStyle = g; cx.fillRect(0, 0, w, h);
    blob(w * .8, h * .15, m * .4, '#FF9E5E', 85);
  } else { cx.fillStyle = '#000'; cx.fillRect(0, 0, w, h); }
}
function startBackdrop() {
  clearInterval(bdTimer);
  if (look.bg === B_GLOW) return;
  drawBackdrop();
  if ([B_MESH, B_AURORA, B_NEON].includes(look.bg) && !matchMedia('(prefers-reduced-motion: reduce)').matches)
    bdTimer = setInterval(() => { if (!document.hidden) { bt += .045; drawBackdrop(); } }, 70);
}
function setGlow(c) { document.documentElement.style.setProperty('--glow', c ? (light ? mix(PAPER, c, .1) : mix(PAPER, c, .35)) : PAPER); }

// ---------- inicio ----------
let items = [], cur = 0, U = 1, narrow = false;
function buildItems() {
  items = [];
  if (last) items.push({ name: 'Continuar', sub: last.name + ' · ' + hostOf(last.url), glyph: '↻', color: COLORS[7], act: () => openSite(last.url, last.name, last.color), resume: true, big: last.name });
  // Los favoritos van siempre primero (en el orden en que el dueño los marcó); después el resto, en el orden de la lista.
  const all = sites.map((s, i) => ({ url: s.url, key: favKey(s.url), item: { name: s.name || nameOf(s.url), sub: hostOf(s.url), glyph: (s.name || nameOf(s.url)).charAt(0).toUpperCase(), color: COLORS[((s.color % 8) + 8) % 8], act: () => openSite(s.url, s.name || nameOf(s.url), s.color), remove: () => removeSite(i), url: s.url } }));
  all.push({ url: FAV_IPTV, key: FAV_IPTV, item: { name: 'IPTV', sub: 'Listas M3U, Xtream y Stalker', glyph: '▶', color: COLORS[3], act: () => window.portal.openIptv(owner), url: FAV_IPTV } });
  const fav = all.filter(x => favs.includes(x.key)).sort((a, b) => favs.indexOf(a.key) - favs.indexOf(b.key));
  fav.concat(all.filter(x => !favs.includes(x.key))).forEach(x => { x.item.fav = favs.includes(x.key); items.push(x.item); });
  if (owner) items.push({ name: 'Agregar sitio', sub: 'Con un link', glyph: '+', color: COLORS[7], act: addSite, plus: true });
}
function openSite(url, name, color) {
  last = { url, name, color: color || 0 }; try { localStorage.setItem('last', JSON.stringify(last)); } catch {}
  window.portal.open(url, name);
}
function faceHTML(it, l, listMode) {
  const k = 'style="--k:' + (listMode ? 1 : sizeFactor(l) * (l.layout === GRID ? .9 : 1)) + '"';
  if (l.fill === F_CARD || listMode) {
    const av = `<div class="av" style="--c:${it.color}">${esc(it.glyph)}</div>`;
    if (listMode) return `<div class="face"></div><div class="in">${av}<div class="tx"><div class="nm">${esc(it.name)}</div><div class="sb">${esc(it.sub)}</div></div></div>`;
    return `<div class="face"></div><div class="in" ${k}>${av}<div class="nm">${esc(it.name)}</div><div class="sb">${esc(it.sub)}</div></div>`;
  }
  const showIn = l.label === L_IN;
  return `<div class="face"></div><div class="in" ${k}><div class="glyph">${esc(it.glyph)}</div>${showIn ? `<div class="nm">${esc(it.name)}</div>` : ''}</div>` +
    (l.label === L_BELOW ? `<div class="below" ${k}>${esc(it.name)}</div>` : l.label === L_FOCUS ? `<div class="fnm" ${k}>${esc(it.name)}</div>` : '');
}
function renderHome() {
  buildItems();
  const W = innerWidth / U, H = innerHeight / U;
  const l = look, ph = narrow, listMode = !ph && l.layout === LIST;
  const lay = ph ? GRID : l.layout, hero = !ph && l.hero, ctr = !ph && l.center;
  const extra = (l.label === L_BELOW || l.label === L_FOCUS) ? 32 : 0, pad = ph ? 18 : 48;
  document.documentElement.style.setProperty('--pad', pad + 'px');
  const home = $('#home'); home.innerHTML = '';
  const mk = (it, i, w, h, cls = '') => {
    const b = document.createElement('button'); b.className = `tile f${l.fill} ${cls}${ctr && lay !== LIST ? ' ctr' : ''}${l.mono ? ' mono' : ''}`; b.dataset.i = i;
    b.style.setProperty('--c', it.color); b.style.setProperty('--n', Math.min(i, 14));
    if (w) { b.style.width = w + 'px'; b.style.height = h + 'px'; }
    b.innerHTML = faceHTML(it, l, listMode);
    b.addEventListener('mouseenter', () => focusTile(i, false)); b.addEventListener('focus', () => focusTile(i, false));
    b.addEventListener('click', it.act);
    if (it.url && owner) {
      const st = document.createElement('span'); st.className = 'star' + (it.fav ? ' on' : ''); st.textContent = it.fav ? '★' : '☆'; st.title = it.fav ? 'Quitar de favoritos' : 'Agregar a favoritos';
      st.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); toggleFav(it.url); });
      b.appendChild(st);
    }
    if (it.remove && owner) b.addEventListener('contextmenu', e => { e.preventDefault(); it.remove(); });
    return b;
  };
  const heroEl = () => { const h = document.createElement('div'); h.className = 'hero' + (ctr ? ' center' : '') + (l.mono ? ' mono' : ''); h.style.setProperty('--hs', l.heroSize + 'px'); h.innerHTML = '<h1 id="hn"></h1><p id="hu"></p>'; return h; };
  const big = document.createElement('div'); big.className = 'big'; big.id = 'big'; big.style.display = ph ? 'none' : ''; home.appendChild(big);
  if (!items.length) { home.insertAdjacentHTML('beforeend', '<div class="empty" style="padding:30px var(--pad)">Todavía no hay apps en la lista.</div>'); cur = 0; return; }
  if (lay === LIST) {
    const sp = document.createElement('div'); sp.className = 'split';
    const list = document.createElement('div'); list.className = 'list';
    items.forEach((it, i) => list.appendChild(mk(it, i, 0, 0, 'lrow' + (l.mono ? ' mono' : ''))));
    sp.appendChild(list); sp.appendChild(heroEl()); home.appendChild(sp);
  } else if (lay === GRID) {
    if (hero) { const hh = heroEl(); hh.style.height = '120px'; hh.style.flex = 'none'; home.appendChild(hh); }
    const rows = document.createElement('div'); rows.className = 'rows gridwrap' + (ctr ? ' center' : '');
    const cols = ph ? (W < 500 ? 2 : W < 800 ? 3 : 4) : Math.max(3, l.cols + (l.size === 0 ? 1 : l.size === 2 ? -1 : 0));
    const gw = Math.floor((W - 2 * pad - (cols - 1) * l.gap) / cols), gh = Math.round(gw * l.ratio) + extra;
    const g = document.createElement('div'); g.className = 'grid'; g.style.gridTemplateColumns = `repeat(${cols},${gw}px)`; g.style.rowGap = (l.gap + (extra ? 22 : 0)) + 'px'; g.dataset.cols = cols;
    items.forEach((it, i) => { const b = mk(it, i, gw, gh - extra); g.appendChild(b); });
    rows.appendChild(g); home.appendChild(rows);
    if (!hero && !ph) { /* sin título */ }
  } else {
    const hh = heroEl(); hh.style.flex = '1'; home.appendChild(hh);
    const row = document.createElement('div'); row.className = 'row' + (ctr ? ' center' : ''); row.id = 'row';
    const w = Math.round(l.tw * sizeFactor(l)), h = Math.round(w * l.ratio);
    row.style.paddingBottom = (30 + extra) + 'px';
    items.forEach((it, i) => row.appendChild(mk(it, i, w, h)));
    const wrap = document.createElement('div'); wrap.className = 'rowwrap'; wrap.appendChild(row);
    const nb = (cls, d, svg) => { const b = document.createElement('button'); b.className = 'navb ' + cls; b.setAttribute('aria-label', d < 0 ? 'Ver anteriores' : 'Ver más'); b.innerHTML = svg; b.onclick = () => row.scrollBy({ left: d * row.clientWidth * .8, behavior: 'smooth' }); wrap.appendChild(b); return b; };
    const bl = nb('l', -1, '<svg class="i" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>'), br = nb('r', 1, '<svg class="i" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>');
    const upd = () => { bl.hidden = row.scrollLeft < 8; br.hidden = row.scrollLeft + row.clientWidth >= row.scrollWidth - 8; };
    row.addEventListener('scroll', upd, { passive: true });
    // La rueda del mouse (vertical) mueve la fila hacia los lados.
    row.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); row.style.scrollBehavior = 'auto'; row.scrollLeft += e.deltaY; row.style.scrollBehavior = ''; } }, { passive: false });
    // Arrastrar con el mouse también la mueve.
    let dx0 = null, sl0 = 0, moved = false;
    row.addEventListener('mousedown', e => { if (e.button === 0) { dx0 = e.clientX; sl0 = row.scrollLeft; moved = false; } });
    addEventListener('mousemove', e => { if (dx0 !== null) { const d = e.clientX - dx0; if (Math.abs(d) > 6) { moved = true; row.style.scrollBehavior = 'auto'; row.scrollLeft = sl0 - d; } } });
    addEventListener('mouseup', () => { dx0 = null; row.style.scrollBehavior = ''; setTimeout(() => { moved = false; }, 0); });
    row.addEventListener('click', e => { if (moved) { e.stopPropagation(); e.preventDefault(); } }, true);
    home.appendChild(wrap); requestAnimationFrame(upd); setTimeout(upd, 400);
  }
  // foco inicial: el último sitio usado, o el primero
  let t = last ? items.findIndex(x => x.url && x.url === last.url) : -1;
  if (t < 0) t = items[0].resume && items.length > 1 ? 1 : 0;
  cur = t; paintFocus(false);
}
function paintFocus(scroll) {
  const tiles = [...document.querySelectorAll('.tile')]; tiles.forEach((t, i) => t.classList.toggle('on', i === cur));
  const it = items[cur]; if (!it) return;
  const hn = $('#hn'); if (hn) { hn.textContent = it.name; $('#hu').textContent = it.sub; }
  const b = $('#big'); if (b) b.textContent = (it.big || it.name).charAt(0).toUpperCase();
  setGlow(it.color); tint = it.color; if (look.bg === B_SPOT || look.bg === B_SUNSET) drawBackdrop();
  if (scroll && tiles[cur]) tiles[cur].scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
}
function focusTile(i, scroll) { if (cur === i && document.querySelector('.tile.on')) return; cur = i; paintFocus(scroll); }
function topBar() {
  const t = $('#top'); t.className = narrow ? 'n' : '';
  t.innerHTML = `<div class="brand"><img class="mk" src="brand.svg" alt=""><span>Portal</span></div>
  <label class="search">${ico('search')}<input id="q" placeholder="Ir a una página" autocomplete="off" spellcheck="false"></label>
  <div class="sp"></div><span id="clock"></span>
  <button class="btn ${narrow ? 'ic' : ''}" id="bD" title="Pantalla dividida" aria-label="Pantalla dividida"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2.500"/><path d="M12 4v16"/></svg>${narrow ? '' : '<span>Dividir pantalla</span>'}</button>
  <button class="btn ${narrow ? 'ic' : ''}" id="bC" title="Personalizar" aria-label="Personalizar">${ico('sliders')}${narrow ? '' : '<span>Personalizar</span>'}</button>
  <button class="btn ${narrow ? 'ic' : ''}" id="bS" title="Ajustes" aria-label="Ajustes">${ico('gear')}${narrow ? '' : '<span>Ajustes</span>'}</button>`;
  $('#bD').onclick = openSplitDialog; $('#bC').onclick = openCustomize; $('#bS').onclick = openSettings;
  $('#q').addEventListener('keydown', e => { if (e.key === 'Enter') { const u = norm(e.target.value); if (u) { e.target.value = ''; openSite(u, nameOf(u)); } else toast('Escribe una dirección, por ejemplo kick.com'); } else if (e.key === 'ArrowDown') { e.preventDefault(); e.target.blur(); const t = document.querySelector('.tile.on'); if (t) t.focus({ preventScroll: true }); } });
  tickClock();
}
function tickClock() { const c = $('#clock'); if (!c) return; c.style.display = flag('clock', true) && !narrow ? '' : 'none'; c.textContent = new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false }); }
setInterval(tickClock, 20000);
function foot() {
  $('#foot').innerHTML = (flag('help', true) ? '<span>' + (narrow ? '' : 'Flechas para moverte · Enter abre · Ctrl/Cmd+H vuelve al inicio') + '</span>' : '<span></span>') + '<span>Made by Matías Vásquez Gatica</span>';
}
function layoutMetrics() {
  narrow = innerWidth < 700;
  U = narrow ? 1 : Math.max(.85, Math.min(1.5, innerWidth / 1180));
  $('#app').style.zoom = U;
  $('#app').style.height = (innerHeight / U) + 'px';
}
function refresh() { if (typeof cineOn === 'function' && cineOn()) { clearInterval(bdTimer); cineRefresh(); if (panelOpen) renderPanel(); return; } document.body.classList.remove('cine', 'lite'); applyTheme(); layoutMetrics(); topBar(); renderHome(); foot(); startBackdrop(); if (panelOpen) renderPanel(); }
let rz = 0; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (typeof cineOn === 'function' && cineOn()) { cineRender(); return; } layoutMetrics(); topBar(); renderHome(); foot(); drawBackdrop(); }, 90); });

// ---------- teclado ----------
addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (!$('#modal').hidden) { closeModal(null); return; } if (panelOpen) { closePanel(); return; } }
  if (e.target.matches && e.target.matches('input')) return;
  if (!$('#modal').hidden || panelOpen && e.key.startsWith('Arrow')) return;
  if (typeof cineOn === 'function' && cineOn()) { cineKey(e); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l' || e.key === '/') { e.preventDefault(); $('#q').focus(); return; }
  if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey && !e.altKey && owner && items[cur] && items[cur].url) { e.preventDefault(); toggleFav(items[cur].url); return; }
  const g = document.querySelector('.grid'), cols = g ? +g.dataset.cols : 1, list = !!document.querySelector('.list');
  let n = cur;
  if (e.key === 'ArrowRight') n = list ? cur : cur + 1; else if (e.key === 'ArrowLeft') n = list ? cur : cur - 1;
  else if (e.key === 'ArrowDown') n = g ? cur + cols : list ? cur + 1 : cur; else if (e.key === 'ArrowUp') n = g ? cur - cols : list ? cur - 1 : cur;
  else return;
  e.preventDefault(); n = Math.max(0, Math.min(items.length - 1, n));
  const t = document.querySelectorAll('.tile')[n]; if (t) { cur = n; t.focus({ preventScroll: true }); paintFocus(true); t.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); }
});

// ---------- diálogos ----------
let modalRes = null;
function ask(title, text, { input = false, value = '', ok = 'Aceptar', danger = false } = {}) {
  return new Promise(res => {
    modalRes = res; const m = $('#modal'); m.hidden = false;
    m.innerHTML = `<div class="dlg"><h2>${esc(title)}</h2><p>${esc(text)}</p>${input ? `<input id="mi" autocomplete="off" spellcheck="false" value="${esc(value)}">` : ''}<div class="bt"><button class="btn" id="mn">Cancelar</button><button class="btn ${danger ? 'danger' : 'primary'}" id="mo">${esc(ok)}</button></div></div>`;
    const done = () => closeModal(input ? $('#mi').value.trim() : true);
    $('#mn').onclick = () => closeModal(null); $('#mo').onclick = done;
    m.onmousedown = e => { if (e.target === m) closeModal(null); };
    if (input) { const i = $('#mi'); i.focus(); i.select(); i.onkeydown = e => { if (e.key === 'Enter') done(); }; } else $('#mo').focus();
  });
}
// ---------- pantalla dividida ----------
function openSplitDialog() {
  if (!sites.length) { toast('Primero agrega sitios a la lista'); return; }
  let st = {}; try { st = JSON.parse(localStorage.getItem('split') || '{}'); } catch {}
  let lay = ['h', 'v', 'q'].includes(st.lay) ? st.lay : 'h', pick = Array.isArray(st.pick) ? st.pick : [];
  const m = $('#modal'); m.hidden = false;
  const draw = () => {
    const n = lay === 'q' ? 4 : 2;
    const opt = i => sites.map((s, k) => `<option value="${k}"${(pick[i] != null ? pick[i] : i % sites.length) === k ? ' selected' : ''}>${esc(s.name || nameOf(s.url))}</option>`).join('');
    m.innerHTML = `<div class="dlg" style="width:min(460px,92vw)"><h2>Pantalla dividida</h2><p>Mira varios sitios a la vez. Cada panel tiene su volumen y su silencio.</p>
      <div class="bt" style="justify-content:flex-start;gap:8px;margin:0 0 12px"><button class="btn ${lay === 'h' ? 'primary' : ''}" data-l="h">2 lado a lado</button><button class="btn ${lay === 'v' ? 'primary' : ''}" data-l="v">2 arriba y abajo</button><button class="btn ${lay === 'q' ? 'primary' : ''}" data-l="q">4 paneles</button></div>
      ${Array.from({ length: n }, (_, i) => `<label style="display:flex;gap:10px;align-items:center;margin:8px 0"><span style="width:62px">Panel ${i + 1}</span><select data-p="${i}" style="flex:1;padding:9px 10px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--text);font:inherit">${opt(i)}</select></label>`).join('')}
      <div class="bt"><button class="btn" id="sn">Cancelar</button><button class="btn primary" id="so">Abrir</button></div></div>`;
    m.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { m.querySelectorAll('select').forEach(s => { pick[+s.dataset.p] = +s.value; }); lay = b.dataset.l; draw(); });
    $('#sn').onclick = () => closeModal(null);
    $('#so').onclick = () => {
      m.querySelectorAll('select').forEach(s => { pick[+s.dataset.p] = +s.value; });
      const list = Array.from({ length: n }, (_, i) => sites[pick[i]]).filter(Boolean).map(s => ({ url: s.url, name: s.name || nameOf(s.url) }));
      try { localStorage.setItem('split', JSON.stringify({ lay, pick })); } catch {}
      closeModal(null); window.portal.openSplit(lay, list);
    };
  };
  m.onmousedown = e => { if (e.target === m) closeModal(null); };
  draw();
}
function closeModal(v) { $('#modal').hidden = true; $('#modal').innerHTML = ''; if (modalRes) { const r = modalRes; modalRes = null; r(v); } }

// ---------- lista compartida ----------
async function loadSites() {
  try { const r = await fetch(API + '?t=' + Date.now()); if (!r.ok) throw 0; const j = await r.json(); sites = j.sites || []; localStorage.setItem('sites', JSON.stringify(sites)); if (Array.isArray(j.favs)) { favs = j.favs.filter(x => typeof x === 'string'); localStorage.setItem('favs', JSON.stringify(favs)); } window.lastLoad = j; if (typeof cineLoaded === 'function') cineLoaded(j); } catch {}
  buildItems(); if (typeof cineOn === 'function' && cineOn()) cineRender(); else renderHome();
}
async function saveSites() {
  try {
    const r = await fetch(API, { method: 'PUT', headers: { 'X-Owner-Key': owner, 'Content-Type': 'application/json' }, body: JSON.stringify(typeof secs === 'undefined' ? { version: 1, sites } : { version: 1, sites, sections: secs, iptv: iptvX }) });
    if (r.status === 403) { toast('El código ya no es válido'); owner = ''; localStorage.removeItem('owner'); } else if (!r.ok) throw 0; else { localStorage.setItem('sites', JSON.stringify(sites)); toast('Lista publicada'); }
  } catch { toast('No pude guardar. Revisa tu internet.'); await loadSites(); }
  refresh();
}
async function removeSite(i) { const s = sites[i]; if (await ask('Quitar ' + (s.name || nameOf(s.url)), 'Se quitará de todos los aparatos.', { ok: 'Quitar', danger: true })) { sites.splice(i, 1); saveSites(); } }
// sec: la sección donde va la página nueva (desde «Agregar páginas» de una sección). Sin sec, en el inicio nuevo se pregunta.
async function addSite(sec) {
  const t = await ask(typeof sec === 'string' ? 'Página nueva en ' + sec : 'Agregar sitio', 'Escribe la dirección, por ejemplo kick.com', { input: true, ok: 'Agregar' }); if (t === null) return;
  const u = norm(t); if (!u) { toast('Esa dirección no es válida'); return; }
  const n = nameOf(u), dup = sites.find(s => s.url.toLowerCase() === u.toLowerCase());
  if (typeof sec !== 'string' && typeof cineOn === 'function' && cineOn() && secs.length) {
    sec = await chooseSec(dup ? dup.name || n : n); if (sec === null) return;
    if (sec === '+') { sec = await newSec(true); if (!sec) return; }
  }
  if (dup) {
    // Ya estaba: si se eligió una sección, se suma a esa sección (sigue en las que ya tenía) en vez de duplicarla.
    const k = favKey(dup.url), inS = typeof secsOf === 'function' && secsOf(k, cineItems()).includes(sec);
    if (sec && !inS && typeof addToSec === 'function') { snap(); addToSec(sec, k); saveLocal(); saveSites(); toast('Ya estaba en la lista: la agregué a ' + sec); }
    else toast(sec ? 'Ya está en ' + sec : 'Ya está en la lista');
    return;
  }
  let h = 0; for (const c of n) h = (h * 31 + c.charCodeAt(0)) | 0;
  const s = { name: n, url: u, color: Math.abs(h) % 8 }; if (sec) s.sec = sec;
  sites.push(s); if (sec && typeof addToSec === 'function') addToSec(sec, favKey(u)); if (typeof saveLocal === 'function') saveLocal(); saveSites();
}
async function ownerLogin() {
  const c = await ask('Código de dueño', 'Escribe tu código para agregar y quitar apps.', { input: true, ok: 'Entrar' }); if (!c) return;
  try { const r = await fetch(API + '?check=1', { headers: { 'X-Owner-Key': c.toUpperCase() } }); if (r.ok) { owner = c.toUpperCase(); localStorage.setItem('owner', owner); toast('Listo: eres el dueño'); refresh(); } else toast('Ese código no es válido'); }
  catch { toast('No pude revisar el código. Revisa tu internet.'); }
}

// ---------- paneles ----------
let panelOpen = false, panelKind = '', openDD = '', devList = null;
function openPanel(kind) { panelKind = kind; const first = !panelOpen; panelOpen = true; $('#scrim').hidden = false; $('#panel').hidden = false; $('#scrim').onclick = closePanel; if (first) { $('#panel').style.animation = 'none'; void $('#panel').offsetWidth; $('#panel').style.animation = ''; } renderPanel(); }
function closePanel() { panelOpen = false; $('#scrim').hidden = true; $('#panel').hidden = true; openDD = ''; const t = document.querySelector('.tile.on'); if (t) t.focus({ preventScroll: true }); }
const openCustomize = () => openPanel('c'), openSettings = () => openPanel('s');
function renderPanel() {
  const p = $('#panel'), keep = p.querySelector('.pb') ? p.querySelector('.pb').scrollTop : 0, fk = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.k : '';
  const title = panelKind === 'c' ? 'Personalizar' : panelKind === 'd' ? 'Aparatos' : 'Ajustes';
  const sub = panelKind === 'c' ? 'Los cambios se ven al instante en el inicio.' : panelKind === 'd' ? 'Teles y celulares que usan tu lista.' : 'Cuenta, bloqueo y actualizaciones.';
  p.innerHTML = `<div class="ph"><div><h2>${title}</h2><p>${sub}</p></div><button class="btn ic" id="px" aria-label="Cerrar">${ico('close')}</button></div><div class="pb" id="pb"></div>`;
  $('#px').onclick = closePanel;
  const pb = $('#pb');
  if (panelKind === 'c') customizeBody(pb); else if (panelKind === 'd') devicesBody(pb); else settingsBody(pb);
  pb.scrollTop = keep; if (fk) { const e = pb.querySelector(`[data-k="${fk}"]`); if (e) e.focus({ preventScroll: true }); }
}
function sec(pb, title, delay) { const s = document.createElement('section'); s.className = 'sec'; s.style.animationDelay = delay * 60 + 'ms'; s.innerHTML = `<h3>${esc(title)}</h3>`; pb.appendChild(s); return s; }
function ctl(s, label, help) { const c = document.createElement('div'); c.className = 'ctl'; c.innerHTML = `<label>${esc(label)}</label>${help ? `<div class="hp">${esc(help)}</div>` : ''}`; s.appendChild(c); return c; }
function set(k, v) { put(k, v); refresh(); }
function chips(s, label, key, opts, def) {
  const c = ctl(s), cur2 = num(key, def); c.innerHTML = `<label>${esc(label)}</label><div class="chips"></div>`;
  opts.forEach((o, i) => { const b = document.createElement('button'); b.className = 'chip' + (i === cur2 ? ' sel' : ''); b.textContent = o; b.dataset.k = key + ':' + i; b.onclick = () => set(key, i); c.querySelector('.chips').appendChild(b); });
}
function swatches(s) {
  const c = ctl(s, 'Color de acento'), w = document.createElement('div'); w.className = 'sw'; c.appendChild(w);
  const a = ((num('accent', 5) % 6) + 6) % 6;
  (light ? ACC_LIGHT : ACC_DARK).forEach((col, i) => { const b = document.createElement('button'); b.className = 'swb' + (i === a ? ' sel' : ''); b.style.setProperty('--c', col); b.title = ACC_NAMES[i]; b.setAttribute('aria-label', ACC_NAMES[i]); b.dataset.k = 'accent:' + i; b.innerHTML = i === a ? ico('check') : ''; b.onclick = () => set('accent', i); w.appendChild(b); });
}
function dropdown(s, label, key, opts, def, help) {
  const c = ctl(s, label, help), cur2 = ((num(key, def) % opts.length) + opts.length) % opts.length, isOpen = openDD === key;
  const b = document.createElement('button'); b.className = 'dd' + (isOpen ? ' open' : ''); b.dataset.k = key + ':h'; b.innerHTML = `<span>${esc(opts[cur2])}</span>${ico('chev')}`;
  b.onclick = () => { openDD = openDD === key ? '' : key; renderPanel(); if (openDD) setTimeout(() => { const o = $('#pb .opts'); if (o) { o.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); const sel = o.querySelector('.sel'); if (sel) sel.scrollIntoView({ block: 'nearest' }); } }, 30); };
  c.appendChild(b);
  if (isOpen) { const o = document.createElement('div'); o.className = 'opts'; opts.forEach((t, i) => { const x = document.createElement('button'); x.className = 'opt' + (i === cur2 ? ' sel' : ''); x.dataset.k = key + ':' + i; x.innerHTML = `<span>${esc(t)}</span>${i === cur2 ? ico('check') : ''}`; x.onclick = () => { openDD = ''; set(key, i); }; o.appendChild(x); }); c.appendChild(o); }
}
function toggle(s, label, key, def, fn) {
  const c = document.createElement('div'); c.className = 'ctl'; const on = fn ? fn.get() : flag(key, def);
  c.innerHTML = `<button class="tg" data-k="${key}:t"><span>${esc(label)}</span><span class="sw2 ${on ? 'on' : ''}"></span></button>`;
  c.firstChild.onclick = () => { if (fn) fn.set(!on); else { put(key, !on); } refresh(); }; s.appendChild(c);
}
function customizeBody(pb) {
  if (typeof cineOn === 'function') srow(sec(pb, 'Portal Cine', 0), 'Volver al inicio nuevo', 'Imagen grande, secciones e imágenes por página.', '›', () => { put('cine', true); closePanel(); refresh(); });
  const a = sec(pb, 'Colores', 0);
  chips(a, 'Modo', 'mode', ['Claro', 'Oscuro', 'Del aparato'], 0); swatches(a); chips(a, 'Tono del modo oscuro', 'theme', ['Pizarra', 'Negro', 'Medianoche'], 2);
  const b = sec(pb, 'Inicio', 1);
  dropdown(b, 'Estilo', 'home', NAMES, 0, HELP[num('home', 0) % 13]);
  chips(b, 'Tamaño de las tarjetas', 'cards', ['Chicas', 'Medianas', 'Grandes'], 1);
  chips(b, 'Título grande', 'lk_hero', ['Del estilo', 'Mostrar', 'Ocultar'], 0);
  toggle(b, 'Reloj', 'clock', true); toggle(b, 'Ayuda bajo las apps', 'help', true);
  const same = 'Del estilo', c = sec(pb, 'Tarjetas', 2);
  dropdown(c, 'Forma', 'lk_radius', [same, 'Cuadradas', 'Suaves', 'Redondas', 'Muy redondas', 'Píldora'], 0);
  dropdown(c, 'Material', 'lk_fill', [same, 'Sólido', 'Vidrio', 'Oscuro con color', 'Contorno de luz', 'Pastel', 'Plano', 'Tarjeta'], 0);
  dropdown(c, 'Transparencia', 'lk_alpha', [same, 'Opaca', 'Suave', 'Muy transparente'], 0);
  dropdown(c, 'Efecto al enfocar', 'lk_focus', [same, 'Discreto', 'Normal', 'Grande'], 0);
  dropdown(c, 'Nombre de la app', 'lk_label', [same, 'Dentro', 'Debajo', 'Solo al enfocar', 'Ninguno'], 0);
  dropdown(c, 'Espacio entre tarjetas', 'lk_gap', [same, 'Pegadas', 'Normal', 'Amplio'], 0);
  const d = sec(pb, 'Fondo', 3);
  dropdown(d, 'Escenario', 'lk_bgs', [same, 'Brillo suave', 'Luces de color', 'Aurora', 'Rejilla neón', 'Negro', 'Atardecer', 'Foco', 'Pastel'], 0);
  const bt = document.createElement('div'); bt.className = 'btns';
  bt.innerHTML = '<button class="btn" id="rs">Volver al estilo original</button><button class="btn primary" id="ra">Todos los ajustes</button>';
  pb.appendChild(bt);
  $('#rs').onclick = () => { ['home', 'cards', 'lk_hero', 'lk_radius', 'lk_fill', 'lk_alpha', 'lk_focus', 'lk_label', 'lk_gap', 'lk_bgs'].forEach(k => delete S[k]); put('home', 0); openDD = ''; refresh(); toast('Estilo original'); };
  $('#ra').onclick = openSettings;
}
function srow(parent, t, s, v, fn) { const e = document.createElement(fn ? 'button' : 'div'); e.className = 'srow'; e.innerHTML = `<div class="t"><b style="font-weight:440">${esc(t)}</b>${s ? `<span>${esc(s)}</span>` : ''}</div><div class="v">${v || ''}</div>`; if (fn) e.onclick = fn; parent.appendChild(e); return e; }
async function settingsBody(pb) {
  const a = sec(pb, 'Cuenta', 0);
  srow(a, 'Código de dueño', owner ? 'Puedes agregar y quitar apps de la lista.' : 'Para agregar y quitar apps de la lista compartida.', owner ? 'Activo' : 'Entrar', async () => { if (owner) { if (await ask('Salir de dueño', 'Dejarás de poder cambiar la lista.', { ok: 'Salir', danger: true })) { owner = ''; localStorage.removeItem('owner'); refresh(); } } else ownerLogin(); });
  if (owner) srow(a, 'Aparatos', 'Teles y celulares que usan tu lista.', '›', () => { panelKind = 'd'; devList = null; renderPanel(); });
  const b = sec(pb, 'Navegación', 1);
  const ab = await window.portal.getAdblock();
  toggle(b, 'Bloquear anuncios y pop-ups', 'adblock', true, { get: () => ab, set: v => window.portal.setAdblock(v) });
  const c = sec(pb, 'Esta app', 2);
  const ver = await window.portal.version();
  srow(c, 'Versión', '', ver);
  srow(c, 'Buscar actualizaciones', 'Se instalan solas; esto fuerza la revisión.', 'Revisar', async () => { toast('Buscando…'); const r = await window.portal.checkUpdate(); toast(r); });
  if (typeof cineOn === 'function' && cineOn()) srow(c, 'Editar el inicio', 'Imágenes, secciones, colores, letra y fondo.', '›', () => { closePanel(); cineEdit('theme'); });
  else srow(c, 'Personalizar', 'Colores, estilo, tarjetas y fondo.', '›', openCustomize);
  if (panelKind === 's' && !$('#pb').contains(b)) return;
}
async function devicesBody(pb) {
  const bk = document.createElement('button'); bk.className = 'btn'; bk.textContent = '‹ Ajustes'; bk.onclick = () => { panelKind = 's'; renderPanel(); }; pb.appendChild(bk);
  const box = document.createElement('div'); pb.appendChild(box); box.innerHTML = '<div class="empty">Buscando…</div>';
  try {
    const r = await fetch(API + '?devices=1', { headers: { 'X-Owner-Key': owner } }); if (!r.ok) throw 0; const list = (await r.json()).devices || [];
    box.innerHTML = ''; if (!list.length) box.innerHTML = '<div class="empty">Ningún aparato todavía.</div>';
    const s = document.createElement('section'); s.className = 'sec'; box.appendChild(s);
    list.forEach(d => { const row = srow(s, (d.name ? d.name + ' · ' : '') + d.model, (d.kind === 'tv' ? 'Tele' : 'Celular') + ' · ' + d.version, '<button class="btn danger">Quitar</button>'); row.querySelector('button').onclick = async () => { if (await ask('Quitar aparato', d.model + '. Si vuelve a abrir la app, reaparece.', { ok: 'Quitar', danger: true })) { await fetch(API + '?device=' + encodeURIComponent(d.id), { method: 'DELETE', headers: { 'X-Owner-Key': owner } }); renderPanel(); } }; });
  } catch { box.innerHTML = '<div class="empty">No pude traer los aparatos.</div>'; }
}

// ---------- actualización ----------
// Aviso flotante abajo a la derecha (se ve encima del inicio nuevo y del de antes). info null = se quita.
let updClosed = '';
function showUpdate(info) {
  let u = $('#cupd');
  if (!info || !info.text) { if (u) u.hidden = true; return; }
  if (updClosed === info.text) return;
  if (!u) { u = document.createElement('div'); u.id = 'cupd'; u.setAttribute('role', 'status'); document.body.appendChild(u); }
  const sp = !info.ready && /^Descargando/.test(info.text), warn = !info.ready && !sp;
  const svg = info.ready ? '<path d="M5 12.5l4.5 4.5L19 7.5"/>' : warn ? '<path d="M12 8v5M12 16.5v.5"/><circle cx="12" cy="12" r="9"/>' : '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/>';
  u.innerHTML = `<div class="ic${sp ? ' spin' : ''}"><svg viewBox="0 0 24 24">${svg}</svg></div><div class="tx"><b>${info.ready ? 'Actualización lista' : warn ? 'Actualización' : 'Actualizando Portal'}</b><p>${esc(info.text)}</p>${sp ? '<div class="bar"><i></i></div>' : ''}${info.ready ? '<div class="ac"><button class="pri" id="ui">Reiniciar y actualizar</button><button id="ul">Al cerrar Portal</button></div>' : ''}</div><button class="x" id="ux" title="Cerrar aviso" aria-label="Cerrar aviso">×</button>`;
  u.hidden = false;
  if (info.ready) { $('#ui').onclick = () => window.portal.installUpdate(); $('#ul').onclick = () => { updClosed = info.text; u.hidden = true; toast('Se instala sola cuando cierres Portal'); }; }
  $('#ux').onclick = () => { updClosed = info.text; u.hidden = true; };
}
window.portal.onUpdate(showUpdate);
if (window.portal.getUpdate) window.portal.getUpdate().then(showUpdate).catch(() => {});

refresh(); loadSites();
