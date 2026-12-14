// Aviso de actualización: vive en su propia capa, encima del inicio, de las páginas, del IPTV y de la pantalla dividida.
const c = document.getElementById('c');
const esc = s => String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
let sent = -1;
function size() { const h = c.hidden ? 0 : Math.ceil(document.body.getBoundingClientRect().height); if (h !== sent) { sent = h; window.portal.updSize(h); } }
new ResizeObserver(size).observe(document.body);
function show(info) {
  if (!info || !info.text) { c.hidden = true; size(); return; }
  const sp = !info.ready && /^Descargando/.test(info.text), warn = !info.ready && !sp;
  const svg = info.ready ? '<path d="M5 12.5l4.5 4.5L19 7.5"/>' : warn ? '<path d="M12 8v5M12 16.5v.5"/><circle cx="12" cy="12" r="9"/>' : '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/>';
  const title = info.ready ? 'Actualización lista' : warn ? 'Actualización de Portal' : 'Actualizando Portal';
  c.innerHTML = `<div class="ic${sp ? ' spin' : ''}"><svg viewBox="0 0 24 24">${svg}</svg></div>` +
    `<div class="tx"><b>${title}</b><p>${esc(info.text)}</p>` +
    (sp ? '<div class="bar"><i></i></div>' : '') +
    (info.ready ? '<div class="ac"><button class="pri" id="go">Reiniciar y actualizar</button><button id="later">Al cerrar Portal</button></div>' : '') +
    `</div><button class="x" id="x" title="Cerrar aviso" aria-label="Cerrar aviso">×</button>`;
  c.hidden = false;
  if (info.ready) {
    document.getElementById('go').onclick = () => window.portal.installUpdate();
    document.getElementById('later').onclick = () => window.portal.updClose();
  }
  document.getElementById('x').onclick = () => window.portal.updClose();
  size();
}
function theme(t) {
  if (!t) return;
  for (const k of ['s1', 's2', 's3', 'ln', 'tx', 'mu', 'acc', 'onacc', 'ff']) if (t[k]) document.documentElement.style.setProperty('--' + k, t[k]);
}
window.portal.onUpdTheme(theme);
window.portal.onUpdate(show);
window.portal.getUpdTheme().then(theme).catch(() => {});
window.portal.getUpdate().then(show).catch(() => {});
