// Bloqueo de publicidad, pop-ups y redirecciones: la misma lógica que usan el celular y la tele.
const fs = require('fs');
const path = require('path');
const GUARD = require('./guard.js');

// Páginas de inicio de sesión a las que se puede saltar aunque sean de otro sitio.
const LOGIN = ['accounts.google.com', 'appleid.apple.com', 'login.microsoftonline.com', 'login.live.com', 'www.facebook.com', 'github.com', 'discord.com', 'id.twitch.tv'];
// Verificaciones "no soy un robot": jamás se tocan, si no la página queda pegada.
const SAFE = ['challenges.cloudflare.com', 'hcaptcha.com', 'newassets.hcaptcha.com', 'www.recaptcha.net', 'recaptcha.net'];

// Chats incrustados de terceros: en páginas de video suelen ser un chat falso lleno de spam y enlaces a virus.
const CHAT_WIDGETS = new Set(['chatango.com', 'cbox.ws', 'tlk.io', 'minnit.chat', 'chatroll.com', 'chatbro.com', 'chatovod.com', 'gabbly.com',
  'xat.com', 'chatzy.com', '123flashchat.com', 'chatstep.com', 'chatwing.com', 'chat-widget.com', 'rumbletalk.com', 'rumbletalk.net', 'shoutbox.com']);

const AD_PATH = /(\/(ads?|adserver|adserve|adsystem|adframe|advert|adverts|advertising|popunder|popads|pop-under|banners?|sponsor|sponsored|prebid|adx|admanager|adtag)(\/|\.|\?)|[/._-](popunder|popads|adsbygoogle|adservice|ad-?manager|pagead|admob)[/._-]?|\/(pop|push|onclick|clickunder)[a-z0-9_-]*\.js)/i;

// Lista grande (más de un millón de dominios): se guarda como huellas de 53 bits ordenadas, no como texto (unos 9 MB en vez de ~100 MB).
function fp(s) {
  let a = 0x811c9dc5 | 0, b = 0x9747b28c | 0;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b + c, 0x85ebca6b) ^ (b >>> 13); }
  return (a >>> 0) * 2097152 + ((b >>> 0) & 0x1fffff);
}
function hasFp(arr, v) { let lo = 0, hi = arr.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1, x = arr[m]; if (x === v) return true; if (x < v) lo = m + 1; else hi = m - 1; } return false; }
let hosts = new Float64Array(0), loaded = false, onReady = [];
const hostListed = h => { while (h && h.includes('.')) { if (hasFp(hosts, fp(h))) return true; h = h.slice(h.indexOf('.') + 1); } return false; };
// Dominios que la app aprendió sola al ver un anuncio o pop-up (se guardan en el disco del equipo).
let learned = new Set();
const labelOf = h => { const p = site(h).split('.'); return p.length >= 2 ? p[0] : ''; };
let labels = new Set();   // nombres largos de dominios aprendidos: sus gemelos en otras terminaciones (.com/.net/.top...) también caen
const rebuildLabels = () => { labels = new Set(); for (const d of [...learned, ...shared]) { const l = labelOf(d); if (l.length >= 8 && /[a-z]/.test(l)) labels.add(l); } };
const labelHit = h => labels.size > 0 && labels.has(labelOf(h)) && !NO_LEARN.test(site(h));
const setLearned = arr => { learned = new Set(arr || []); rebuildLabels(); };
let shared = new Set();   // lo que aprendieron los otros aparatos
const setShared = arr => { shared = new Set(arr || []); rebuildLabels(); };
const NO_LEARN = /(^|\.)(google\.com|gstatic\.com|googleapis\.com|googlevideo\.com|youtube\.com|ytimg\.com|cloudflare\.com|cloudflare\.net|cloudfront\.net|akamaized\.net|jwplayer\.com|jwpcdn\.com|jsdelivr\.net|cdnjs\.com|unpkg\.com|github\.com|githubusercontent\.com|twitch\.tv|ttvnw\.net|jtvnw\.net|kick\.com|vimeo\.com|vimeocdn\.com|facebook\.com|fbcdn\.net|instagram\.com|twitter\.com|x\.com|twimg\.com|whatsapp\.com|wa\.me|t\.me|telegram\.org|apple\.com|microsoft\.com|amazon\.com|amazonaws\.com|media-amazon\.com|imdb\.com|themoviedb\.org|tmdb\.org|netflix\.com|hcaptcha\.com|recaptcha\.net|bootstrapcdn\.com|fontawesome\.com|supabase\.co|discord\.com|discordapp\.com|paypal\.com|stripe\.com|spotify\.com|reddit\.com|wikipedia\.org|dailymotion\.com|fastly\.net|akamaihd\.net|b-cdn\.net|bunnycdn\.com)$/;
/** ¿Se puede aprender este dominio como publicidad? Nunca el sitio mismo, inicios de sesión, verificaciones ni servicios conocidos. */
function canLearn(h, pageUrl, allowed) {
  h = (h || '').toLowerCase();
  if (!h || !h.includes('.') || /^[\d.]+$/.test(h) || h.includes(':')) return false;
  if (NO_LEARN.test(site(h)) || isSafe(h) || LOGIN.includes(h)) return false;
  if (pageUrl && site(h) === site(host(pageUrl))) return false;
  if (allowed && inSet(allowed, h)) return false;
  return !hostListed(h) && !inSet(learned, h) && !inSet(shared, h) && !labelHit(h);
}
const NO_LEARN_TEST = h => NO_LEARN.test(site((h || '').toLowerCase()));
function learn(h) { h = site((h || '').toLowerCase()); if (!h) return false; if (learned.size > 20000) return false; learned.add(h); rebuildLabels(); return true; }
const learnedList = () => [...learned];
function loadHosts() {
  return new Promise(res => {
    fs.readFile(path.join(__dirname, 'adhosts.txt'), 'utf8', (err, txt) => {
      if (!err) { const lines = txt.split('\n'), tmp = new Float64Array(lines.length); let n = 0; for (const l of lines) { const t = l.trim(); if (t && t[0] !== '#') tmp[n++] = fp(t); } hosts = tmp.slice(0, n).sort(); }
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
function isAd(url, pageUrl, allowed, rtype) {
  const h = host(url);
  if (!h || isSafe(h)) return false;
  if (url.startsWith('https://www.google.com/recaptcha/') || url.startsWith('https://www.gstatic.com/recaptcha/')) return false;
  if (allowed && inSet(allowed, h)) return false;
  if (pageUrl && site(h) === site(host(pageUrl))) return false;
  if (hostListed(h) || inSet(CHAT_WIDGETS, h)) return true;
  // Lo aprendido solo corta lo que no se ve (scripts, marcos, avisos, redirecciones), nunca imágenes ni video.
  if ((learned.size || shared.size) && !/^(image|media|font|stylesheet)$/.test(rtype || '') && (inSet(learned, h) || inSet(shared, h) || labelHit(h))) return true;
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
  + 'iframe[src*=chatango],iframe[src*=cbox\\.ws],iframe[src*="tlk.io"],iframe[src*=minnit],iframe[src*=chatroll],iframe[src*=chatbro],iframe[src*=rumbletalk],'
  + 'iframe[src*=adnxs],iframe[src*=adsco],iframe[src*=juicyads],iframe[src*=clickadu],iframe[src*=hilltopads]';
const cosmeticJs = '(function(){if(document.getElementById("webtv-css"))return;var s=document.createElement("style");s.id="webtv-css";'
  + 's.textContent=' + JSON.stringify(COSMETIC + '{display:none!important}') + ';document.documentElement.appendChild(s)})();';

// Columnas laterales de otro sitio (chats falsos, paneles de publicidad): marcos ajenos, altos y angostos, que no son un reproductor.
const SIDE_PANEL_JS = '(function(){var SAFE=/challenges\\.cloudflare|recaptcha|hcaptcha|youtube|vimeo|twitch|kick\\.com|dailymotion|player|embed|live_chat/i;function site(h){var p=(h||"").split("."),n=p.length;if(n<=2)return h;var k=(p[n-1].length==2&&/^(com|co|net|org|gob|edu|gov)$/.test(p[n-2]))?3:2;return p.slice(n-k).join(".")}'
  + 'function scan(){if(document.hidden||document.fullscreenElement)return;var f=document.querySelectorAll("iframe[src]");for(var i=0;i<f.length;i++){var e=f[i];if(e.__wtvSide)continue;var a=document.createElement("a");a.href=e.src;'
  + 'if(!a.hostname||site(a.hostname)==site(location.hostname)||SAFE.test(e.src))continue;var r=e.getBoundingClientRect();var vw=innerWidth,vh=innerHeight;'
  + 'if(r.height>=vh*0.5&&r.width>=vw*0.12&&r.width<=vw*0.4&&r.height/r.width>=1.2&&r.right>vw*0.5){e.__wtvSide=1;if(window.__wtvR)window.__wtvR(e);e.style.setProperty("display","none","important")}}}'
  + '[1500,4000,8000,15000].forEach(function(ms){setTimeout(scan,ms)});setInterval(scan,20000)})();';

// Anuncio flotante dentro del reproductor ("UNMUTE" + cerrar + mensaje): se detecta por su forma, sin depender del dominio.
// Un reproductor normal tiene "unmute" pero no un cuadro con botón de cerrar; el video grande de la página nunca se toca.
const REPORT_JS = '(function(){if(window.__wtvR)return;window.__wtvL=[];function site(h){var p=(h||"").split("."),n=p.length;if(n<=2)return h;var k=(p[n-1].length==2&&/^(com|co|net|org|gob|edu|gov)$/.test(p[n-2]))?3:2;return p.slice(n-k).join(".")}'
  + 'window.__wtvP=function(h){try{if(!h||window.__wtvL.indexOf(h)>=0||window.__wtvL.length>=30)return;window.__wtvL.push(h);if(window.PortalLearn)window.PortalLearn.h(h)}catch(x){}};'
  + 'window.__wtvR=function(e){try{var me=site(location.hostname),q=e.querySelectorAll?[].slice.call(e.querySelectorAll("iframe[src],a[href],img[src],script[src],video[src],source[src]")):[];if(e.tagName==="IFRAME")q.push(e);'
  + 'q.forEach(function(x){var u=x.src||x.href,a=document.createElement("a");a.href=u;var h=a.hostname;if(h&&site(h)!==me)window.__wtvP(h)})}catch(x){}}})();';
const FLOAT_AD_JS = '(function(){var CLOSE="[aria-label*=lose i],[class*=close i],[id*=close i],[title*=lose i],[aria-label*=errar i]";'
  + 'function vis(e){var r=e.getBoundingClientRect();return r.width>0&&r.height>0}'
  + 'function bigVideo(e){var v=e.querySelectorAll("video");for(var i=0;i<v.length;i++){var r=v[i].getBoundingClientRect();if(r.width*r.height>innerWidth*innerHeight*0.3)return true}return false}'
  + 'function hasClose(e){if(e.querySelector(CLOSE))return true;var k=e.querySelectorAll("button,div,span,a,svg");for(var i=0;i<k.length&&i<60;i++){var t=(k[i].textContent||"").trim();if(t.length<=2&&/^[\\u00d7\\u2715\\u2716\\u2573xX]$/.test(t))return true}return false}'
  + 'function pos(e){var p=getComputedStyle(e).position;return p==="fixed"||p==="absolute"}'
  + 'function adult(){if(!document.body)return;'
  + 'var ADULT=/harem|nsfw|18\\+|\\bsex|porn|hentai|waifu|onlyfans|dominate|flirt|hookup|nude|milf|xxx/i;'
  + 'var all=document.body.querySelectorAll("div,section,aside,a");for(var j=0;j<all.length&&j<4000;j++){var q=all[j];if(q.__wtvA)continue;var tx=(q.textContent||"").trim();if(tx.length<4||tx.length>300||!ADULT.test(tx))continue;'
  + 'if(!pos(q)||bigVideo(q))continue;var rr=q.getBoundingClientRect();if(rr.width*rr.height>innerWidth*innerHeight*0.5||rr.width<1)continue;if(!hasClose(q)&&!q.querySelector("a[href],img,video"))continue;q.__wtvA=1;if(window.__wtvR)window.__wtvR(q);q.style.setProperty("display","none","important")}'
  + '}'
  + 'function scan(){if(!document.body)return;adult();var k=document.body.querySelectorAll("button,div,span,a");'
  + 'for(var i=0;i<k.length&&i<4000;i++){var e=k[i];if(e.__wtvF||e.children.length>2)continue;var t=(e.textContent||"").trim();if(!/^un-?mute( sound)?$/i.test(t))continue;'
  + 'var c=e,best=null;for(var d=0;d<7&&c&&c!==document.body&&c!==document.documentElement;d++){if(bigVideo(c))break;var r=c.getBoundingClientRect();if(r.width*r.height>innerWidth*innerHeight*0.6)break;'
  + 'if(hasClose(c)&&(pos(c)||c.parentElement&&pos(c.parentElement)||d>=2))best=c;c=c.parentElement}'
  + 'if(best&&vis(best)){e.__wtvF=1;if(window.__wtvR)window.__wtvR(best);best.style.setProperty("display","none","important");try{best.setAttribute("data-wtv-hid","1")}catch(x){}}}}'
  + '[800,2000,4000,7000,12000].forEach(function(ms){setTimeout(scan,ms)});setInterval(scan,3000);'
  + 'new MutationObserver(function(){clearTimeout(window.__wtvFT);window.__wtvFT=setTimeout(scan,400)}).observe(document.documentElement,{childList:true,subtree:true})})();';
// Quién provocó la ventana: la capa o el marco que recibió el toque se esconde para siempre en ese sitio y sus dominios quedan bloqueados.
const PERSIST_JS = String.raw`(function(){if(window.__wtvC)return;window.__wtvS=[];
function esc(s){return (window.CSS&&CSS.escape)?CSS.escape(s):String(s).replace(/[^\w-]/g,'\\$&')}
function one(el){var t=el.tagName.toLowerCase();if(el.id&&!/\d{3,}/.test(el.id)&&el.id.length<40)return '#'+esc(el.id);
var c=[].slice.call(el.classList||[]).filter(function(k){return k.length<32&&!/\d{3,}/.test(k)}).slice(0,2);return c.length?t+'.'+c.map(esc).join('.'):t}
window.__wtvSel=function(e){if(!e||e.nodeType!==1)return '';
if(e.tagName==='IFRAME'){try{var h=new URL(e.src).hostname;if(h&&h!==location.hostname)return 'iframe[src*="'+h.replace(/"/g,'')+'"]'}catch(x){}}
var el=e,parts=[],sel='';for(var d=0;d<4&&el&&el!==document.body&&el!==document.documentElement;d++){parts.unshift(one(el));sel=parts.join(' > ');var n=9;try{n=document.querySelectorAll(sel).length}catch(x){}if(n===1)return sel;el=el.parentElement}return ''};
window.__wtvQ=function(e){try{if(window.top!==window)return;var s=window.__wtvSel(e);if(s&&window.__wtvS.indexOf(s)<0&&window.__wtvS.length<20){window.__wtvS.push(s);if(window.PortalLearn&&window.PortalLearn.s)window.PortalLearn.s(s)}}catch(x){}};
window.__wtvC=function(t){try{var e=t,pick=null;for(var i=0;i<8&&e&&e.nodeType===1&&e!==document.body&&e!==document.documentElement;i++){
var c=getComputedStyle(e),r=e.getBoundingClientRect(),a=Math.max(0,Math.min(r.right,innerWidth)-Math.max(r.left,0))*Math.max(0,Math.min(r.bottom,innerHeight)-Math.max(r.top,0))/(innerWidth*innerHeight||1);
if(e.tagName==='IFRAME'||((c.position==='fixed'||c.position==='absolute')&&a>0.15))pick=e;e=e.parentElement}
if(!pick)return;if(pick.matches&&pick.matches('video,canvas,[class*=player],[id*=player]'))return;
if(pick.querySelector&&pick.querySelector('video,canvas,input,textarea,[class*=player],[id*=player]'))return;
if((pick.innerText||'').length>300)return;
if(window.__wtvR)window.__wtvR(pick);window.__wtvQ(pick);pick.style.setProperty('display','none','important')}catch(x){}};
})();`;

const cssOf = list => (list && list.length ? list.join(',') + '{display:none!important}' : '');
const hideJs = list => !cssOf(list) ? '' : '(function(){var s=document.createElement("style");s.id="webtv-hide";s.textContent=' + JSON.stringify(cssOf(list)) + ';document.documentElement.appendChild(s)})();';

function guardScript(allowedList, hideList) {
  return GUARD + '(' + JSON.stringify([...LOGIN, ...(allowedList || [])]) + ');' + cosmeticJs + REPORT_JS + PERSIST_JS + SIDE_PANEL_JS + FLOAT_AD_JS + hideJs(hideList);
}

function frameScript() { return REPORT_JS + PERSIST_JS + FLOAT_AD_JS; }
function extraScript() { return REPORT_JS + PERSIST_JS + SIDE_PANEL_JS + FLOAT_AD_JS; }
module.exports = { NO_LEARN_TEST, setShared, canLearn, learn, setLearned, learnedList, extraScript, frameScript, cssOf, CHAT_WIDGETS, loadHosts, whenReady, isAd, allowNavigation, guardScript, host, site, sameSite, LOGIN };
