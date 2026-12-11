const { app, BrowserWindow, WebContentsView, Menu, ipcMain, shell, session, nativeTheme, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn, execFile } = require('child_process');
const { Readable } = require('stream');
const { ElectronBlocker } = require('@ghostery/adblocker-electron');
const B = require('./block.js');

const REPO = 'MatiasVasquez23/portal-desktop';
const BAR = 46;
const SITES = 'persist:sites';

let win = null, homeView = null, barView = null, siteView = null, siteName = '';
let blocker = null, siteUrl = '', pendingOpen = null, palette = null, fsBySite = false, updateInfo = null;

// ---- ajustes del escritorio (bloqueo, tamaño de ventana) ----
const cfgFile = () => path.join(app.getPath('userData'), 'desktop.json');
let cfg = {};
function loadCfg() { try { cfg = JSON.parse(fs.readFileSync(cfgFile(), 'utf8')); } catch { cfg = {}; } }
function saveCfg() { try { fs.writeFileSync(cfgFile(), JSON.stringify(cfg)); } catch {} }

const prefs = (extra = {}) => ({ preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, ...extra });

function layout() {
  if (!win) return;
  // Se mide la zona real de contenido (en Windows cambia al ocultarse la barra de menú) y no el tamaño anterior.
  const cb = win.contentView.getBounds();
  const w = cb.width || win.getContentSize()[0], h = cb.height || win.getContentSize()[1];
  homeView.setBounds({ x: 0, y: 0, width: w, height: h });
  if (siteView) {
    const full = win.isFullScreen();
    barView.setVisible(!full);
    barView.setBounds({ x: 0, y: 0, width: w, height: BAR });
    siteView.setBounds({ x: 0, y: full ? 0 : BAR, width: w, height: full ? h : h - BAR });
  }
}
// Windows termina de cambiar el tamaño un instante después del aviso: se vuelve a acomodar para no dejar franjas.
function relayout() { layout(); [50, 160, 400, 900].forEach(ms => setTimeout(() => { if (win) layout(); }, ms)); }
function fullscreenColor() { if (win) win.setBackgroundColor(win.isFullScreen() ? '#000000' : '#edf3fc'); }

function createWindow() {
  loadCfg();
  const b = cfg.bounds || { width: 1180, height: 780 };
  win = new BrowserWindow({
    ...b, minWidth: 360, minHeight: 480, title: 'Portal', backgroundColor: '#edf3fc', autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png')
  });
  if (cfg.max) win.maximize();
  homeView = new WebContentsView({ webPreferences: prefs() });
  win.contentView.addChildView(homeView);
  homeView.webContents.loadFile(path.join(__dirname, 'home.html'));
  homeView.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  barView = new WebContentsView({ webPreferences: prefs() });
  barView.webContents.loadFile(path.join(__dirname, 'bar.html'));
  win.on('resize', layout);
  ['enter-full-screen', 'leave-full-screen', 'maximize', 'unmaximize', 'restore', 'resized'].forEach(ev => win.on(ev, () => { fullscreenColor(); relayout(); }));
  if (process.platform === 'win32') win.setMenuBarVisibility(false);
  win.on('close', () => { cfg.max = win.isMaximized(); if (!win.isMaximized() && !win.isFullScreen()) cfg.bounds = win.getBounds(); saveCfg(); });
  win.on('closed', () => { win = null; homeView = barView = siteView = null; });
  layout();
}

function same(a, b) {
  try { const h = u => new URL(u).hostname.replace(/^www\./, '').split('.').slice(-2).join('.'); return h(a) === h(b); } catch { return false; }
}
const sendBar = () => {
  if (!barView || !siteView) return;
  const wc = siteView.webContents;
  barView.webContents.send('bar-state', { title: siteName, url: wc.getURL(), back: wc.navigationHistory.canGoBack(), fwd: wc.navigationHistory.canGoForward(), full: !!(win && win.isFullScreen()), shield: shieldOn(), blocked: blockedCount });
};

function openSite(url, name) {
  if (!win || !/^https?:\/\//i.test(url)) return;
  // Ninguna página parte antes de tener el bloqueo listo.
  if (!blockReady) { pendingOpen = [url, name]; return; }
  closeSite(false);
  siteUrl = url; blockedCount = 0; landing = true; seen.clear();
  clearTimeout(landTimer); landTimer = setTimeout(() => { landing = false; }, 12000);
  siteName = name || '';
  siteView = new WebContentsView({ webPreferences: { partition: SITES, contextIsolation: true, sandbox: true, nodeIntegration: false } });
  const wc = siteView.webContents;
  // Pop-ups bloqueados; si es del mismo sitio se abre aquí mismo (nunca en otra ventana).
  wc.setWindowOpenHandler(({ url: u }) => {
    if (shieldOn() && B.isAd(u, siteUrl, allowSet())) { countBlock(); note('Ventana bloqueada', u); return { action: 'deny' }; }
    if (/^https?:/.test(u) && same(u, url)) setImmediate(() => wc.loadURL(u));
    else if (shieldOn()) { countBlock(); note('Ventana emergente bloqueada', u); }
    return { action: 'deny' };
  });
  // La página no puede saltar a otro sitio por su cuenta (redirecciones de publicidad): solo mismo sitio, inicio de sesión o dominios permitidos.
  const guardNav = (e, u) => {
    if (e.isMainFrame === false) return;               // lo que pasa dentro de un reproductor o marco no se toca
    if (!/^https?:/.test(u)) { e.preventDefault(); return; }
    if (!shieldOn() || cfg.redirects === false) return;
    // Al abrir el sitio, lo que él mismo decida (cambio de dominio, www, país) se respeta, salvo que sea publicidad conocida.
    if (landing && !B.isAd(u, siteUrl, allowSet())) return;
    if (!B.allowNavigation(u, siteUrl, wc.getURL(), allowSet())) { e.preventDefault(); countBlock(); note('Redirección bloqueada', u); }
  };
  wc.on('did-navigate', () => { if (landing) siteUrl = wc.getURL() || siteUrl; });
  wc.on('did-finish-load', () => { clearTimeout(landTimer); landTimer = setTimeout(() => { landing = false; }, 2500); });
  wc.on('will-navigate', guardNav);
  wc.on('will-redirect', guardNav);
  wc.on('will-prevent-unload', e => e.preventDefault());
  ['did-navigate', 'did-navigate-in-page', 'page-title-updated', 'did-start-loading', 'did-stop-loading'].forEach(ev => wc.on(ev, sendBar));
  wc.on('enter-html-full-screen', () => { fsBySite = true; win.setFullScreen(true); });
  wc.on('leave-html-full-screen', () => { if (fsBySite) { fsBySite = false; win.setFullScreen(false); } });
  wc.on('page-title-updated', (e, t) => { e.preventDefault(); win && win.setTitle((siteName ? siteName + ' — ' : '') + t); });
  win.contentView.addChildView(siteView);
  win.contentView.addChildView(barView);
  homeView.setVisible(false);
  layout();
  wc.loadURL(url);
  if (palette) barView.webContents.send('palette', palette);
  sendBar();
  wc.focus();
}
let blockReady = false, lastNote = null, landing = false, blockedCount = 0, landTimer = null, barTick = 0;
// ¿Está el bloqueo activo para el sitio abierto? Se puede apagar para un sitio solo (escudo de la barra).
const siteKey = () => B.site(B.host(siteUrl));
const shieldOn = () => cfg.adblock !== false && !(cfg.off || []).includes(siteKey());
const seen = new Map();   // host -> { n, blocked, types } de este sitio
function note3(d, blocked) {
  try {
    const h = B.host(d.url); if (!h) return;
    let e = seen.get(h); if (!e) { e = { n: 0, blocked: 0, types: new Set() }; seen.set(h, e); }
    e.n++; if (blocked) e.blocked++; e.types.add(d.resourceType);
  } catch {}
}
const countBlock = () => { blockedCount++; if (Date.now() - barTick > 700) { barTick = Date.now(); sendBar(); } };
const allowSet = () => new Set(cfg.allow || []);
function note(text, u) {
  lastNote = { text, host: B.host(u), url: u, at: Date.now() };
  if (barView) barView.webContents.send('bar-note', lastNote);
}
function closeSite(showHome = true) {
  if (win && fsBySite) { fsBySite = false; win.setFullScreen(false); }
  if (siteView) {
    try { win.contentView.removeChildView(siteView); } catch {}
    try { win.contentView.removeChildView(barView); } catch {}
    try { siteView.webContents.close(); } catch {}
    siteView = null;
  }
  if (win && showHome) { homeView.setVisible(true); win.setTitle('Portal'); layout(); homeView.webContents.focus(); }
}

function castPanel() {
  if (process.platform === 'darwin') shell.openExternal('x-apple.systempreferences:com.apple.Displays-Settings.extension');
  else if (process.platform === 'win32') shell.openExternal('ms-settings-connectabledevices:devicediscovery');
}

function buildMenu() {
  const wcOf = () => (siteView ? siteView.webContents : null);
  const tpl = [
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { label: 'Portal', submenu: [
      { label: 'Inicio', accelerator: 'CmdOrCtrl+H', click: () => closeSite(true) },
      { label: 'Atrás', accelerator: 'Alt+Left', click: () => { const w = wcOf(); if (w && w.navigationHistory.canGoBack()) w.navigationHistory.goBack(); else closeSite(true); } },
      { label: 'Adelante', accelerator: 'Alt+Right', click: () => { const w = wcOf(); if (w && w.navigationHistory.canGoForward()) w.navigationHistory.goForward(); } },
      { label: 'Recargar', accelerator: 'CmdOrCtrl+R', click: () => { const w = wcOf(); if (w) w.reload(); } },
      { label: 'Pantalla completa', accelerator: process.platform === 'darwin' ? 'Ctrl+Cmd+F' : 'F11', click: () => win && win.setFullScreen(!win.isFullScreen()) },
      { label: 'Transmitir a otra pantalla…', accelerator: 'CmdOrCtrl+T', click: castPanel },
      { type: 'separator' },
      { label: 'Más zoom', accelerator: 'CmdOrCtrl+Plus', click: () => { const w = wcOf() || homeView.webContents; w.setZoomLevel(w.getZoomLevel() + 0.5); } },
      { label: 'Menos zoom', accelerator: 'CmdOrCtrl+-', click: () => { const w = wcOf() || homeView.webContents; w.setZoomLevel(w.getZoomLevel() - 0.5); } },
      { label: 'Zoom normal', accelerator: 'CmdOrCtrl+0', click: () => { const w = wcOf() || homeView.webContents; w.setZoomLevel(0); } },
      { type: 'separator' },
      process.platform === 'darwin' ? { role: 'close' } : { role: 'quit', label: 'Salir' }
    ] },
    { role: 'editMenu' }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
}

// ---- IPC ----
ipcMain.on('open-site', (_e, url, name) => openSite(String(url), String(name || '')));
ipcMain.on('theme', (_e, t) => { nativeTheme.themeSource = ['light', 'dark'].includes(t) ? t : 'system'; });
ipcMain.on('palette', (_e, p) => { palette = p; if (barView) barView.webContents.send('palette', p); });
ipcMain.on('bar', (_e, a) => {
  const w = siteView && siteView.webContents;
  if (a === 'home') closeSite(true);
  else if (a === 'back' && w && w.navigationHistory.canGoBack()) w.navigationHistory.goBack();
  else if (a === 'fwd' && w && w.navigationHistory.canGoForward()) w.navigationHistory.goForward();
  else if (a === 'reload' && w) w.reload();
  else if (a === 'full' && win) win.setFullScreen(!win.isFullScreen());
  else if (a === 'cast') castPanel();
  else if (a === 'shield' && siteUrl) shieldMenu();
  else if (a === 'allow' && w && lastNote && /^https?:/.test(lastNote.url)) {
    const h = B.site(lastNote.host); cfg.allow = [...new Set([...(cfg.allow || []), h])]; saveCfg();
    const u = lastNote.url; lastNote = null; barView.webContents.send('bar-note', null); w.loadURL(u);
  }
});
ipcMain.on('guard-script', e => { e.returnValue = !shieldOn() ? '' : B.guardScript(cfg.allow || []); });
function toggleShield() {
  const k = siteKey(), off = new Set(cfg.off || []);
  if (off.has(k)) off.delete(k); else off.add(k);
  cfg.off = [...off]; saveCfg(); blockedCount = 0;
  if (siteView) siteView.webContents.reloadIgnoringCache();
  sendBar();
}
function shieldMenu() {
  const on = shieldOn();
  Menu.buildFromTemplate([
    { label: on ? `Bloqueo activo en ${siteKey()} (${blockedCount} bloqueados)` : `Bloqueo apagado en ${siteKey()}`, enabled: false },
    { label: on ? 'Apagar el bloqueo en este sitio' : 'Encender el bloqueo en este sitio', click: toggleShield },
    { type: 'separator' },
    { label: 'Copiar informe de este sitio (para revisar la publicidad)', click: copyReport }
  ]).popup({ window: win });
}
// Informe que se copia al portapapeles: qué se bloqueó, qué terceros cargaron y qué cajas grandes o con pinta de anuncio siguen visibles.
async function copyReport() {
  if (!siteView) return;
  const wc = siteView.webContents;
  let page = {};
  try {
    page = await wc.executeJavaScript(`(function(){
      var out={frames:[],fixed:[],adlike:[]};
      document.querySelectorAll('iframe').forEach(function(f){var r=f.getBoundingClientRect();out.frames.push((f.src||'(sin src)').slice(0,140)+' '+Math.round(r.width)+'x'+Math.round(r.height))});
      var all=document.body?document.body.querySelectorAll('*'):[];
      for(var i=0;i<all.length&&i<4000;i++){var e=all[i],c=getComputedStyle(e),r=e.getBoundingClientRect();
        if(c.display==='none'||c.visibility==='hidden'||r.width<40||r.height<20)continue;
        var tag=e.tagName.toLowerCase()+(e.id?'#'+e.id:'')+(typeof e.className==='string'&&e.className?'.'+e.className.trim().split(' ').slice(0,3).join('.'):'');
        var size=Math.round(r.width)+'x'+Math.round(r.height)+' @'+Math.round(r.left)+','+Math.round(r.top);
        if((c.position==='fixed'||c.position==='sticky')&&r.width*r.height>20000&&out.fixed.length<20)out.fixed.push(tag+' '+size+' z='+c.zIndex);
        if(/(^|[-_ #.])(ad|ads|advert|advertisement|sponsor|sponsored|banner|promo|popup|popunder)([-_ #.0-9]|$)/i.test(tag)&&out.adlike.length<25)out.adlike.push(tag+' '+size);}
      return out})()`);
  } catch (e) { page = { error: String(e.message || e) }; }
  const list = (m, only) => [...m.entries()].filter(([, v]) => only === 'b' ? v.blocked : v.n > v.blocked).sort((a, b) => b[1].n - a[1].n).slice(0, 40)
    .map(([h, v]) => `  ${h}  x${v.n}${only === 'b' ? '' : '  [' + [...v.types].join(',') + ']'}`).join('\n') || '  (ninguno)';
  const site = siteKey();
  const lines = [
    `INFORME PORTAL ESCRITORIO ${app.getVersion()} (${process.platform})`,
    `Página: ${wc.getURL()}`, `Sitio: ${site}   Bloqueo: ${shieldOn() ? 'activo' : 'apagado'}   Bloqueados: ${blockedCount}`,
    '', 'BLOQUEADOS (dominios):', list(seen, 'b'),
    '', 'CARGARON (terceros y propios, no bloqueados):', list(new Map([...seen].filter(([h]) => B.site(h) !== site)), 'l'),
    '', 'MARCOS (iframes) EN LA PÁGINA:', ...(page.frames || []).map(x => '  ' + x),
    '', 'CAPAS FIJAS GRANDES:', ...(page.fixed || []).map(x => '  ' + x),
    '', 'ELEMENTOS VISIBLES CON PINTA DE ANUNCIO:', ...(page.adlike || []).map(x => '  ' + x)
  ];
  clipboard.writeText(lines.join('\n'));
  note('Informe copiado: pégalo en el chat', '');
}
ipcMain.handle('app-version', () => app.getVersion());
ipcMain.handle('get-adblock', () => cfg.adblock !== false);
ipcMain.handle('set-adblock', (_e, on) => { cfg.adblock = !!on; saveCfg(); applyBlock(); return cfg.adblock; });
ipcMain.handle('check-update', async () => { const r = await checkUpdate(true); return r; });
ipcMain.on('install-update', () => installUpdate());
ipcMain.on('palette-request', e => { if (palette) e.sender.send('palette', palette); });
ipcMain.on('bar-ready', () => { if (palette) barView.webContents.send('palette', palette); sendBar(); });

let ghostOn = false;
function ours(d, cb) {
  if (cfg.adblock === false || !shieldOn()) { note3(d, false); return cb({}); }
  if (siteUrl && !(d.resourceType === 'mainFrame' && B.allowNavigation(d.url, siteUrl, siteUrl, allowSet())) && B.isAd(d.url, siteUrl, allowSet())) { note3(d, true); countBlock(); return cb({ cancel: true }); }
  if (blocker) return blocker.onBeforeRequest(d, r => { const b = !!(r && (r.cancel || r.redirectURL)); note3(d, b); if (b) countBlock(); cb(r); });
  note3(d, false); cb({});
}
function applyBlock() {
  const ses = session.fromPartition(SITES);
  // Un solo manejador de peticiones: primero la lista de dominios y las rutas de publicidad, después las reglas de Ghostery.
  if (blocker) {
    if (cfg.adblock === false && ghostOn) { blocker.disableBlockingInSession(ses); ghostOn = false; }
    else if (cfg.adblock !== false && !ghostOn) { blocker.enableBlockingInSession(ses); ghostOn = true; }
  }
  ses.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, ours);
}
function hardenSession() {
  const ses = session.fromPartition(SITES);
  // Nada de avisos del navegador, ubicación ni cámara desde un sitio: solo pantalla completa y portapapeles.
  const OK = ['fullscreen', 'clipboard-sanitized-write', 'pointerLock', 'media', 'mediaKeySystem', 'speaker-selection'];
  ses.setPermissionRequestHandler((_wc, perm, cb) => cb(OK.includes(perm) && perm !== 'media'));
  ses.setPermissionCheckHandler((_wc, perm) => OK.includes(perm) && perm !== 'media');
  // Descargas que nadie pidió (publicidad que baja programas): se cancelan.
  ses.on('will-download', (e, item) => { e.preventDefault(); note('Descarga bloqueada', item.getURL()); });
  ses.registerPreloadScript({ type: 'frame', filePath: path.join(__dirname, 'guard-preload.js') });
}

// ---- actualización ----
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) > (y[i] || 0)) return true; if ((x[i] || 0) < (y[i] || 0)) return false; } return false; };
const tell = i => { updateInfo = i; if (homeView) homeView.webContents.send('update', i); };
let winUpdater = null, macReady = null, macBusy = false;

async function checkUpdate(manual) {
  if (!app.isPackaged) return 'Solo funciona en la app instalada.';
  try {
    if (process.platform === 'win32') {
      if (!winUpdater) {
        const { autoUpdater } = require('electron-updater');
        winUpdater = autoUpdater; winUpdater.autoDownload = true; winUpdater.autoInstallOnAppQuit = true;
        winUpdater.on('update-available', i => tell({ text: 'Descargando la versión ' + i.version + '…' }));
        winUpdater.on('update-downloaded', i => tell({ ready: true, text: 'La versión ' + i.version + ' está lista. Se instala sola al cerrar Portal.' }));
        winUpdater.on('error', () => {});
      }
      const r = await winUpdater.checkForUpdates();
      return r && r.updateInfo && newer(r.updateInfo.version, app.getVersion()) ? 'Hay una versión nueva: ' + r.updateInfo.version : 'Ya tienes la última versión.';
    }
    if (process.platform === 'darwin') return await macCheck(manual);
  } catch (e) { return 'No pude revisar ahora. Revisa tu internet.'; }
  return 'Ya tienes la última versión.';
}

async function macCheck() {
  if (macReady) return 'La actualización ya está lista.';
  if (macBusy) return 'Descargando la actualización…';
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { 'User-Agent': 'Portal' } });
  if (!r.ok) throw new Error('api');
  const j = await r.json(), v = String(j.tag_name || '').replace(/^v/, '');
  if (!v || !newer(v, app.getVersion())) return 'Ya tienes la última versión.';
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
  const asset = (j.assets || []).find(a => a.name === `Portal-${v}-mac-${arch}.zip`);
  if (!asset) return 'Hay una versión nueva (' + v + '), pero aún no está lista para tu Mac.';
  macBusy = true; tell({ text: 'Descargando la versión ' + v + '…' });
  try {
    const dir = fs.mkdtempSync(path.join(app.getPath('temp'), 'portal-up-'));
    const zip = path.join(dir, 'p.zip');
    const d = await fetch(asset.browser_download_url, { headers: { 'User-Agent': 'Portal' } });
    if (!d.ok) throw new Error('dl');
    await new Promise((ok, no) => { const ws = fs.createWriteStream(zip); Readable.fromWeb(d.body).pipe(ws); ws.on('finish', ok); ws.on('error', no); });
    await new Promise((ok, no) => execFile('/usr/bin/ditto', ['-xk', zip, dir], e => (e ? no(e) : ok())));
    const fresh = path.join(dir, 'Portal.app');
    if (!fs.existsSync(fresh)) throw new Error('zip');
    macReady = { fresh, v };
    tell({ ready: true, text: 'La versión ' + v + ' está lista.' });
    if (process.env.PORTAL_TEST_UPDATE) setTimeout(installUpdate, 1500);
    return 'Hay una versión nueva: ' + v;
  } catch (e) { tell(null); return 'No pude descargar la actualización.'; }
  finally { macBusy = false; }
}

let macSwapped = false;
// Cambia la app por la nueva en el mismo lugar cuando Portal se cierra, y borra todo lo temporal. Sin instalador, sin ventanas.
function macSwap(relaunch) {
  if (macSwapped || process.platform !== 'darwin' || !macReady) return false;
  const target = path.resolve(process.execPath, '..', '..', '..');
  if (/AppTranslocation|^\/Volumes\//.test(target)) { tell({ text: 'Mueve Portal a la carpeta Aplicaciones y ábrelo desde ahí para que se actualice solo.' }); return false; }
  try { fs.accessSync(path.dirname(target), fs.constants.W_OK); } catch { tell({ text: 'No puedo escribir en ' + path.dirname(target) + '. Mueve Portal a Aplicaciones.' }); return false; }
  const dir = path.dirname(macReady.fresh), sh = path.join(dir, 'update.sh');
  fs.writeFileSync(sh, `#!/bin/sh
while kill -0 ${process.pid} 2>/dev/null; do sleep 0.4; done
rm -rf "${target}.old"
if mv "${target}" "${target}.old"; then
  if mv "${macReady.fresh}" "${target}"; then rm -rf "${target}.old"; else mv "${target}.old" "${target}"; fi
fi
xattr -cr "${target}" 2>/dev/null
rm -rf "${dir}"
${relaunch ? `open "${target}"` : ''}
`, { mode: 0o755 });
  macSwapped = true;
  spawn('/bin/sh', [sh], { detached: true, stdio: 'ignore' }).unref();
  return true;
}
function installUpdate() {
  if (process.platform === 'win32' && winUpdater) { winUpdater.quitAndInstall(true, true); return; }  // en silencio y vuelve a abrir Portal: sin asistente de instalación
  if (macSwap(true)) app.quit();
}
// Si hay una actualización descargada, se aplica sola al cerrar Portal (sin preguntar ni abrir nada).
app.on('before-quit', () => { if (process.platform === 'darwin' && macReady) macSwap(false); });
// Limpieza de restos de actualizaciones anteriores.
function cleanLeftovers() {
  try {
    const tmp = app.getPath('temp');
    for (const n of fs.readdirSync(tmp)) if (n.startsWith('portal-up-') && !(macReady && macReady.fresh.startsWith(path.join(tmp, n)))) fs.rmSync(path.join(tmp, n), { recursive: true, force: true });
    if (process.platform === 'darwin') { const t = path.resolve(process.execPath, '..', '..', '..') + '.old'; if (fs.existsSync(t)) fs.rmSync(t, { recursive: true, force: true }); }
  } catch {}
}


// ---- reglas de bloqueo (Ghostery) ----
const ENGINE_FILE = () => path.join(app.getPath('userData'), 'ghostery-full.bin');
// Nunca se bloquea la verificación "no soy un robot": si se bloquea, la página queda pegada.
const KEEP_OPEN = ['@@||challenges.cloudflare.com^', '@@||cloudflare.com/cdn-cgi/challenge-platform/', '@@/cdn-cgi/challenge-platform/', '@@||hcaptcha.com^', '@@||newassets.hcaptcha.com^', '@@||google.com/recaptcha/', '@@||gstatic.com/recaptcha/'];
function seal(b) { b.updateFromDiff({ added: KEEP_OPEN, removed: [] }); return b; }
async function loadEngine() {
  const file = ENGINE_FILE();
  const nb = await ElectronBlocker.fromPrebuiltFull(fetch, { path: file, read: fs.promises.readFile, write: fs.promises.writeFile });
  swapEngine(seal(nb));
}
function swapEngine(nb) {
  const ses = session.fromPartition(SITES);
  if (blocker && ghostOn) { try { blocker.disableBlockingInSession(ses); } catch {} ghostOn = false; }
  blocker = nb;
  applyBlock();
}
async function refreshEngine() {
  const file = ENGINE_FILE();
  let age = Infinity;
  try { age = Date.now() - fs.statSync(file).mtimeMs; } catch {}
  if (blocker && age < 2 * 24 * 3600 * 1000) return;
  const nb = seal(await ElectronBlocker.fromPrebuiltFull(fetch));
  await fs.promises.writeFile(file, Buffer.from(nb.serialize()));
  swapEngine(nb);
  console.log('Reglas de bloqueo renovadas');
}

// ---- arranque ----
app.setName('Portal');
// Se presenta con la identidad real del motor (Chrome de verdad), solo sin el nombre de la app: así no se contradice con lo que el navegador informa por dentro.
app.userAgentFallback = app.userAgentFallback.replace(/\s(Electron|Portal)\/\S+/g, '');
app.whenReady().then(async () => {
  loadCfg(); buildMenu(); createWindow();
  hardenSession();
  applyBlock();
  // Lista de dominios del celular y la tele: viene dentro de la app, así que funciona sin internet y desde el primer segundo.
  await B.loadHosts();
  blockReady = true; global.__portalBlockReady = true;
  if (pendingOpen) { const [u, n] = pendingOpen; pendingOpen = null; openSite(u, n); }
  // Reglas extra de Ghostery (anuncios, rastreadores y molestias: avisos, capas y pop-ups). Se guardan en disco y siguen sirviendo sin internet.
  try {
    await loadEngine();
    console.log('Bloqueador activo');
  } catch (e) { console.error('Reglas extra no disponibles (queda la lista de dominios):', e.message); }
  // Las reglas se renuevan solas: si las guardadas tienen más de 2 días, se bajan unas nuevas en segundo plano y se cambian sin reiniciar.
  setTimeout(() => refreshEngine().catch(() => {}), 45000);
  setInterval(() => refreshEngine().catch(() => {}), 6 * 3600 * 1000);
  cleanLeftovers();
  setTimeout(() => checkUpdate(false), 6000);
  setInterval(() => checkUpdate(false), 4 * 3600 * 1000);
  app.on('activate', () => { if (!win) createWindow(); });
});
app.on('window-all-closed', () => app.quit());
if (process.env.PORTAL_TEST) global.__portalReport = () => copyReport();
if (process.env.PORTAL_TEST) global.__portal = { get win() { return win; }, get home() { return homeView; }, get bar() { return barView; }, get site() { return siteView; }, openSite, closeSite };
if (process.env.PORTAL_TEST) {
  global.__portalState = () => ({ ready: blockReady, ghost: !!blocker, blocked: blockedCount });
  if (process.env.PORTAL_DRIVER) app.whenReady().then(() => require(process.env.PORTAL_DRIVER));
}
