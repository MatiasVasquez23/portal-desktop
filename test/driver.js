// Solo para pruebas: abre cada dirección en Portal, espera, y escribe el informe de bloqueo.
const { clipboard, app } = require('electron');
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const urls = JSON.parse(process.env.PORTAL_URLS || '[]');
const wait = +process.env.PORTAL_WAIT || 15000;
const out = process.env.PORTAL_OUT || '/tmp/portal-test.txt';
(async () => {
  while (!global.__portalState || !global.__portalState().ready || !global.__portalState().ghost) await sleep(500);
  let text = 'ENGINE ' + JSON.stringify(global.__portalState()) + '\n';
  for (const item of urls) {
    const u = typeof item === 'string' ? item : item.u, js = typeof item === 'string' ? '' : item.js, w = (typeof item === 'object' && item.wait) || wait;
    const P = global.__portal;
    P.openSite(u, 'test');
    await sleep(w);
    let extra = '';
    if (js) { try { extra = JSON.stringify(await P.site.webContents.executeJavaScript(js), null, 1); } catch (e) { extra = 'error: ' + e.message; } }
    let body = '';
    try { body = await P.site.webContents.executeJavaScript('document.body ? document.body.innerText.slice(0,1500) : ""'); } catch (e) { body = 'sin texto: ' + e.message; }
    clipboard.writeText('');
    global.__portalReport();
    await sleep(2500);
    text += '\n===== ' + u + ' =====\nEVAL: ' + extra + '\nTEXTO:\n' + body + '\n\n' + clipboard.readText() + '\n';
    fs.writeFileSync(out, text);
  }
  fs.writeFileSync(out, text + '\nFIN\n');
  app.exit(0);
})();
