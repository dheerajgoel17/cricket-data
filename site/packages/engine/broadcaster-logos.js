// Broadcaster logo resolution, free sources only, no file ever stored: the result is a verified external URL.
// Order: 1 the open channel list (channels + logos), 2 the public tv-logos repository through the jsDelivr CDN, 3 the free logo
// CDN by domain, 4 the broadcaster's own site icon, 5 the brand-asset CDN by domain (last resort, only with a client id), 6 nothing (the badge shows the name). Identity is name AND country: a logo whose
// country is not one the broadcaster is shown in is never taken (a Mexican "Sky Sports" is not the British one). Pure except for the
// injected `get` (fetch-like) so it is tested with stubs. Presentation only: nothing here feeds prices, stats or settlement.

const norm = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ").replace(/\+/g, " plus ").replace(/[^a-z0-9]+/g, " ").trim();

export const CDN = "https://cdn.jsdelivr.net/gh/tv-logo/tv-logos@main/";
export const LOGOAPI = "https://logoapi.sh/";
export const BRANDFETCH = "https://cdn.brandfetch.io/";
export const MAX_BYTES = 1_500_000;
export const RETRY_BASE_MS = 864e5, RETRY_MAX_MS = 30 * 864e5, REVERIFY_MS = 30 * 864e5;

/** ISO country -> folder in the tv-logos repository. */
export const TV_FOLDER = { IN: "india", GB: "united-kingdom", IE: "ireland", US: "united-states", CA: "canada", AU: "australia", NZ: "new-zealand", ZA: "south-africa", PK: "pakistan", BD: "bangladesh", LK: "sri-lanka", AE: "united-arab-emirates", NG: "nigeria", KE: "kenya", NA: "namibia", BW: "botswana", ZW: "zimbabwe", ZM: "zambia", GH: "ghana", UG: "uganda", TZ: "tanzania" };

const names = (e) => [e.name, ...(e.aliases || [])].map(norm).filter(Boolean);
const hostOf = (u) => { try { const x = new URL(u); return x.protocol === "https:" ? x.hostname.replace(/^www\./, "") : ""; } catch { return ""; } };
export const domainOf = hostOf;

/** Next retry for a row that found nothing: a day, doubling, at most 30 days. */
export const nextRetry = (attempts, now = Date.now()) => new Date(now + Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.max(0, attempts - 1))).toISOString();

/** Rank of a logo candidate: transparent vector or PNG first, wide enough to scale, nothing tagged as a variant that is not the plain logo. */
function logoScore(l) {
  const fmt = String(l.format || "").toUpperCase();
  if (!["SVG", "PNG", "WEBP"].includes(fmt)) return -1; // a JPEG cannot be transparent: wrong on the dark theme
  const tags = (l.tags || []).map(String);
  let s = fmt === "SVG" ? 30 : fmt === "PNG" ? 20 : 10;
  if (l.in_use === false) s -= 15;
  if (tags.some((t) => /horizontal|color/i.test(t))) s += 3;
  if (tags.some((t) => /sd|hd|interlaced|print|icon|white|black|mono|dark|light|old|former/i.test(t))) s -= 8;
  s += Math.min(5, Math.floor((l.width || 0) / 200));
  return s;
}

/**
 * 1. The open channel list. `channels` rows {id,name,alt_names,country,website}, `logos` rows {channel,url,format,width,tags,in_use}.
 * Only channels whose name equals the broadcaster's name or alias AND whose country is one of its regions. With no regions known
 * the matches must agree on a single country, else the name is ambiguous and nothing is taken.
 */
export function pickFromIptv(entry, { channels = [], logos = [] }) {
  const want = new Set(names(entry));
  const regions = (entry.regions || []).map((r) => String(r).toUpperCase());
  let hits = channels.filter((c) => want.has(norm(c.name)) || (c.alt_names || []).some((a) => want.has(norm(a))));
  if (regions.length) hits = hits.filter((c) => regions.includes(String(c.country || "").toUpperCase()));
  else if (new Set(hits.map((c) => c.country)).size > 1) return null;
  if (!hits.length) return null;
  const ids = new Set(hits.map((c) => c.id));
  const best = logos.map((l) => ({ l, s: ids.has(l.channel) ? logoScore(l) : -1 })).filter((x) => x.s >= 0 && /^https:\/\//.test(x.l.url || "")).sort((a, b) => b.s - a.s)[0];
  if (!best) return null;
  const ch = hits.find((c) => c.id === best.l.channel);
  return { url: best.l.url, source: "iptv-org", country: ch?.country ? String(ch.country).toUpperCase() : null, site: /^https:\/\//.test(ch?.website || "") ? ch.website : null };
}

/** 2. tv-logos repository: `paths` is the repo's file list. A file counts only inside the folder of one of the broadcaster's countries, named for the broadcaster (the `-<cc>` suffix allowed). */
export function pickFromTvLogos(entry, paths = []) {
  const want = new Set(names(entry).map((n) => n.replace(/ /g, "-")));
  let best = null;
  for (const cc of (entry.regions || []).map((r) => String(r).toUpperCase())) {
    const folder = TV_FOLDER[cc];
    if (!folder) continue;
    const prefix = `countries/${folder}/`;
    for (const p of paths) {
      if (!p.startsWith(prefix) || p.slice(prefix.length).includes("/")) continue;
      const m = /^(.+?)(?:-([a-z]{2}))?\.(png|svg|webp)$/i.exec(p.slice(prefix.length));
      if (!m) continue;
      const base = m[1].toLowerCase();
      if (!want.has(base) || (m[2] && m[2].toUpperCase() !== cc)) continue;
      const score = m[3] === "svg" ? 3 : 2;
      if (!best || score > best.score) best = { score, url: CDN + p.split("/").map(encodeURIComponent).join("/"), source: "tv-logos", country: cc };
    }
  }
  return best && { url: best.url, source: best.source, country: best.country };
}

/** 3. The free logo CDN, by domain, dark-theme variant, with the fallback tile switched off (a tile is not a logo). */
export const logoApiUrl = (domain) => `${LOGOAPI}dark/${domain}.svg?fallback=404`;

/** 5. The brand-asset CDN's logo API by domain: dark-theme PNG (alpha checked), 404 instead of a placeholder. `clientId` is the public key the CDN asks for (env BRANDFETCH_CLIENT_ID, never in a tracked file). */
export const brandfetchUrl = (domain, clientId, ext = "png") => `${BRANDFETCH}${domain}/w/400/theme/light/fallback/404/logo.${ext}?c=${encodeURIComponent(clientId)}`;

/** 4. The best icon a page names: SVG first, then the largest apple-touch / sized icon. `html` is the page, `base` its URL. */
export function iconFromHtml(html, base) {
  const out = [];
  for (const tag of String(html || "").match(/<link\b[^>]*>/gi) || []) {
    const rel = /\brel=["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase() || "";
    const href = /\bhref=["']([^"']+)["']/i.exec(tag)?.[1];
    if (!href || !/icon/.test(rel) || /mask-icon/.test(rel)) continue;
    const type = /\btype=["']([^"']+)["']/i.exec(tag)?.[1] || "";
    const size = parseInt(/\bsizes=["'](\d+)x/i.exec(tag)?.[1] || "0", 10);
    let url; try { url = new URL(href.replace(/&amp;/g, "&"), base).href; } catch { continue; }
    if (!/^https:/.test(url) || /\.ico(\?|$)/i.test(url)) continue; // .ico is not a usable transparent badge
    out.push({ url, score: (/svg/.test(type) || /\.svg(\?|$)/i.test(url) ? 1000 : 0) + (/apple/.test(rel) ? 50 : 0) + size });
  }
  return out.sort((a, b) => b.score - a.score)[0]?.url || null;
}

/** PNG colour type from the header bytes: 4 and 6 carry alpha; palette (3) may, through a tRNS chunk. null when not a PNG. */
export function pngAlpha(b) {
  if (!b || b.length < 26 || b[0] !== 0x89 || b[1] !== 0x50) return null;
  const ct = b[25];
  if (ct === 4 || ct === 6) return true;
  if (ct === 3) return Buffer.from(b).includes("tRNS");
  return false;
}

/** Does this URL load as a real image of a sensible size? Returns {ok, type, alpha} (alpha only known for PNG). Never throws. */
export async function validateImage(url, get = fetch) {
  try {
    if (!/^https:\/\//.test(url)) return { ok: false };
    const r = await get(url, { redirect: "follow", signal: AbortSignal.timeout(10000), headers: { "User-Agent": "cricket-props-hub-logos/0.1", Accept: "image/*" } });
    if (!r.ok) return { ok: false };
    if (r.headers.get("x-logo-fallback")) return { ok: false }; // the CDN's own favicon / name tile is not a logo
    const type = String(r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!/^image\/(svg\+xml|png|webp)$/.test(type)) return { ok: false, type };
    const buf = new Uint8Array(await r.arrayBuffer());
    if (!buf.length || buf.length > MAX_BYTES) return { ok: false, type };
    if (type === "image/svg+xml" && /<script|onload\s*=|<foreignObject/i.test(Buffer.from(buf).toString("utf8"))) return { ok: false, type };
    return { ok: true, type, alpha: type === "image/png" ? pngAlpha(buf) : true };
  } catch { return { ok: false }; }
}

/**
 * Resolve one broadcaster {name, aliases?, regions?, url?}. ctx: {iptv:{channels,logos}, tvPaths, get, brandfetchId?}. Returns
 * {status:'resolved', logo_url, logo_source, logo_country, site_url?} or {status:'unresolved'}. A candidate that fails
 * validation (not an image, a fallback tile, an opaque PNG) moves on to the next source.
 */
export async function resolveBroadcaster(entry, ctx) {
  const get = ctx.get || fetch;
  const ok = async (c) => c && (await validateImage(c.url, get)).ok && c;
  const okTransparent = async (c) => { if (!c) return null; const v = await validateImage(c.url, get); return v.ok && v.alpha !== false ? c : null; };
  let hit = await okTransparent(pickFromIptv(entry, ctx.iptv || {}));
  hit = hit || await okTransparent(pickFromTvLogos(entry, ctx.tvPaths || []));
  const dom = hostOf(entry.url || "");
  if (!hit && dom) hit = await ok({ url: logoApiUrl(dom), source: "logoapi", country: null });
  if (!hit && dom) {
    try {
      const r = await get(entry.url, { redirect: "follow", signal: AbortSignal.timeout(10000), headers: { "User-Agent": "Mozilla/5.0 (compatible; cricket-props-hub-logos/0.1)" } });
      const icon = r.ok ? iconFromHtml(await r.text(), r.url || entry.url) : null;
      hit = icon ? await okTransparent({ url: icon, source: "favicon", country: null }) : null;
    } catch { /* unreachable site: no icon */ }
  }
  if (!hit && dom && ctx.brandfetchId) for (const ext of ["png", "svg"]) { // an opaque PNG is refused; the vector of the same logo is transparent
    hit = hit || await okTransparent({ url: brandfetchUrl(dom, ctx.brandfetchId, ext), source: "brandfetch", country: null });
  }
  return hit
    ? { status: "resolved", logo_url: hit.url, logo_source: hit.source, logo_country: hit.country || null, ...(hit.site && !entry.url ? { site_url: hit.site } : {}) }
    : { status: "unresolved" };
}
