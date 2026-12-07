// GET /api/market?a=<side>&b=<side>&start=<ISO> -> the match's logged source prices as chart series ({ asOf, fav, match[], session[], lambi[] }, engine/market-series.js), wrapped with DATA_WRAP_KEY when set.
// Reads the append-only table market_log with the project's public key (a select policy lets everyone read it; nothing is written here). The two sides are the live source's own names
// (the live match's teams), the start is the match's kickoff: rows of the same two sides within 12 hours of it. Without SUPABASE_URL / SUPABASE_ANON_KEY the series are empty.
import { pairOf } from "@cricket/engine/inplay-log.js";
import { shapeSeries } from "@cricket/engine/market-series.js";
import { wireSync } from "@cricket/engine/wrap-node.js";

const UA = "cricket-props-hub-market/0.1 (server)";
const FETCH_MS = 6000, WINDOW_MS = 12 * 3600e3, PAGE = 1000, PAGES = 12;
const COLS = "at,fav_abbr,fav_name,back,lay,session_a,session_b,session_overs,lambi_a,lambi_b,lambi_overs,runs,wkts,overs,cur_inn";

export const emptySeries = (extra = {}) => ({ asOf: null, fav: null, match: [], session: [], lambi: [], ...extra });

/** The REST query for one match, or null when the request does not name two sides and a start. */
export function queryFor({ a, b, start }) {
  const t = Date.parse(start), pair = pairOf(a, b);
  if (!Number.isFinite(t) || !pair || pair.split("|").length !== 2) return null;
  const lo = new Date(t - WINDOW_MS).toISOString(), hi = new Date(t + WINDOW_MS).toISOString();
  return `market_log?select=${COLS}&pair=eq.${encodeURIComponent(pair)}&kickoff=gte.${encodeURIComponent(lo)}&kickoff=lte.${encodeURIComponent(hi)}&order=at.asc&limit=${PAGE}`;
}

async function readRows(query) {
  const base = String(process.env.SUPABASE_URL || "").replace(/\/+$/, ""), key = String(process.env.SUPABASE_ANON_KEY || "").trim();
  if (!base || !key) return [];
  // the database answers at most a page at a time, oldest first: read on, so a long match is charted from its first price to its latest
  const all = [];
  for (let page = 0; page < PAGES; page++) {
    const r = await fetch(`${base}/rest/v1/${query}&offset=${page * PAGE}`, { headers: { apikey: key, Accept: "application/json", "User-Agent": UA }, signal: AbortSignal.timeout(FETCH_MS) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const rows = await r.json();
    if (!Array.isArray(rows)) break;
    all.push(...rows);
    if (rows.length < PAGE) break;
  }
  return all;
}

const send = (res, status, body) => res.status(status).json(wireSync(body, process.env.DATA_WRAP_KEY));

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "public, s-maxage=15, stale-while-revalidate=45");
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });
  const q = req.query || Object.fromEntries(new URL(req.url, "https://x.invalid").searchParams);
  const query = queryFor({ a: String(q.a || ""), b: String(q.b || ""), start: String(q.start || "") });
  if (!query) return send(res, 400, emptySeries({ error: "a, b and start are needed" }));
  try {
    return await send(res, 200, shapeSeries(await readRows(query)));
  } catch (e) {
    const msg = e.name === "TimeoutError" ? "timeout" : String(e.message || "unavailable").slice(0, 80);
    return send(res, 502, emptySeries({ error: msg }));
  }
}
