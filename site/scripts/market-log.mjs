// Appends the source's own prices to the Supabase table `market_log` (supabase/migrations/20261206b_market_log.sql) when they change, each with the score at that moment.
// Called by inplay-snapshot.mjs after each round when MARKET_LOG=1. It reads the site's own /api/live (the same ~15 s body everyone reads), so it shares nothing with the books:
// a failure here is a warning and never touches the book snapshot or its log, and a book failure never stops this. Nothing here updates or deletes a row.
import { marketRows, planMarkets } from "../packages/engine/market-log.js";
import { dbHeaders, readScores } from "./inplay-log.mjs";

const BATCH = 200;
const fail = async (what, r) => new Error(`${what} HTTP ${r.status} ${String(await r.text().catch(() => "")).slice(0, 120)}`.trim());

/** The signature of the last row written for a match (null when none), so a new run does not repeat what the last one wrote. */
export async function loadLast({ base, key, matchKey, fetchImpl = fetch }) {
  const r = await fetchImpl(`${base}/rest/v1/market_log?select=ctx&match_key=eq.${encodeURIComponent(matchKey)}&order=at.desc&limit=1`, { headers: dbHeaders(key), signal: AbortSignal.timeout(8_000) });
  if (!r.ok) throw await fail("market read-back", r);
  const rows = await r.json();
  return Array.isArray(rows) ? rows[0]?.ctx?.sig ?? null : null;
}

export async function insertMarkets({ base, key, rows, fetchImpl = fetch }) {
  let written = 0;
  for (let i = 0; i < rows.length; i += BATCH) {
    const part = rows.slice(i, i + BATCH);
    const r = await fetchImpl(`${base}/rest/v1/market_log?on_conflict=match_key,at`, { method: "POST", headers: { ...dbHeaders(key), Prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify(part), signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw Object.assign(await fail("market insert", r), { written });
    written += part.length;
  }
  return written;
}

/** `record(at)` reads the live body once, and writes the live matches whose prices changed. Returns `{ rows, unchanged, skipped }`. */
export function createMarketLogger({ base, key, siteUrl, wrapKey = "", fetchImpl = fetch, log = console.log, load = loadLast, append = insertMarkets }) {
  const last = new Map(), loaded = new Set();
  const warn = (what, e) => log(`::warning::market log: ${what}: ${String(e?.message || e).slice(0, 140)}`);
  return async function record(at) {
    const out = { rows: 0, unchanged: 0, skipped: 0 };
    let doc;
    try { doc = await readScores({ siteUrl, wrapKey, fetchImpl }); } catch (e) { warn("live scores unavailable", e); return out; }
    let rows = marketRows(doc, at);
    const ready = [];
    for (const r of rows) {
      if (!loaded.has(r.match_key)) {
        try { const sig = await load({ base, key, matchKey: r.match_key, fetchImpl }); if (sig) last.set(r.match_key, sig); loaded.add(r.match_key); } catch (e) { warn("read-back failed, skipping a match this round", e); out.skipped++; continue; }
      }
      ready.push(r);
    }
    const plan = planMarkets(last, ready);
    out.unchanged = plan.unchanged;
    if (plan.rows.length) {
      try { out.rows = await append({ base, key, rows: plan.rows, fetchImpl }); plan.commit(out.rows); } catch (e) { out.rows = e.written || 0; plan.commit(out.rows); warn("insert failed, will retry next round", e); }
    }
    return out;
  };
}
