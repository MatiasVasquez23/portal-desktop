const { app, BrowserWindow, WebContentsView, Menu, ipcMain, shell, session, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn, execFile } = require('child_process');
const { Readable } = require('stream');
const { ElectronBlocker } = require('@ghostery/adblocker-electron');

const REPO = 'MatiasVasquez23/portal-desktop';
const BAR = 46;
const SITES = 'persist:sites';

let win = null, homeView = null, barView = null, siteView = null, siteName = '';
let blocker = null, palette = null, fsBySite = false, updateInfo = null;

// ---- ajustes del escritorio (bloqueo, tamaño de ventana) ----
const cfgFile = () => path.join(app.getPath('userData'), 'desktop.json');
let cfg = {};
function loadCfg() { try { cfg = JSON.parse(fs.readFileSync(cfgFile(), 'utf8')); } catch { cfg = {}; } }
function saveCfg() { try { fs.writeFileSync(cfgFile(), JSON.stringify(cfg)); } catch {} }

const prefs = (extra = {}) => ({ preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, ...extra });

function layout() {
  if (!win) return;
  const [w, h] = win.getContentSize();
  homeView.setBounds({ x: 0, y: 0, width: w, height: h });
  if (siteView) {
    const full = win.isFullScreen();
    barView.setVisible(!full);
    barView.setBounds({ x: 0, y: 0, width: w, height: BAR });
    siteView.setBounds({ x: 0, y: full ? 0 : BAR, width: w, height: full ? h : h - BAR });
  }
}

function createWindow() {
  loadCfg();
  const b = cfg.bounds || { width: 1180, height: 780 };
  win = new BrowserWindow({
    ...b, minWidth: 360, minHeight: 480, title: 'Portal', backgroundColor: '#edf3fc',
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
  win.on('enter-full-screen', layout); win.on('leave-full-screen', layout);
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
  barView.webContents.send('bar-state', { title: siteName, url: wc.getURL(), back: wc.navigationHistory.canGoBack(), fwd: wc.navigationHistory.canGoForward(), full: !!(win && win.isFullScreen()) });
};

function openSite(url, name) {
  if (!win || !/^https?:\/\//i.test(url)) return;
  closeSite(false);
  siteName = name || '';
  siteView = new WebContentsView({ webPreferences: { partition: SITES, contextIsolation: true, sandbox: true, nodeIntegration: false } });
  const wc = siteView.webContents;
  // Pop-ups bloqueados; si es del mismo sitio se abre aquí mismo (nunca en otra ventana).
  wc.setWindowOpenHandler(({ url: u }) => { if (/^https?:/.test(u) && same(u, url)) setImmediate(() => wc.loadURL(u)); return { action: 'deny' }; });
  wc.on('will-navigate', (e, u) => { if (!/^https?:/.test(u)) e.preventDefault(); });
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
});
ipcMain.handle('app-version', () => app.getVersion());
ipcMain.handle('get-adblock', () => cfg.adblock !== false);
ipcMain.handle('set-adblock', (_e, on) => { cfg.adblock = !!on; saveCfg(); applyBlock(); return cfg.adblock; });
ipcMain.handle('check-update', async () => { const r = await checkUpdate(true); return r; });
ipcMain.on('install-update', () => installUpdate());
ipcMain.on('palette-request', e => { if (palette) e.sender.send('palette', palette); });
ipcMain.on('bar-ready', () => { if (palette) barView.webContents.send('palette', palette); sendBar(); });

function applyBlock() {
  if (!blocker) return;
  const ses = session.fromPartition(SITES);
  if (cfg.adblock === false) blocker.disableBlockingInSession(ses); else blocker.enableBlockingInSession(ses);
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

function installUpdate() {
  if (process.platform === 'win32' && winUpdater) { winUpdater.quitAndInstall(false, true); return; }
  if (process.platform !== 'darwin' || !macReady) return;
  const target = path.resolve(process.execPath, '..', '..', '..');
  if (/AppTranslocation|^\/Volumes\//.test(target)) { tell({ text: 'Mueve Portal a la carpeta Aplicaciones y ábrelo desde ahí para que se actualice solo.' }); return; }
  try { fs.accessSync(path.dirname(target), fs.constants.W_OK); } catch { tell({ text: 'No puedo escribir en ' + path.dirname(target) + '. Mueve Portal a Aplicaciones.' }); return; }
  const sh = path.join(path.dirname(macReady.fresh), 'update.sh');
  fs.writeFileSync(sh, `#!/bin/sh
while kill -0 ${process.pid} 2>/dev/null; do sleep 0.4; done
rm -rf "${target}.old"
if mv "${target}" "${target}.old"; then
  if mv "${macReady.fresh}" "${target}"; then rm -rf "${target}.old"; else mv "${target}.old" "${target}"; fi
fi
xattr -cr "${target}" 2>/dev/null
open "${target}"
`, { mode: 0o755 });
  spawn('/bin/sh', [sh], { detached: true, stdio: 'ignore' }).unref();
  app.quit();
}

// ---- arranque ----
app.setName('Portal');
// Se presenta con la identidad real del motor (Chrome de verdad), solo sin el nombre de la app: así no se contradice con lo que el navegador informa por dentro.
app.userAgentFallback = app.userAgentFallback.replace(/\s(Electron|Portal)\/\S+/g, '');
app.whenReady().then(async () => {
  loadCfg(); buildMenu(); createWindow();
  try {
    blocker = await ElectronBlocker.fromPrebuiltAdsAndTracking(fetch);
    // Nunca se bloquea la verificación "no soy un robot" de Cloudflare: si se bloquea, la página queda pegada.
    blocker.updateFromDiff({ added: ['@@||challenges.cloudflare.com^', '@@||cloudflare.com/cdn-cgi/challenge-platform/', '@@/cdn-cgi/challenge-platform/', '@@||hcaptcha.com^', '@@||newassets.hcaptcha.com^', '@@||google.com/recaptcha/', '@@||gstatic.com/recaptcha/'], removed: [] });
    applyBlock();
    console.log('Bloqueador activo');
  } catch (e) { console.error('Bloqueador no disponible:', e.message); }
  setTimeout(() => checkUpdate(false), 6000);
  setInterval(() => checkUpdate(false), 4 * 3600 * 1000);
  app.on('activate', () => { if (!win) createWindow(); });
});
app.on('window-all-closed', () => app.quit());
if (process.env.PORTAL_TEST) global.__portal = { get win() { return win; }, get home() { return homeView; }, get bar() { return barView; }, get site() { return siteView; }, openSite, closeSite };
