// Finds a logo URL for every broadcaster and stores it in `broadcaster_logos` (no file is saved anywhere). Run by .github/workflows/broadcaster-logos.yml.
// Each run: 1 adds the registry's broadcasters and any new channel name the live match sheets carry (as 'pending'), 2 resolves the rows that are due
// (new ones, and unresolved ones whose backoff has passed), 3 re-checks resolved URLs not verified for 30 days (a dead one goes back to pending).
// Sources, in order and with their country guard, are in packages/engine/broadcaster-logos.js. Needs SUPABASE_URL and SUPABASE_SERVICE_KEY (never printed); LIVE_SOURCE_BASE is optional (new names), BRANDFETCH_CLIENT_ID is optional (the last-resort logo source is skipped without it).
import { BROADCASTERS, broadcasterId, channelNames, findBroadcaster } from "../packages/engine/broadcasters.js";
import { REVERIFY_MS, nextRetry, resolveBroadcaster, validateImage } from "../packages/engine/broadcaster-logos.js";

const LIMIT = 25, PAUSE_MS = 400;
const UA = "cricket-props-hub-logos/0.1 (+resolver)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function json(url, headers = {}) {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json", ...headers }, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${new URL(url).hostname}`);
  return r.json();
}

export async function loadSources(only) {
  const ctx = {};
  try { ctx.iptv = { channels: await json("https://iptv-org.github.io/api/channels.json"), logos: await json("https://iptv-org.github.io/api/logos.json") }; } catch (e) { console.warn(`broadcaster-logos: channel list unavailable (${e.message})`); }
  try {
    const gh = process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {};
    const t = await json("https://api.github.com/repos/tv-logo/tv-logos/git/trees/main?recursive=1", gh);
    ctx.tvPaths = (t.tree || []).filter((x) => x.type === "blob").map((x) => x.path);
  } catch (e) { console.warn(`broadcaster-logos: tv-logos listing unavailable (${e.message})`); }
  void only;
  return ctx;
}

/** Channel names on the live match sheets (best effort: the run goes on without them). */
async function sheetNames() {
  if (!process.env.LIVE_SOURCE_BASE) return [];
  try {
    delete process.env.DATA_WRAP_KEY;
    const { default: handler } = await import("../api/live.js");
    const { readFeed } = await import("./state-sync.mjs");
    return (await readFeed(handler)).flatMap((m) => channelNames(m.broadcast));
  } catch (e) { console.warn(`broadcaster-logos: match sheets unavailable (${e.message})`); return []; }
}

export async function run({ base, key, get = fetch, now = Date.now(), names = null, sources = null }) {
  const H = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", "User-Agent": UA };
  const rest = (p, init = {}) => fetch(`${base}/rest/v1/${p}`, { ...init, headers: { ...H, ...(init.headers || {}) }, signal: AbortSignal.timeout(20000) });
  const rows = new Map((await (await rest("broadcaster_logos?select=*")).json()).map((r) => [r.id, r]));
  const seed = [];
  for (const b of BROADCASTERS) if (!rows.has(b.id)) seed.push({ id: b.id, name: b.name, regions: b.regions, site_url: b.url });
  for (const n of names ?? (await sheetNames())) {
    const id = broadcasterId(n);
    if (id && !rows.has(id) && !findBroadcaster(n) && !seed.some((s) => s.id === id)) seed.push({ id, name: n, regions: [], site_url: null });
  }
  if (seed.length) {
    const r = await rest("broadcaster_logos?on_conflict=id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify(seed) });
    if (!r.ok) throw new Error(`seed failed ${r.status} ${(await r.text()).slice(0, 200)}`); // every row of one batch must carry the same keys
    for (const s of seed) rows.set(s.id, { ...s, status: "pending", attempts: 0, next_retry_at: new Date(now).toISOString() });
  }
  const iso = new Date(now).toISOString();
  const due = [...rows.values()].filter((r) => (r.status !== "resolved" && Date.parse(r.next_retry_at || 0) <= now) || (r.status === "resolved" && now - Date.parse(r.verified_at || 0) > REVERIFY_MS)).slice(0, LIMIT);
  const out = { seeded: seed.length, due: due.length, resolved: 0, unresolved: 0, reverified: 0, dropped: 0 };
  if (!due.length) return out;
  const ctx = { ...(sources || (await loadSources())), get, brandfetchId: process.env.BRANDFETCH_CLIENT_ID || "" };
  const patch = (id, body) => rest(`broadcaster_logos?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify(body) });
  for (const row of due) {
    const reg = BROADCASTERS.find((b) => b.id === row.id);
    if (row.status === "resolved") { // a stored URL: still an image?
      const v = await validateImage(row.logo_url, get);
      if (v.ok) { await patch(row.id, { verified_at: iso, last_checked_at: iso }); out.reverified++; }
      else { await patch(row.id, { status: "pending", logo_url: null, logo_source: null, logo_country: null, next_retry_at: iso, last_checked_at: iso }); out.dropped++; }
      await sleep(PAUSE_MS); continue;
    }
    const entry = { name: row.name, aliases: reg?.aliases || [], regions: row.regions?.length ? row.regions : reg?.regions || [], url: row.site_url || reg?.url || "" };
    const r = await resolveBroadcaster(entry, ctx);
    const attempts = (row.attempts || 0) + 1;
    if (r.status === "resolved") {
      await patch(row.id, { status: "resolved", logo_url: r.logo_url, logo_source: r.logo_source, logo_country: r.logo_country, attempts, last_checked_at: iso, verified_at: iso, ...(r.site_url ? { site_url: r.site_url } : {}), ...(!entry.regions.length && r.logo_country ? { regions: [r.logo_country] } : {}) });
      out.resolved++;
    } else {
      await patch(row.id, { status: "unresolved", attempts, last_checked_at: iso, next_retry_at: nextRetry(attempts, now) });
      out.unresolved++;
    }
    await sleep(PAUSE_MS);
  }
  return out;
}

async function main() {
  const base = String(process.env.SUPABASE_URL || "").replace(/\/+$/, ""), key = String(process.env.SUPABASE_SERVICE_KEY || "").trim();
  if (!base || !key) { console.log("broadcaster-logos: SUPABASE_URL / SUPABASE_SERVICE_KEY not set, skipping"); return; }
  console.log(`broadcaster-logos ${JSON.stringify(await run({ base, key }))}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().then(() => process.exit(0), (e) => { console.error(`broadcaster-logos failed: ${e.message}`); process.exit(1); });
