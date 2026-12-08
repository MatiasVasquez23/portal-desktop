const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('portal', {
  open: (url, name) => ipcRenderer.send('open-site', url, name),
  external: url => ipcRenderer.send('open-external', url),
  version: () => ipcRenderer.invoke('app-version'),
  theme: t => ipcRenderer.send('theme', t)
});
