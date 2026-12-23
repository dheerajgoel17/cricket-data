/* eslint-disable @typescript-eslint/no-explicit-any */
// Bookmaker lines and value bets: the live file from GitHub (hourly), else the copy bundled with the site build.
import { isFixtureId, withMoves } from "@cricket/engine/lines.js";
import { mergeBoardLive } from "@cricket/engine/live.js";
import { withAgedHeld } from "@cricket/engine/inplay-lines.js";
import { saveLive } from "@/lib/live-cache";
import { dataUrl } from "@/lib/data-url";
import { readJson } from "@/lib/wrap-key";

const RAW = "https://raw.githubusercontent.com/dheerajgoel17/cricket-data/main/value_bets/out";
const CONFIG = "https://raw.githubusercontent.com/dheerajgoel17/cricket-data/main/config";
const ARCHIVE = "https://raw.githubusercontent.com/dheerajgoel17/cricket-data/main/value_bets/archive";

async function bundled(file: string): Promise<any | null> {
  try {
    const r = await fetch(dataUrl(`/data/${file}`), { credentials: "same-origin" });
    if (!r.ok) return null;
    return await readJson(r);
  } catch { return null; }
}
async function live(file: string, ms: number): Promise<any | null> {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(`${RAW}/${file}`, { cache: "no-cache", signal: ctl.signal }); return r.ok ? await r.json() : null; } catch { return null; } finally { clearTimeout(t); }
}

/** The live book file is a faster-than-the-hour refresh of the bundled copy, never a requirement: past this it is given up on and the page goes with the bundle. */
export const LINES_LIVE_MS = 1500;

/** The newer of the bundled lines file and the live one (a tie goes to the live one); a live file from before `events` / `fancy` existed keeps the bundled lists. */
export function newerLines(bundle: any | null, fresh: any | null): any {
  if (fresh && (!bundle || (fresh.generated_at_utc || "") >= (bundle.generated_at_utc || ""))) return { ...fresh, events: fresh.events ?? bundle?.events ?? [], fancy: fresh.fancy ?? bundle?.fancy ?? [] };
  return bundle || { lines: [], events: [], fancy: [] };
}

/** Both files are fetched at once (the page waits for the slower of the two, at most LINES_LIVE_MS for the live one), not the live one after the bundle. */
export async function loadLines(): Promise<any> {
  const [bundle, fresh] = await Promise.all([bundled("lines.json"), live("book_lines.json", LINES_LIVE_MS)]);
  return withMoves(newerLines(bundle, fresh));
}

/** The odds job's latest run (generated_at_utc, per-source status) for the internal source-status page; null when it cannot be read. */
export async function loadSourceStatus(): Promise<{ generated_at_utc: string; sources: Record<string, any> } | null> {
  const d = await live("value_bets_latest.json", 6000);
  return d && d.sources ? { generated_at_utc: d.generated_at_utc || "", sources: d.sources } : null;
}

/** The home rail's published settings (config/home_rail.json, read at view time so a change needs no deploy); null when it cannot be read, and the built-in ones apply. */
export async function loadRail(): Promise<any | null> {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 3500);
  try { const r = await fetch(`${CONFIG}/home_rail.json`, { cache: "no-cache", signal: ctl.signal }); return r.ok ? await r.json() : null; } catch { return null; } finally { clearTimeout(t); }
}

const INPLAY = "https://raw.githubusercontent.com/dheerajgoel17/cricket-data/main/value_bets/inplay";

/** One match's saved in-play lines with their grades (kept and graded by the pipeline), by fixture id; null if there are none. */
export async function loadSavedInplay(id: string): Promise<any | null> {
  return matchFile(INPLAY, id);
}

async function matchFile(base: string, id: string): Promise<any | null> {
  if (!isFixtureId(id)) return null;
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
  try { const r = await fetch(`${base}/${id.slice(0, 7)}/${id}.json`, { signal: ctl.signal }); const d = r.ok ? await r.json() : null; return d?.id === id ? d : null; } catch { return null; } finally { clearTimeout(t); }
}

/** One match's permanent archive file (every line the books priced for it, never deleted), by fixture id; null if there is none. */
export async function loadArchive(id: string): Promise<any | null> {
  const entry = await matchFile(ARCHIVE, id);
  if (!entry) return null;
  const canonicalId = entry.fixture?.id;
  const canonical = canonicalId && canonicalId !== id ? await matchFile(ARCHIVE, canonicalId) : entry;
  if (!canonical?.archive_sources?.length) return canonical ?? entry;
  const sources = await Promise.all(canonical.archive_sources.map((key: string) =>
    key === id ? entry : matchFile(ARCHIVE, key)));
  const fx = canonical.fixture;
  // Only use archive siblings explicitly linked in both directions. Each source
  // keeps its original prices, market rows, and labels on disk.
  const siblings = sources.filter((s) => s?.fixture?.id === canonical.id);
  const lines = [], fancy = [];
  const lineKeys = new Set<string>(), fancyKeys = new Set<string>();
  for (const member of [canonical, ...siblings]) {
    for (const row of member.lines ?? []) {
      const key = JSON.stringify([row.pid, row.stat, row.inn ?? 0, row.line]);
      if (!lineKeys.has(key)) lines.push(row);
      lineKeys.add(key);
    }
    for (const row of member.fancy ?? []) {
      const [a, b] = String(row.match ?? "").split(/\s+vs\s+/i);
      // Each verified round-five source lists the official home side first.
      const team = row.team === a ? fx.a : row.team === b ? fx.b : row.team;
      const key = JSON.stringify([row.key, row.scope, team, row.inn ?? 0, row.line, row.source, row.kind, row.bat_first, row.over, row.under]);
      if (!fancyKeys.has(key)) fancy.push({ ...row, match: fx.a + " vs " + fx.b, home: fx.a, away: fx.b, team });
      fancyKeys.add(key);
    }
  }
  return { ...canonical, lines, fancy };
}

export async function loadProps(): Promise<{ snap: any | null; live: boolean }> {
  let snap = await bundled("props.json"), isLive = false;
  const d = await live("value_bets_latest.json", 6000);
  if (d && (!snap || (d.generated_at_utc || "") >= (snap.generated_at_utc || ""))) { snap = { ...snap, ...d, value_bets: d.value_bets, recent_alerts: snap?.recent_alerts || [] }; isLive = true; }
  return { snap, live: isLive };
}


// In memory only: a reload (or a new deployment) starts with no validator and asks for a full snapshot.
let liveSnapshot: any | null = null;
let liveEtag: string | null = null;

/** A reconnect/focus gap must not reuse a validator across it: the next poll asks for a full snapshot. */
function forgetLiveValidator() {
  liveSnapshot = null;
  liveEtag = null;
}
if (typeof window !== "undefined") {
  window.addEventListener("online", forgetLiveValidator);
  window.addEventListener("pageshow", (event) => { if (event.persisted) forgetLiveValidator(); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") forgetLiveValidator(); });
}

/** Live scores + player so-far from /api/live (Source A, ~15 s), with hourly board totals merged for priced gaps. Null if the route is down. */
export async function loadLive(): Promise<any | null> {
  try {
    const headers: Record<string, string> = { accept: "application/json" };
    if (liveEtag && liveSnapshot) headers["if-none-match"] = liveEtag;
    const [r, board] = await Promise.all([
      fetch("/api/live", { credentials: "same-origin", cache: "no-store", headers }),
      live("board_scores.json", LINES_LIVE_MS),
    ]);
    if (r.status === 304) {
      if (!liveSnapshot) { forgetLiveValidator(); return null; }
      const kept = mergeBoardLive(liveSnapshot, board);
      saveLive(kept);
      return kept;
    }
    if (!r.ok) { forgetLiveValidator(); return null; }
    const body = await readJson(r);
    liveSnapshot = body;
    liveEtag = r.headers.get("etag") || null;
    const merged = mergeBoardLive(body, board);
    saveLive(merged);
    return merged;
  } catch { forgetLiveValidator(); return null; }
}

/** How often the new client reads the full in-play view to bring back the aged held rows the short view leaves out. */
const INPLAY_FULL_MS = 5 * 60e3;
/** Stop using the last full read when it is this old (its held lines have had time to leave the 20 h snapshot). */
const INPLAY_FULL_MAX_MS = 15 * 60e3;
let inplayFull: { t: number; doc: any } | null = null;
let inplayInflight: Promise<any | null> | null = null;

/** Clear the slow full snapshot (tests, or a fresh session). */
export function resetInplayFull(): void { inplayFull = null; inplayInflight = null; }

async function inplayDoc(url: string): Promise<any | null> {
  const r = await fetch(url, { credentials: "same-origin", cache: "no-store", headers: { accept: "application/json" } });
  return r.ok ? await readJson(r) : null;
}

/**
 * In-play lines (player innings runs, a side's innings total, the other live markets) from /api/inplay, or null when the route is down or has nothing.
 * The poll is the short view (`?v=2`: no aged held lines); a full read every few minutes brings those rows back, so the tables keep showing what they did.
 * Asked only while a match is on.
 */
export async function loadInplay(now = Date.now()): Promise<any | null> {
  if (inplayInflight) return inplayInflight;
  inplayInflight = (async () => {
    const due = !inplayFull || now - inplayFull.t >= INPLAY_FULL_MS;
    const [shortDoc, fullDoc] = await Promise.all([
      inplayDoc("/api/inplay?v=2").catch(() => null),
      due ? inplayDoc("/api/inplay").catch(() => null) : Promise.resolve(null),
    ]);
    if (fullDoc && Array.isArray(fullDoc.matches)) inplayFull = { t: now, doc: fullDoc };
    const base = shortDoc || fullDoc || null;
    return base && inplayFull && now - inplayFull.t <= INPLAY_FULL_MAX_MS ? withAgedHeld(base, inplayFull.doc) : base;
  })().finally(() => { inplayInflight = null; });
  return inplayInflight;
}

/** One match's logged source prices as chart series ({ asOf, fav, match[], session[], lambi[] }) from /api/market, or null when the route is down. The sides are the live source's own names. */
export async function loadMarket(a: string, b: string, start: string, id = "", brief = false): Promise<any | null> {
  try {
    const r = await fetch(`/api/market?${new URLSearchParams({ a, b, start, ...(id ? { id } : {}), ...(brief ? { brief: "1" } : {}) })}`, { credentials: "same-origin", headers: { accept: "application/json" } });
    return r.ok ? await readJson(r) : null;
  } catch { return null; }
}

/** Where each in-play line of a match has stood since it first appeared (/api/trail), or null when the route is down. */
export async function loadTrail(a: string, b: string, start: string): Promise<any | null> {
  try {
    const r = await fetch(`/api/trail?${new URLSearchParams({ a, b, start })}`, { credentials: "same-origin", headers: { accept: "application/json" } });
    return r.ok ? await readJson(r) : null;
  } catch { return null; }
}

/** The match-state table (one phase per match) from /api/state, or null when the route is not configured or down: the site then works the phase out itself. */
export async function loadState(): Promise<any | null> {
  try {
    const r = await fetch("/api/state", { credentials: "same-origin", cache: "no-store", headers: { accept: "application/json" } });
    return r.ok ? await readJson(r) : null;
  } catch { return null; }
}
