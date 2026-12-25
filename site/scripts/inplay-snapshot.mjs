// The minute workflow saves the books' started matches from INPLAY_EXTRA_FILE (scripts/inplay_extra.py) to the single Supabase inplay_lines row.
// Manual runs can supply PRICE_FEED_URL for multiple rounds. SUPABASE_URL and SUPABASE_SERVICE_KEY are required for the write.
// INPLAY_LOG=storage archives changes as compressed files; INPLAY_LOG=1 selects the SQL log.
import { readFileSync, statSync } from "node:fs";
import { holdLines, inplayOffers, mergeMatches, parseInplayFeed, stampFirst } from "../packages/engine/inplay-lines.js";
import { historyStorage } from "./inplay-storage.mjs";
import { createLogger, dbHeaders, readScores } from "./inplay-log.mjs";
import { createTrailer, trailStore } from "./inplay-trail.mjs";

const UA = "Mozilla/5.0 (compatible; cricket-props-hub/0.2; +https://github.com/dheerajgoel17/cricket-data)";
// Supabase refuses a secret key from anything that looks like a browser ("Forbidden use of secret API key in browser"), so its calls carry a plain server agent (DB_UA), not the feed read's Mozilla one.
export const ROUNDS = 4, GAP_MS = 15_000;
/** Its own gateway User-Agent so the one previous-body read per run is attributable to the writer. */
export const PREV_UA = "cricket-props-hub-inplay/0.1 (server; snapshot-prev)";

const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));

/** The other books' started matches for the minute. Null means a configured snapshot file was unreadable. */
export function loadExtra(path, read = readFileSync) {
  if (!path) return [];
  try {
    const doc = JSON.parse(read(path, "utf8"));
    return Array.isArray(doc?.matches) ? doc.matches : null;
  } catch {
    return null;
  }
}

/** One read of the price feed with the other books' matches merged in. A feed failure keeps the other books' matches when there are any (and says so), else it is the round's failure. */
export async function readRound(url, extra, fetchImpl = fetch, log = console.log) {
  if (!url) return mergeMatches(extra);
  try {
    return mergeMatches(await readFeed(url, fetchImpl), extra);
  } catch (e) {
    if (!extra.length) throw e;
    log(`::warning::price feed read failed, keeping the other books' matches: ${String(e.message || e).slice(0, 120)}`);
    return mergeMatches(extra);
  }
}

/** One read of the feed, as the list of started matches with the lines we keep. */
export async function readFeed(url, fetchImpl = fetch) {
  const r = await fetchImpl(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`feed HTTP ${r.status}`);
  const doc = await r.json();
  return parseInplayFeed(Array.isArray(doc) ? doc[0] : doc);
}

/** Rounds a run makes of the other books' file when their reader keeps it fresh for `watchSecs` (INPLAY_WATCH_SECS); one when it does not. */
export const roundsFor = (watchSecs) => (Number(watchSecs) > 0 ? Math.floor(Number(watchSecs) / (GAP_MS / 1000)) + 1 : 1);

/** A file its reader stopped writing is a dead reader, not a live price. */
export const EXTRA_STALE_MS = 60_000;

/** The other books' matches as they stand for a later round: the file read again, or nothing when its writer has gone quiet. */
export function rereadExtra(path, now = Date.now(), stat = statSync, load = loadExtra) {
  try {
    return now - stat(path).mtimeMs > EXTRA_STALE_MS ? null : load(path);
  } catch {
    return null;
  }
}

/** What kind of key this is, never the key itself: a wrong secret is the usual reason a save is refused (same idea as assets_sync.describe_key). */
export function describeKey(key) {
  if (key.startsWith("sb_publishable_")) return "a publishable key (read-only: use the secret key)";
  if (key.startsWith("sb_secret_")) return `a secret key, length ${key.length}`;
  const parts = key.split(".");
  if (parts.length === 3) {
    try { const c = JSON.parse(Buffer.from(parts[1], "base64url").toString()); return `a JWT with role ${c.role}`; } catch { /* not a JWT after all */ }
  }
  return `an unrecognised key, length ${key.length}`;
}

/** Replaces the single row (id 1) with this body. */
export async function saveBody({ base, key, body, fetchImpl = fetch }) {
  const r = await fetchImpl(`${base}/rest/v1/inplay_lines?on_conflict=id`, {
    method: "POST", signal: AbortSignal.timeout(10_000),
    // a new-style secret key (sb_secret_...) goes only in `apikey`; a legacy service_role JWT also goes in Authorization (same rule as src/cricket_site/assets_sync.py)
    headers: { ...dbHeaders(key), Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify([{ id: 1, as_of: body.asOf, body }]),
  });
  if (!r.ok) throw new Error(`save HTTP ${r.status} ${String(await r.text().catch(() => "")).slice(0, 120)} (key: ${describeKey(key)})`.trim());
}

/** What the last run kept in the row: `{ asOf, matches, firsts }`, empty when there is no row or it cannot be read (a failure only loses first and held lines, never a round). */
export async function loadPrev({ base, key, fetchImpl = fetch }) {
  const none = { asOf: null, matches: [], firsts: {} };
  try {
    const r = await fetchImpl(`${base}/rest/v1/inplay_lines?select=body&id=eq.1`, { headers: { ...dbHeaders(key), "User-Agent": PREV_UA }, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) return none;
    const b = (await r.json())?.[0]?.body, f = b?.firsts;
    return { asOf: b?.asOf || null, matches: Array.isArray(b?.matches) ? b.matches : [], firsts: f && typeof f === "object" && !Array.isArray(f) ? f : {} };
  } catch {
    return none;
  }
}

/** The first-seen lines of the last run. */
export const loadFirsts = async (opts) => (await loadPrev(opts)).firsts;

/**
 * `rounds` reads `gapMs` apart. A round with nothing in play is written (so the row says "nothing on" and is fresh) and ends the run; a failed round is logged and the next one tries again.
 * `record(matches, at)`, when given, appends the round to the log after the row is saved; it runs while the next gap is slept, and a failure in it is a warning, never a failed round.
 * `firsts` is what the last run remembered of where each live batter's / side's line first stood (`stampFirst`): every round stamps it on the lines (`first`) and keeps it in the row, so a line that opened in play, with no pre-match line, still has its first value however far it has moved.
 * `loadScores` is called lazily once per successful round read and shared by the line trail and archive. A failed call is not memoized.
 * Returns what it did: { reads, saved, failed, matches } (the last count of started matches), plus { logged, unchanged } with a log.
 */
export async function run({ read, save, trail = null, record = null, loadScores = null, sleep = sleepMs, rounds = ROUNDS, gapMs = GAP_MS, now = () => new Date(), log = console.log, firsts: firsts0 = {}, prev = null }) {
  const out = { reads: 0, saved: 0, failed: 0, matches: 0, ...(record ? { logged: 0, unchanged: 0 } : {}) };
  let logging = Promise.resolve(), firsts = firsts0, last = prev || { matches: [], asOf: null };
  const logRound = (matches, at, roundScores) => record(matches, at, roundScores).then((r) => { out.logged += r.rows; out.unchanged += r.unchanged; }, (e) => log(`::warning::in-play log failed: ${String(e.message || e).slice(0, 120)}`));
  for (let i = 0; i < rounds; i++) {
    if (i > 0) await Promise.all([sleep(gapMs), logging]);
    else await logging;
    out.reads++;
    try {
      const matches = await read(), at = now().toISOString(), stamped = stampFirst(matches, firsts, Date.parse(at));
      // One successful score read represents this round, not the next round or another match time.
      let scoreRead = null;
      const roundScores = loadScores ? () => (scoreRead ||= Promise.resolve().then(loadScores).catch((e) => { scoreRead = null; throw e; })) : null;
      // what the books have suspended or pulled since the last snapshot stays, marked held (the log below records only what is offered)
      const held = holdLines(last.matches, stamped.matches, last.asOf || at, Date.parse(at));
      // each market's line is chosen here and its moves kept, so the row and its graph agree; a failure only misses a point
      const kept = trail ? await trail(held, at, roundScores).catch((e) => { log(`::warning::line history failed: ${String(e.message || e).slice(0, 120)}`); return held; }) : held;
      await save({ asOf: at, source: "inplay", matches: kept, firsts: stamped.firsts, offers: inplayOffers(kept) });
      last = { matches: kept, asOf: at };
      firsts = stamped.firsts;
      out.saved++;
      out.matches = matches.length;
      if (record && matches.length) logging = logRound(matches, at, roundScores);
      if (!matches.length) break; // nothing on: no point reading again this minute
    } catch (e) {
      out.failed++;
      log(`::warning::in-play round ${i + 1} failed: ${String(e.message || e).slice(0, 120)}`);
    }
  }
  await logging;
  return out;
}

async function main() {
  const url = String(process.env.PRICE_FEED_URL || ""), base = String(process.env.SUPABASE_URL || "").replace(/\/+$/, ""), key = String(process.env.SUPABASE_SERVICE_KEY || "").trim();
  const extraFile = process.env.INPLAY_EXTRA_FILE || "";
  if ((!url && !extraFile) || !base || !key) {
    console.log("inplay-snapshot: no input configured or Supabase settings missing, skipping");
    return;
  }
  const extra = loadExtra(extraFile);
  if (!url && extra === null) throw new Error("the live books did not produce a valid snapshot");
  // Enable the file archive with INPLAY_LOG=storage after applying the bucket migration.
  const storage = process.env.INPLAY_LOG === "storage" ? historyStorage({ base, key }) : null;
  const record = storage || process.env.INPLAY_LOG === "1" ? createLogger({ base, key, load: storage?.load, append: storage?.append, siteUrl: String(process.env.SITE_URL || ""), wrapKey: String(process.env.DATA_WRAP_KEY || "").trim() }) : null;
  const siteUrl = String(process.env.SITE_URL || "");
  const scores = siteUrl ? () => readScores({ siteUrl, wrapKey: String(process.env.DATA_WRAP_KEY || "").trim() }) : null;
  const prev = await loadPrev({ base, key });
  const watch = extraFile ? Number(process.env.INPLAY_WATCH_SECS) || 0 : 0;
  // a watched file is read afresh each round; a round whose file cannot be read is a failed round, so no line is marked held for it
  const read = () => {
    if (!watch) return readRound(url, extra || []);
    const now = rereadExtra(extraFile);
    if (now === null) return Promise.reject(new Error("the live books' file is missing or stale"));
    return readRound(url, now);
  };
  const out = await run({ read, rounds: watch ? roundsFor(watch) : url ? ROUNDS : 1, save: (body) => saveBody({ base, key, body }), trail: createTrailer(trailStore({ base, key })), record, loadScores: scores, firsts: prev.firsts, prev });
  console.log(JSON.stringify(out));
}

if (import.meta.url === `file://${process.argv[1]}`) main().then(() => process.exit(0), (e) => { console.error(`inplay-snapshot failed: ${e.message}`); process.exit(1); });
