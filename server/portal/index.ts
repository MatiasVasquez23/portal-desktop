// Portal: lista compartida de apps (todos leen, solo el dueño cambia), registro de aparatos, perfil de bloqueo de anuncios para iPhone
// y dominios de publicidad aprendidos (todos los aparatos los aportan y los reciben).
// Versión preparada para el rediseño (Portal Cine): guarda imagen, sección, descripción, forma y nombre visible de cada tarjeta,
// la lista de secciones y los datos de la tarjeta IPTV, y sube fotos al almacenamiento gratis de Supabase (POST ?image=1).
// Un aparato con la versión anterior que publica la lista no borra estos datos: se copian de la lista guardada.
const BASE = Deno.env.get("SUPABASE_URL")!;
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const DB = { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };
const OUT = { "Content-Type": "application/json", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" };
const MAX_DEVICES = 500;
const MAX_LEARNED = 20000;
const BUCKET = "portal-img";

// Perfil de iPhone: DNS que bloquea anuncios y rastreadores en todo el aparato (Safari y apps), sin instalar ninguna app.
const PROFILE = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
    <dict>
      <key>DNSSettings</key>
      <dict>
        <key>DNSProtocol</key><string>HTTPS</string>
        <key>ServerURL</key><string>https://dns.adguard-dns.com/dns-query</string>
        <key>ServerAddresses</key>
        <array><string>94.140.14.14</string><string>94.140.15.15</string></array>
      </dict>
      <key>PayloadDescription</key><string>Bloquea anuncios y rastreadores en todo el aparato.</string>
      <key>PayloadDisplayName</key><string>Portal - DNS sin anuncios</string>
      <key>PayloadIdentifier</key><string>cl.madeby.portal.dns.settings</string>
      <key>PayloadType</key><string>com.apple.dnsSettings.managed</string>
      <key>PayloadUUID</key><string>6E0B7B3A-2F2C-4D52-9B0D-3E1A5C7D9F11</string>
      <key>PayloadVersion</key><integer>1</integer>
    </dict>
  </array>
  <key>PayloadDescription</key><string>Bloqueo de anuncios de Portal.</string>
  <key>PayloadDisplayName</key><string>Portal - Bloqueo de anuncios</string>
  <key>PayloadIdentifier</key><string>cl.madeby.portal.dns</string>
  <key>PayloadOrganization</key><string>Made by Matías Vásquez Gatica</string>
  <key>PayloadRemovalDisallowed</key><false/>
  <key>PayloadType</key><string>Configuration</string>
  <key>PayloadUUID</key><string>A1D4C2F8-5B7E-4E39-8C61-0F2B9D3E7A55</string>
  <key>PayloadVersion</key><integer>1</integer>
</dict>
</plist>
`;

// Servicios que jamás se aprenden como publicidad (reproductores, redes, inicios de sesión, verificaciones).
const NO_LEARN = /(^|\.)(google\.com|gstatic\.com|googleapis\.com|googlevideo\.com|youtube\.com|ytimg\.com|cloudflare\.com|cloudflare\.net|cloudfront\.net|akamaized\.net|jwplayer\.com|jwpcdn\.com|jsdelivr\.net|cdnjs\.com|unpkg\.com|github\.com|githubusercontent\.com|twitch\.tv|ttvnw\.net|jtvnw\.net|kick\.com|vimeo\.com|vimeocdn\.com|facebook\.com|fbcdn\.net|instagram\.com|twitter\.com|x\.com|twimg\.com|whatsapp\.com|wa\.me|t\.me|telegram\.org|apple\.com|microsoft\.com|amazon\.com|amazonaws\.com|media-amazon\.com|imdb\.com|themoviedb\.org|tmdb\.org|netflix\.com|hcaptcha\.com|recaptcha\.net|bootstrapcdn\.com|fontawesome\.com|supabase\.co|discord\.com|discordapp\.com|paypal\.com|stripe\.com|spotify\.com|reddit\.com|wikipedia\.org|dailymotion\.com|fastly\.net|akamaihd\.net|b-cdn\.net|bunnycdn\.com)$/;
const DOMAIN = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/;

async function sha256(s: string | Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", (typeof s === "string" ? new TextEncoder().encode(s) : s) as BufferSource);
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: OUT });
}

async function isOwner(req: Request): Promise<boolean> {
  const code = (req.headers.get("x-owner-key") ?? "").trim().toUpperCase();
  if (code.length < 8 || code.length > 64) return false;
  const r = await fetch(`${BASE}/rest/v1/portal_owner?hash=eq.${await sha256(code)}&select=hash`, { headers: DB });
  if (!r.ok) return false;
  return ((await r.json()) as unknown[]).length > 0;
}

async function denied() {
  await new Promise((r) => setTimeout(r, 800));
  return reply(403, { error: "codigo" });
}

const clip = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").slice(0, n);

// Misma llave que usa la app: sin esquema, sin www y sin barra final.
function siteKey(url: string): string {
  let u = url.trim().toLowerCase();
  const i = u.indexOf("://");
  if (i >= 0) u = u.slice(i + 3);
  if (u.startsWith("www.")) u = u.slice(4);
  while (u.endsWith("/")) u = u.slice(0, -1);
  return u;
}

// Datos extra de una tarjeta (Portal Cine). Solo enlaces https para la imagen: las fotos se suben antes con ?image=1.
type Extra = { img?: string; sec?: string; desc?: string; shape?: number; lbl?: boolean };
const EXTRA_KEYS = ["img", "sec", "desc", "shape", "lbl"] as const;
function extra(s: Record<string, unknown> | undefined): Extra {
  const e: Extra = {};
  if (!s || typeof s !== "object") return e;
  if (typeof s.img === "string" && /^https:\/\/[^\s"'()\\]+$/i.test(s.img) && s.img.length <= 500) e.img = s.img;
  if (typeof s.sec === "string" && s.sec.trim()) e.sec = clip(s.sec.trim(), 40);
  if (typeof s.desc === "string" && s.desc.trim()) e.desc = clip(s.desc.trim(), 140);
  if (Number.isInteger(s.shape) && (s.shape as number) >= 0 && (s.shape as number) <= 3) e.shape = s.shape as number;
  if (s.lbl === false) e.lbl = false;
  return e;
}
function sections(v: unknown): { name: string; shape: number }[] {
  const out: { name: string; shape: number }[] = [];
  if (!Array.isArray(v)) return out;
  for (const s of v.slice(0, 50) as Record<string, unknown>[]) {
    const name = typeof s?.name === "string" ? clip(s.name.trim(), 40) : "";
    if (!name || out.some((x) => x.name === name)) continue;
    out.push({ name, shape: Number.isInteger(s.shape) && (s.shape as number) >= 0 && (s.shape as number) <= 3 ? (s.shape as number) : 1 });
  }
  return out;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { ...OUT, "Access-Control-Allow-Headers": "x-owner-key, content-type", "Access-Control-Allow-Methods": "GET, PUT, POST, DELETE, OPTIONS" } });
  }
  const url = new URL(req.url);
  const q = url.searchParams;

  if (req.method === "GET" && q.get("profile") === "1") {
    return new Response(PROFILE, { status: 200, headers: { "Content-Type": "application/x-apple-aseprofile", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } });
  }

  // Foto de una tarjeta: solo el dueño. Llega ya achicada por la app (JPEG/PNG/WebP en base64, máximo ~1,5 MB) y queda pública.
  if (req.method === "POST" && q.get("image") === "1") {
    if (!(await isOwner(req))) return denied();
    const text = await req.text();
    if (text.length > 2_200_000) return reply(413, { error: "grande" });
    let d: { data?: unknown };
    try { d = JSON.parse(text); } catch { return reply(400, { error: "json" }); }
    const m = typeof d.data === "string" ? /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(d.data) : null;
    if (!m) return reply(400, { error: "imagen" });
    let bytes: Uint8Array;
    try { bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0)); } catch { return reply(400, { error: "imagen" }); }
    if (bytes.length > 1_600_000) return reply(413, { error: "grande" });
    const ok = m[1] === "jpeg" ? bytes[0] === 0xff && bytes[1] === 0xd8 : m[1] === "png" ? bytes[0] === 0x89 && bytes[1] === 0x50 : bytes[8] === 0x57 && bytes[9] === 0x45;
    if (!ok) return reply(400, { error: "imagen" });
    const name = `img/${(await sha256(bytes)).slice(0, 32)}.${m[1] === "jpeg" ? "jpg" : m[1]}`;
    const w = await fetch(`${BASE}/storage/v1/object/${BUCKET}/${name}`, {
      method: "POST",
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": `image/${m[1]}`, "x-upsert": "true", "Cache-Control": "max-age=31536000" },
      body: bytes as BodyInit,
    });
    if (!w.ok) return reply(502, { error: "almacenamiento" });
    return reply(200, { url: `${BASE}/storage/v1/object/public/${BUCKET}/${name}` });
  }

  // Dominios de publicidad aprendidos: todos los aparatos los leen.
  if (req.method === "GET" && q.get("learned") === "1") {
    const r = await fetch(`${BASE}/rest/v1/portal_learned?select=domain&order=first_seen.asc&limit=${MAX_LEARNED}`, { headers: DB });
    if (!r.ok) return reply(502, { error: "db" });
    return reply(200, { domains: ((await r.json()) as { domain: string }[]).map((x) => x.domain) });
  }

  // Un aparato aporta dominios que acaba de aprender (se validan aquí: nada de servicios conocidos, IPs ni texto raro).
  if (req.method === "POST" && q.get("learned") === "1") {
    const text = await req.text();
    if (text.length > 4096) return reply(413, { error: "grande" });
    let d: { id?: unknown; domains?: unknown };
    try { d = JSON.parse(text); } catch { return reply(400, { error: "json" }); }
    const id = clip(d.id, 64);
    if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) return reply(400, { error: "id" });
    if (!Array.isArray(d.domains)) return reply(400, { error: "dominios" });
    const rows: { domain: string; first_by: string }[] = [];
    for (const x of (d.domains as unknown[]).slice(0, 20)) {
      const h = clip(x, 100).trim().toLowerCase();
      if (!DOMAIN.test(h) || /^[0-9.]+$/.test(h) || NO_LEARN.test(h) || rows.some((r) => r.domain === h)) continue;
      rows.push({ domain: h, first_by: id });
    }
    if (rows.length === 0) return reply(200, { ok: true, added: 0 });
    const have = await fetch(`${BASE}/rest/v1/portal_learned?select=domain&limit=${MAX_LEARNED + 1}`, { headers: DB });
    if (!have.ok) return reply(502, { error: "db" });
    if (((await have.json()) as unknown[]).length >= MAX_LEARNED) return reply(429, { error: "lleno" });
    const w = await fetch(`${BASE}/rest/v1/portal_learned`, {
      method: "POST",
      headers: { ...DB, Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify(rows),
    });
    if (!w.ok) return reply(502, { error: "db" });
    return reply(200, { ok: true, added: rows.length });
  }

  // Solo el dueño quita un dominio aprendido (por si alguno se aprendió por error).
  if (req.method === "DELETE" && q.has("learned")) {
    if (!(await isOwner(req))) return denied();
    const h = clip(q.get("learned"), 100).trim().toLowerCase();
    if (!DOMAIN.test(h)) return reply(400, { error: "dominio" });
    const r = await fetch(`${BASE}/rest/v1/portal_learned?domain=eq.${encodeURIComponent(h)}`, { method: "DELETE", headers: { ...DB, Prefer: "return=minimal" } });
    return r.ok ? reply(200, { ok: true }) : reply(502, { error: "db" });
  }

  // Un aparato avisa que está instalado (solo modelo, tipo, versión, nombre y idioma).
  if (req.method === "POST" && q.get("ping") === "1") {
    const text = await req.text();
    if (text.length > 2048) return reply(413, { error: "grande" });
    let d: Record<string, unknown>;
    try { d = JSON.parse(text); } catch { return reply(400, { error: "json" }); }
    const id = clip(d.id, 64);
    if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) return reply(400, { error: "id" });
    const known = await fetch(`${BASE}/rest/v1/portal_devices?id=eq.${id}&select=id`, { headers: DB });
    if (!known.ok) return reply(502, { error: "db" });
    if (((await known.json()) as unknown[]).length === 0) {
      const all = await fetch(`${BASE}/rest/v1/portal_devices?select=id&limit=${MAX_DEVICES + 1}`, { headers: DB });
      if (all.ok && ((await all.json()) as unknown[]).length >= MAX_DEVICES) return reply(429, { error: "lleno" });
    }
    const w = await fetch(`${BASE}/rest/v1/portal_devices`, {
      method: "POST",
      headers: { ...DB, Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ id, model: clip(d.model, 80), kind: clip(d.kind, 12), version: clip(d.version, 16), name: clip(d.name, 60), lang: clip(d.lang, 8), last_seen: new Date().toISOString() }),
    });
    if (!w.ok) return reply(502, { error: "db" });
    return reply(200, { ok: true });
  }

  // Lista de aparatos: solo el dueño.
  if (req.method === "GET" && q.get("devices") === "1") {
    if (!(await isOwner(req))) return denied();
    const r = await fetch(`${BASE}/rest/v1/portal_devices?select=id,model,kind,version,name,lang,first_seen,last_seen&order=last_seen.desc&limit=${MAX_DEVICES}`, { headers: DB });
    if (!r.ok) return reply(502, { error: "db" });
    return reply(200, { devices: await r.json() });
  }
  if (req.method === "DELETE") {
    if (!(await isOwner(req))) return denied();
    const id = clip(q.get("device"), 64);
    if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) return reply(400, { error: "id" });
    const r = await fetch(`${BASE}/rest/v1/portal_devices?id=eq.${id}`, { method: "DELETE", headers: { ...DB, Prefer: "return=minimal" } });
    return r.ok ? reply(200, { ok: true }) : reply(502, { error: "db" });
  }

  if (req.method === "GET") {
    if (q.get("check") === "1") {
      if (await isOwner(req)) return reply(200, { owner: true });
      return denied();
    }
    const r = await fetch(`${BASE}/rest/v1/portal_state?id=eq.1&select=data`, { headers: DB });
    if (!r.ok) return reply(502, { error: "db" });
    const rows = (await r.json()) as { data: Record<string, unknown> }[];
    const data = rows[0]?.data ?? { version: 1, sites: [] };
    // Los aparatos nuevos reconocen el servidor nuevo porque "sections" siempre viene (aunque esté vacía).
    return reply(200, { sections: [], iptv: {}, ...data });
  }

  // Favoritos compartidos: solo el dueño los cambia; todos los aparatos los reciben junto con la lista (campo "favs").
  // Cada favorito es la llave de la dirección (como siteKey) o "portal:iptv".
  if (req.method === "PUT" && q.get("favs") === "1") {
    if (!(await isOwner(req))) return denied();
    const text = await req.text();
    if (text.length > 16384) return reply(413, { error: "grande" });
    let p: { favs?: unknown };
    try { p = JSON.parse(text); } catch { return reply(400, { error: "json" }); }
    if (!Array.isArray(p.favs) || p.favs.length > 300) return reply(400, { error: "favs" });
    const favs: string[] = [];
    for (const f of p.favs as unknown[]) {
      if (typeof f !== "string") continue;
      const k = f === "portal:iptv" ? f : siteKey(clip(f, 500));
      if (k && !favs.includes(k)) favs.push(k);
    }
    const cur = await fetch(`${BASE}/rest/v1/portal_state?id=eq.1&select=data`, { headers: DB });
    if (!cur.ok) return reply(502, { error: "db" });
    const rows = (await cur.json()) as { data?: Record<string, unknown> }[];
    const data = { version: 1, sites: [], removed: [], ...(rows[0]?.data ?? {}), favs };
    const w = await fetch(`${BASE}/rest/v1/portal_state`, {
      method: "POST",
      headers: { ...DB, Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ id: 1, data, updated_at: new Date().toISOString() }),
    });
    if (!w.ok) return reply(502, { error: "db" });
    return reply(200, { ok: true, count: favs.length });
  }

  if (req.method === "PUT") {
    if (!(await isOwner(req))) return denied();
    const text = await req.text();
    if (text.length > 196608) return reply(413, { error: "grande" });
    let parsed: { sites?: unknown; removed?: unknown; sections?: unknown; iptv?: unknown };
    try { parsed = JSON.parse(text); } catch { return reply(400, { error: "json" }); }
    if (!Array.isArray(parsed.sites) || parsed.sites.length > 300) return reply(400, { error: "sites" });
    // Lo que ya estaba guardado: hace falta para no perder datos cuando publica un aparato con la versión anterior.
    let prev: { removed?: unknown; favs?: unknown; sites?: unknown; sections?: unknown; iptv?: unknown } = {};
    const old = await fetch(`${BASE}/rest/v1/portal_state?id=eq.1&select=data`, { headers: DB });
    if (old.ok) prev = ((await old.json()) as { data?: typeof prev }[])[0]?.data ?? {};
    const fresh = Array.isArray(parsed.sections); // los aparatos nuevos siempre mandan "sections"
    const prevExtra = new Map<string, Extra>();
    if (Array.isArray(prev.sites)) for (const s of prev.sites as Record<string, unknown>[]) if (typeof s?.url === "string") prevExtra.set(siteKey(s.url), extra(s));
    const sites: ({ name: string; url: string; color: number } & Extra)[] = [];
    for (const s of parsed.sites as Record<string, unknown>[]) {
      const u = typeof s?.url === "string" ? s.url.trim() : "";
      if (!/^https?:\/\/[^\s]+$/i.test(u) || u.length > 500) continue;
      const e = fresh ? extra(s) : (prevExtra.get(siteKey(u)) ?? {});
      const o: { name: string; url: string; color: number } & Extra = { name: clip(s.name, 60), url: u, color: Number.isInteger(s.color) ? (s.color as number) : 0 };
      for (const k of EXTRA_KEYS) if (e[k] !== undefined) (o as Record<string, unknown>)[k] = e[k];
      sites.push(o);
    }
    // Direcciones que el dueño borró: los aparatos que aún las tengan las quitan. Se suman a las que ya estaban
    // anotadas (así no se pierden aunque otro aparato del dueño publique), salvo las que vuelven a estar en la lista.
    const have = new Set(sites.map((s) => siteKey(s.url)));
    const removed: string[] = [];
    const add = (r: unknown) => {
      const k = typeof r === "string" ? siteKey(clip(r, 300)) : "";
      if (k && !have.has(k) && !removed.includes(k) && removed.length < 300) removed.push(k);
    };
    if (Array.isArray(prev.removed)) for (const r of prev.removed as unknown[]) add(r);
    const favs = Array.isArray(prev.favs) ? (prev.favs as unknown[]).filter((f): f is string => typeof f === "string") : [];
    if (Array.isArray(parsed.removed)) for (const r of parsed.removed as unknown[]) add(r);
    const secs = fresh ? sections(parsed.sections) : sections(prev.sections);
    const iptv = fresh ? extra(parsed.iptv as Record<string, unknown>) : extra(prev.iptv as Record<string, unknown>);
    const data = { version: 1, sites, removed, favs, sections: secs, iptv };
    const w = await fetch(`${BASE}/rest/v1/portal_state`, {
      method: "POST",
      headers: { ...DB, Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ id: 1, data, updated_at: new Date().toISOString() }),
    });
    if (!w.ok) return reply(502, { error: "db" });
    return reply(200, { ok: true, count: sites.length });
  }

  return reply(405, { error: "metodo" });
});
