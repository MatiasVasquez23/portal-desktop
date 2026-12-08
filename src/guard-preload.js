// Corre al inicio de cada página (y de cada marco) dentro de los sitios: instala el guardián antes que cualquier script del sitio.
const { webFrame, ipcRenderer } = require('electron');
try {
  const s = ipcRenderer.sendSync('guard-script');
  if (s) {
    // Al inicio de la carga todavía no existe <html>: el guardián espera a que aparezca (antes de cualquier script de la página).
    webFrame.executeJavaScript('(function(){var go=function(){' + s + '};if(document.documentElement){go();return}'
      + 'var mo=new MutationObserver(function(){if(document.documentElement){mo.disconnect();go()}});mo.observe(document,{childList:true})})()');
  }
} catch (e) {}
