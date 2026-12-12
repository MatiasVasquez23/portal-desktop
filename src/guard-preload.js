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
    // Aprendizaje: lo que el guardián quitó de la página (carteles, capas) deja sus dominios anotados.
    const sentSel = new Set();
    setInterval(() => {
      try {
        webFrame.executeJavaScript('(function(){var a=window.__wtvL||[];window.__wtvL=[];return {a:a,s:(window.__wtvS||[]).slice()}})()').then(r => {
          if (!r) return;
          if (r.a && r.a.length) ipcRenderer.send('learn', r.a, 'cartel');
          const nw = (r.s || []).filter(x => !sentSel.has(x)); if (nw.length && top) { nw.forEach(x => sentSel.add(x)); ipcRenderer.send('hide', nw); }
        }).catch(() => {});
      } catch (e) {}
    }, 1500);
  }
} catch (e) {}
