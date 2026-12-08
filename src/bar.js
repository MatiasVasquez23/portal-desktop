const $ = id => document.getElementById(id);
['home', 'back', 'fwd', 'reload', 'cast', 'full'].forEach(a => { $(a).onclick = () => window.portal.bar(a); });
window.portal.onPalette(p => { const r = document.documentElement.style; ['paper', 'card', 'line', 'soft', 'text', 'muted', 'acc', 'onacc'].forEach(k => r.setProperty('--' + k, p[k])); });
window.portal.onBar(s => {
  $('back').disabled = !s.back; $('fwd').disabled = !s.fwd;
  let host = ''; try { host = new URL(s.url).hostname.replace(/^www\./, ''); } catch {}
  $('t').innerHTML = '<b></b>' + (host ? ' · ' + host.replace(/[<&]/g, '') : '');
  $('t').firstChild.textContent = s.title || '';
});
window.portal.barReady();
// Aviso de lo que se bloqueó: un toque sobre el aviso permite ese sitio y entra.
let noteTimer = null, noteOn = false;
window.portal.onNote && window.portal.onNote(n => {
  clearTimeout(noteTimer); const t = $('t');
  if (!n) { noteOn = false; t.classList.remove('note'); return window.portal.barReady(); }
  noteOn = true; t.classList.add('note');
  t.textContent = n.text + (n.host ? ': ' + n.host : '') + (/^https?:/.test(n.url || '') && /(Redirección|Ventana)/.test(n.text) ? '  ·  Permitir' : '');
  noteTimer = setTimeout(() => { noteOn = false; t.classList.remove('note'); window.portal.barReady(); }, 6000);
});
$('t').onclick = () => { if (noteOn) window.portal.bar('allow'); };
