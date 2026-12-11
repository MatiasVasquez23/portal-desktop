const $ = id => document.getElementById(id);
['home', 'back', 'fwd', 'reload', 'shield', 'cast', 'full'].forEach(a => { $(a).onclick = () => window.portal.bar(a); });
window.portal.onPalette(p => { const r = document.documentElement.style; ['paper', 'card', 'line', 'soft', 'text', 'muted', 'acc', 'onacc'].forEach(k => r.setProperty('--' + k, p[k])); });
window.portal.onBar(s => {
  $('back').disabled = !s.back; $('fwd').disabled = !s.fwd;
  $('shield').classList.toggle('off', !s.shield); $('bn').textContent = s.shield && s.blocked ? s.blocked : '';
  $('shield').title = s.shield ? 'Bloqueo activo en este sitio (' + (s.blocked || 0) + ' bloqueados). Toca para desactivarlo aquí' : 'Bloqueo desactivado en este sitio. Toca para activarlo';
  let host = ''; try { host = new URL(s.url).hostname.replace(/^www\./, ''); } catch {}
  $('t').innerHTML = '<b></b>' + (host ? ' · ' + host.replace(/[<&]/g, '') : '');
  $('t').firstChild.textContent = s.title || '';
});
let splitOn = false;
window.portal.onSplit && window.portal.onSplit(s => {
  const sp = $('sp'); splitOn = s.panes.length > 0; sp.hidden = !splitOn; $('t').style.display = splitOn ? 'none' : '';
  if (!splitOn) { sp.innerHTML = ''; return; }
  const sv = (d) => '<svg viewBox="0 0 24 24">' + d + '</svg>';
  sp.innerHTML = s.panes.map((p, i) => `<div class="pn${i === s.active ? ' on' : ''}" data-i="${i}">
    <button class="num" data-a="select" title="Panel ${i + 1}">${i + 1}</button>
    <button class="mu${p.muted ? ' m' : ''}" data-a="mute" title="${p.muted ? 'Quitar silencio' : 'Silenciar'} (panel ${i + 1})">${p.muted ? sv('<path d="M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6"/>') : sv('<path d="M4 9v6h4l5 4V5L8 9zM16.500 8.500a5 5 0 0 1 0 7M19 6a8.500 8.500 0 0 1 0 12"/>')}</button>
    <input type="range" min="0" max="100" value="${p.muted ? 0 : p.vol}" data-a="vol" title="Volumen del panel ${i + 1}">
    <button data-a="focus" title="${s.full === i ? 'Volver a la pantalla dividida' : 'Ver solo este panel'}">${s.full === i ? sv('<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>') : sv('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>')}</button>
  </div>`).join('');
});
$('sp').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const pn = b.closest('.pn'); window.portal.pane(b.dataset.a, +pn.dataset.i); });
$('sp').addEventListener('input', e => { if (e.target.dataset.a === 'vol') window.portal.pane('vol', +e.target.closest('.pn').dataset.i, +e.target.value); });
window.portal.barReady();
// Aviso de lo que se bloqueó: un toque sobre el aviso permite ese sitio y entra.
let noteTimer = null, noteOn = false;
window.portal.onNote && window.portal.onNote(n => {
  clearTimeout(noteTimer); const t = $('t');
  if (!n) { noteOn = false; t.classList.remove('note'); if (splitOn) { $('sp').hidden = false; t.style.display = 'none'; } return window.portal.barReady(); }
  noteOn = true; t.classList.add('note');
  t.textContent = n.text + (n.host ? ': ' + n.host : '') + (/^https?:/.test(n.url || '') && /(Redirección|Ventana)/.test(n.text) ? '  ·  Permitir' : '');
  if (splitOn) { $('sp').hidden = true; t.style.display = ''; }
  noteTimer = setTimeout(() => { noteOn = false; t.classList.remove('note'); if (splitOn) { $('sp').hidden = false; t.style.display = 'none'; } window.portal.barReady(); }, 6000);
});
$('t').onclick = () => { if (noteOn) window.portal.bar('allow'); };
