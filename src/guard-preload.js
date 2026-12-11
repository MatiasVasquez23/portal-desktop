// Corre al inicio de cada página dentro de los sitios, antes que cualquier script del sitio.
const { webFrame, ipcRenderer } = require('electron');
try {
  const top = window.parent === window;
  const s = ipcRenderer.sendSync('guard-script', top ? 'top' : 'frame');
  if (s) {
    // En la página completa va el guardián entero. Dentro de reproductores y marcos solo se anulan los avisos de JavaScript:
    // así un reproductor o un chat incrustado nunca pierde sus propios paneles.
    const code = top ? s : 'window.alert=function(){};window.confirm=function(){return false};window.prompt=function(){return null};' + s;
    // Al inicio de la carga todavía no existe <html>: el guardián espera a que aparezca (antes de cualquier script de la página).
    webFrame.executeJavaScript('(function(){var go=function(){' + code + '};if(document.documentElement){go();return}'
      + 'var mo=new MutationObserver(function(){if(document.documentElement){mo.disconnect();go()}});mo.observe(document,{childList:true})})()');
  }
} catch (e) {}
