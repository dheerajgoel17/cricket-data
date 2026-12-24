// GET /api/inplay -> {asOf, source: "inplay", matches[]} (plain JSON; wrapped only when WRAP_ROUTES names "inplay"), cached ~15 s with one read in flight at a time.
// The in-play lines the price feed lists for matches that have started (player innings runs, a side's innings total). A GitHub run keeps the latest copy in Supabase while a match is on
// (scripts/inplay-snapshot.mjs, started every minute by the scheduler Worker); this route only reads that row with the project's public key, so the feed's address never leaves GitHub.
// A copy older than STALE_MS is not shown (an old price is worse than none), and without SUPABASE_URL / SUPABASE_ANON_KEY the list is empty. Nothing is stored here or in the pre-match files.
// `?v=2` is the opt-in short view: held lines past UI_HOLD_MS are left out of the response only (the stored row and old clients' full body stay as they are).
import { LIVE_TTL_MS } from "@cricket/engine/live.js";
import { inplayOffers, shortInplay } from "@cricket/engine/inplay-lines.js";
import { wireFeed } from "@cricket/engine/wrap-node.js";

// Supabase's gateway records the User-Agent, so the reader suffix splits the three reads of this
// one row without adding a log event per request. The reader is the call that actually fetched.
const UA = "cricket-props-hub-inplay/0.1 (server";
export const readerUa = (reader = "inplay-full") => `${UA}; ${reader})`;
const FETCH_MS = 6000;
/** The writer saves once a run, and a run longer than a minute costs the next minute's slot, so saves land up to about two minutes apart. Past three minutes it is a dead writer, not a live price. */
export const STALE_MS = 180_000;

let last = null, inflight = null;
let lastOffers = null, inflightOffers = null;
const empty = (extra = {}) => ({ asOf: new Date().toISOString(), source: "inplay", matches: [], ...extra });

/** The row as the route serves it: its matches while fresh, an empty list when the copy is stale or missing. */
export function fromRow(row, now = Date.now()) {
  const at = Date.parse(row?.as_of || "");
  if (!Number.isFinite(at) || now - at > STALE_MS || !Array.isArray(row?.body?.matches)) return empty();
  return { asOf: new Date(at).toISOString(), source: "inplay", matches: row.body.matches };
}

async function readRow(now, reader) {
  const base = String(process.env.SUPABASE_URL || "").replace(/\/+$/, ""), key = String(process.env.SUPABASE_ANON_KEY || "").trim();
  if (!base || !key) return empty();
  const r = await fetch(`${base}/rest/v1/inplay_lines?select=as_of,body&id=eq.1`, { headers: { apikey: key, Accept: "application/json", "User-Agent": readerUa(reader) }, signal: AbortSignal.timeout(FETCH_MS) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return fromRow((await r.json())[0], now);
}

/** One read at a time and a body no older than the cache window: a burst of viewers is one request to Supabase. */
export async function snapshot(now = Date.now(), reader = "inplay-full") {
  if (last && now - last.t < LIVE_TTL_MS) return last.body;
  inflight ||= readRow(now, reader).then((body) => { last = { t: now, body }; return body; }).finally(() => { inflight = null; });
  return inflight;
}
export const lastBody = () => last?.body || null;

async function readOffers(now) {
  const base = String(process.env.SUPABASE_URL || "").replace(/\/+$/, ""), key = String(process.env.SUPABASE_ANON_KEY || "").trim();
  if (!base || !key) return { offers: [] };
  const r = await fetch(`${base}/rest/v1/inplay_lines?select=as_of,offers:body->offers&id=eq.1`, { headers: { apikey: key, Accept: "application/json", "User-Agent": readerUa("live-offers") }, signal: AbortSignal.timeout(FETCH_MS) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const row = (await r.json())[0], at = Date.parse(row?.as_of || "");
  if (!Number.isFinite(at) || now - at > STALE_MS) return { offers: [] };
  return Array.isArray(row?.offers) ? { offers: row.offers } : null;
}

/** `/api/live` needs only match identities with a qualifying line. Project just `body->offers`; a missing or failed summary falls back to the full row. */
export async function offersSnapshot(now = Date.now()) {
  if (lastOffers && now - lastOffers.t < LIVE_TTL_MS) return lastOffers.body;
  inflightOffers ||= (async () => {
    let body = null;
    try { body = await readOffers(now); } catch { /* the full read below is the safe fallback */ }
    if (!body) body = { offers: inplayOffers((await snapshot(now, "live-fallback")).matches) };
    lastOffers = { t: now, body };
    return body;
  })().finally(() => { inflightOffers = null; });
  return inflightOffers;
}

async function send(res, status, body) {
  return res.status(status).json(wireFeed("inplay", body));
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", `public, s-maxage=${LIVE_TTL_MS / 1000}, stale-while-revalidate=45`);
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });
  const q = req.query || (req.url ? Object.fromEntries(new URL(req.url, "http://localhost").searchParams) : {});
  const short = q.v === "2"; // opt-in: old clients keep the full view they already read
  try {
    const body = await snapshot(Date.now(), short ? "inplay-short" : "inplay-full");
    return await send(res, 200, short ? shortInplay(body) : body);
  } catch (e) {
    if (lastBody()) return send(res, 200, short ? shortInplay({ ...lastBody(), stale: true }) : { ...lastBody(), stale: true });
    const msg = e.name === "TimeoutError" ? "timeout" : String(e.message || "unavailable").slice(0, 80);
    return send(res, 502, empty({ error: msg }));
  }
}
