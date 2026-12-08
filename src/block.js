// Bloqueo de publicidad, pop-ups y redirecciones: la misma lógica que usan el celular y la tele.
const fs = require('fs');
const path = require('path');
const GUARD = require('./guard.js');

// Páginas de inicio de sesión a las que se puede saltar aunque sean de otro sitio.
const LOGIN = ['accounts.google.com', 'appleid.apple.com', 'login.microsoftonline.com', 'login.live.com', 'www.facebook.com', 'github.com', 'discord.com', 'id.twitch.tv'];
// Verificaciones "no soy un robot": jamás se tocan, si no la página queda pegada.
const SAFE = ['challenges.cloudflare.com', 'hcaptcha.com', 'newassets.hcaptcha.com', 'www.recaptcha.net', 'recaptcha.net'];

const AD_PATH = /(\/(ads?|adserver|adserve|adsystem|adframe|advert|adverts|advertising|popunder|popads|pop-under|banners?|sponsor|sponsored|prebid|adx|admanager|adtag)(\/|\.|\?)|[/._-](popunder|popads|adsbygoogle|adservice|ad-?manager|pagead|admob)[/._-]?|\/(pop|push|onclick|clickunder)[a-z0-9_-]*\.js)/i;

let hosts = new Set(), loaded = false, onReady = [];
function loadHosts() {
  return new Promise(res => {
    fs.readFile(path.join(__dirname, 'adhosts.txt'), 'utf8', (err, txt) => {
      if (!err) { const s = new Set(); for (const l of txt.split('\n')) { const t = l.trim(); if (t && t[0] !== '#') s.add(t); } hosts = s; }
      loaded = true; onReady.forEach(f => f()); onReady = []; res(!err);
    });
  });
}
const whenReady = f => loaded ? f() : onReady.push(f);

function host(u) { try { return new URL(u).hostname.toLowerCase(); } catch { return ''; } }
function site(h) {
  if (!h) return '';
  if (/^[\d.]+$/.test(h) || h.includes(':')) return h;
  const p = h.split('.'), n = p.length;
  if (n <= 2) return h;
  const k = (p[n - 1].length === 2 && /^(com|co|net|org|gob|edu|gov)$/.test(p[n - 2])) ? 3 : 2;
  return p.slice(n - k).join('.');
}
const sameSite = (a, b) => { const x = site(host(a)), y = site(host(b)); return !!x && x === y; };
function inSet(set, h) { while (h && h.includes('.')) { if (set.has(h)) return true; h = h.slice(h.indexOf('.') + 1); } return false; }
const isSafe = h => SAFE.some(s => h === s || h.endsWith('.' + s)) || /(^|\.)google\.com$/.test(h) && false;

/** ¿Esta petición de un tercero es publicidad? */
function isAd(url, pageUrl, allowed) {
  const h = host(url);
  if (!h || isSafe(h)) return false;
  if (url.startsWith('https://www.google.com/recaptcha/') || url.startsWith('https://www.gstatic.com/recaptcha/')) return false;
  if (allowed && inSet(allowed, h)) return false;
  if (pageUrl && site(h) === site(host(pageUrl))) return false;
  if (inSet(hosts, h)) return true;
  const rest = url.slice(url.indexOf('://') + 3 + h.length);
  return AD_PATH.test(rest);
}

/** ¿La página completa puede ir a esta dirección? Solo al mismo sitio, a un inicio de sesión o a un dominio permitido. */
function allowNavigation(url, start, current, allowed) {
  if (!/^https?:\/\//i.test(url)) return false;
  if (sameSite(url, start) || (current && sameSite(url, current))) return true;
  const h = host(url);
  if (!h) return false;
  if (LOGIN.includes(h) || isSafe(h)) return true;
  return !!(allowed && inSet(allowed, h));
}

// Cuadros de publicidad que se esconden (los mismos del celular, más algunos de pantallas grandes).
const COSMETIC = 'ins.adsbygoogle,.adsbygoogle,[id^=google_ads],[id^=div-gpt-ad],'
  + 'iframe[src*=doubleclick],iframe[src*=googlesyndication],iframe[src*=adsterra],iframe[src*=exoclick],'
  + 'iframe[src*=popads],iframe[src*=propeller],.adsbox,.ad-banner,.ad-container,.ad-slot,.ad-wrapper,'
  + '.advertisement,.advert,.sponsored-ad,#ad-banner,[data-ad-slot],[data-ad-client],[data-google-query-id],'
  + 'amp-ad,amp-sticky-ad,[id^=taboola],[class*=taboola],[id^=outbrain],.OUTBRAIN,[class*=popunder],'
  + '[id*=pop-under],[class*=sticky-ad],'
  + '#adbanner,#AdBanner,.banner-ads,.ads-container,.ad-leaderboard,.ad-unit,.ad_unit,.ad-box,.adbox,'
  + 'iframe[src*=adnxs],iframe[src*=adsco],iframe[src*=juicyads],iframe[src*=clickadu],iframe[src*=hilltopads]';
const cosmeticJs = '(function(){if(document.getElementById("webtv-css"))return;var s=document.createElement("style");s.id="webtv-css";'
  + 's.textContent=' + JSON.stringify(COSMETIC + '{display:none!important}') + ';document.documentElement.appendChild(s)})();';

function guardScript(allowedList) {
  return GUARD + '(' + JSON.stringify([...LOGIN, ...(allowedList || [])]) + ');' + cosmeticJs;
}

module.exports = { loadHosts, whenReady, isAd, allowNavigation, guardScript, host, site, sameSite, LOGIN };
