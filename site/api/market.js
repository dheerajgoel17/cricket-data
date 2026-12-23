// GET /api/market?a=<side>&b=<side>&start=<ISO>[&id=<the live source's match id>][&brief=1 (only the first and latest match odds)] -> the match's logged source prices as chart series ({ asOf, fav, match[], session[], lambi[] }, engine/market-series.js), wrapped with DATA_WRAP_KEY when set.
// In production the site Worker saves the prices itself (cloudflare/market-store.js) and passes them in; the Supabase table market_log holds what was logged before that (read with the
// public key, nothing is written here). The two sides are the live source's own names
// (the live match's teams), the start is the match's kickoff: rows of the same two sides within 12 hours of it are read, and only the one meeting's are served (`marketMeeting`).
import { pairOf } from "@cricket/engine/inplay-log.js";
import { briefSeries, shapeSeries } from "@cricket/engine/market-series.js";
import { marketMeeting } from "@cricket/engine/meeting.js";
import { wireSync } from "@cricket/engine/wrap-node.js";

const UA = "cricket-props-hub-market/0.1 (server)";
const FETCH_MS = 6000, WINDOW_MS = 12 * 3600e3, PAGE = 1000, PAGES = 12;
const COLS = "at,kickoff,home,away,fav_abbr,fav_name,back,lay,session_a,session_b,session_overs,lambi_a,lambi_b,lambi_overs,runs,wkts,overs,cur_inn";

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

/** The route over `saved` (the Worker's store: `({ a, b, start }) => rows`) plus the older table. A failure of one is not a failure while the other has rows. */
export const marketHandler = (saved = async () => []) => async function handler(req, res) {
  res.setHeader("Cache-Control", "public, s-maxage=15, stale-while-revalidate=45");
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });
  const q = req.query || Object.fromEntries(new URL(req.url, "https://x.invalid").searchParams);
  const asked = { a: String(q.a || ""), b: String(q.b || ""), start: String(q.start || ""), id: String(q.id || "") };
  const query = queryFor(asked);
  if (!query) return send(res, 400, emptySeries({ error: "a, b and start are needed" }));
  const got = await Promise.allSettled([readRows(query), saved(asked)]);
  const rows = got.flatMap((g) => (g.status === "fulfilled" ? g.value : []));
  const failed = got.find((g) => g.status === "rejected")?.reason;
  if (failed && !rows.length) {
    const msg = failed.name === "TimeoutError" ? "timeout" : String(failed.message || "unavailable").slice(0, 80);
    return send(res, 502, emptySeries({ error: msg }));
  }
  const series = shapeSeries(marketMeeting(rows, asked));
  if (String(q.brief || "") !== "1") return send(res, 200, series);
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600"); // the first price does not change, and the page adds the current one itself
  return send(res, 200, briefSeries(series));
};

export default marketHandler();
