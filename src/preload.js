const { contextBridge, ipcRenderer } = require('electron');
const on = (ch, cb) => ipcRenderer.on(ch, (_e, v) => cb(v));
contextBridge.exposeInMainWorld('portal', {
  open: (url, name) => ipcRenderer.send('open-site', url, name),
  openIptv: code => ipcRenderer.send('open-iptv', code),
  theme: t => ipcRenderer.send('theme', t),
  palette: p => ipcRenderer.send('palette', p),
  version: () => ipcRenderer.invoke('app-version'),
  getAdblock: () => ipcRenderer.invoke('get-adblock'),
  setAdblock: v => ipcRenderer.invoke('set-adblock', v),
  checkUpdate: () => ipcRenderer.invoke('check-update'),
  installUpdate: () => ipcRenderer.send('install-update'),
  getUpdate: () => ipcRenderer.invoke('get-update'),
  onUpdate: cb => on('update', cb),
  updSize: h => ipcRenderer.send('upd-size', h),
  updClose: () => ipcRenderer.send('upd-close'),
  updTheme: t => ipcRenderer.send('upd-theme', t),
  getUpdTheme: () => ipcRenderer.invoke('get-upd-theme'),
  onUpdTheme: cb => on('upd-theme', cb),
  openSplit: (layout, panes) => ipcRenderer.send('open-split', layout, panes),
  pane: (a, i, v) => ipcRenderer.send('pane', a, i, v),
  onSplit: cb => on('split-state', cb),
  bar: a => ipcRenderer.send('bar', a),
  onNote: f => ipcRenderer.on('bar-note', (_e, n) => f(n)),
  barReady: () => ipcRenderer.send('bar-ready'),
  onBar: cb => on('bar-state', cb),
  onPalette: cb => on('palette', cb)
});
