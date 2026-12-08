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
