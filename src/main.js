const { app, BrowserWindow, Menu, ipcMain, shell, session, nativeTheme } = require('electron');
const path = require('path');
const { ElectronBlocker } = require('@ghostery/adblocker-electron');

const UA = process.platform === 'darwin'
  ? 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
  : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const SITES = 'persist:sites';
let home = null, blocker = null;
const siteWins = new Set();

function makeHome() {
  home = new BrowserWindow({
    width: 1100, height: 760, minWidth: 420, minHeight: 520, title: 'Portal',
    backgroundColor: '#edf3fc', icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true }
  });
  home.loadFile(path.join(__dirname, 'home.html'));
  home.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  home.on('closed', () => { home = null; });
}

function sameSite(a, b) {
  try { const h = u => new URL(u).hostname.replace(/^www\./, '').split('.').slice(-2).join('.'); return h(a) === h(b); } catch { return false; }
}

function openSite(url, name) {
  if (!/^https?:\/\//i.test(url)) return;
  const w = new BrowserWindow({
    width: 1280, height: 800, title: name || 'Portal', backgroundColor: '#000000', autoHideMenuBar: false,
    webPreferences: { partition: SITES, contextIsolation: true, sandbox: true, nodeIntegration: false }
  });
  siteWins.add(w); w.on('closed', () => siteWins.delete(w));
  w.webContents.setUserAgent(UA);
  // Ventanas emergentes: se bloquean; si es del mismo sitio, se abre en esta misma ventana.
  w.webContents.setWindowOpenHandler(({ url: u }) => {
    if (sameSite(u, url) && /^https?:/.test(u)) setImmediate(() => w.loadURL(u));
    return { action: 'deny' };
  });
  w.webContents.on('page-title-updated', (e, t) => { e.preventDefault(); w.setTitle((name ? name + ' — ' : '') + t); });
  w.webContents.on('will-navigate', (e, u) => { if (!/^https?:/.test(u)) e.preventDefault(); });
  w.loadURL(url);
}

function buildMenu() {
  const act = fn => () => { const w = BrowserWindow.getFocusedWindow(); if (w) fn(w); };
  const tpl = [
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { label: 'Portal', submenu: [
      { label: 'Inicio', accelerator: 'CmdOrCtrl+H', click: () => { if (!home) makeHome(); else { home.show(); home.focus(); } } },
      { label: 'Atrás', accelerator: 'Alt+Left', click: act(w => w.webContents.canGoBack() && w.webContents.goBack()) },
      { label: 'Adelante', accelerator: 'Alt+Right', click: act(w => w.webContents.canGoForward() && w.webContents.goForward()) },
      { label: 'Recargar', accelerator: 'CmdOrCtrl+R', click: act(w => w.webContents.reload()) },
      { label: 'Pantalla completa', accelerator: process.platform === 'darwin' ? 'Ctrl+Cmd+F' : 'F11', click: act(w => w.setFullScreen(!w.isFullScreen())) },
      { type: 'separator' },
      { label: 'Más zoom', accelerator: 'CmdOrCtrl+Plus', click: act(w => w.webContents.setZoomLevel(w.webContents.getZoomLevel() + 0.5)) },
      { label: 'Menos zoom', accelerator: 'CmdOrCtrl+-', click: act(w => w.webContents.setZoomLevel(w.webContents.getZoomLevel() - 0.5)) },
      { label: 'Zoom normal', accelerator: 'CmdOrCtrl+0', click: act(w => w.webContents.setZoomLevel(0)) },
      { type: 'separator' },
      process.platform === 'darwin' ? { role: 'close' } : { role: 'quit', label: 'Salir' }
    ] },
    { role: 'editMenu' }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
}

ipcMain.on('open-site', (_e, url, name) => openSite(String(url), String(name || '')));
ipcMain.on('open-external', (_e, url) => { if (/^https:\/\/github\.com\//.test(url)) shell.openExternal(url); });
ipcMain.handle('app-version', () => app.getVersion());
ipcMain.on('theme', (_e, t) => { nativeTheme.themeSource = ['light', 'dark'].includes(t) ? t : 'system'; });

app.whenReady().then(async () => {
  buildMenu(); makeHome();
  try {
    blocker = await ElectronBlocker.fromPrebuiltAdsAndTracking(fetch);
    blocker.enableBlockingInSession(session.fromPartition(SITES)); console.log('Bloqueador activo');
  } catch (e) { console.error('Bloqueador no disponible:', e.message); }
  app.on('activate', () => { if (!home) makeHome(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
