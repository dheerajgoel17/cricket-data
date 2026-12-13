// GET /api/trail?a=<side>&b=<side>&start=<ISO> -> { markets: { id: { points: [[seconds, line]], player?, stat? } } }, where each in-play line of that match has stood since it first
// appeared (engine/inplay-trail.js, table inplay_trail), wrapped with DATA_WRAP_KEY when set. Without SUPABASE_URL / SUPABASE_ANON_KEY the history is empty.
import { trailPair } from "@cricket/engine/inplay-trail.js";
import { trailMeeting } from "@cricket/engine/meeting.js";
import { wireSync } from "@cricket/engine/wrap-node.js";

const UA = "cricket-props-hub-trail/0.1 (server)";
const FETCH_MS = 6000, WINDOW_MS = 12 * 3600e3;

export function queryFor({ a, b, start }) {
  const t = Date.parse(start), pair = trailPair(a, b);
  if (!Number.isFinite(t) || pair.split("|").length !== 2) return null;
  const lo = new Date(t - WINDOW_MS).toISOString(), hi = new Date(t + WINDOW_MS).toISOString();
  return `inplay_trail?select=kickoff,body&pair=eq.${encodeURIComponent(pair)}&kickoff=gte.${encodeURIComponent(lo)}&kickoff=lte.${encodeURIComponent(hi)}`;
}

/** The match's rows as one history (a start time listed two ways can leave two): points joined in time order. */
export function joinRows(rows) {
  const markets = {};
  for (const r of rows || []) {
    for (const [id, m] of Object.entries(r?.body?.markets || {})) markets[id] = { ...m, points: [...(markets[id]?.points || []), ...m.points].sort((x, y) => x[0] - y[0]) };
  }
  return { markets };
}

const send = (res, status, body) => res.status(status).json(wireSync(body, process.env.DATA_WRAP_KEY));

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "public, s-maxage=15, stale-while-revalidate=45");
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });
  const q = req.query || Object.fromEntries(new URL(req.url, "https://x.invalid").searchParams);
  const query = queryFor({ a: String(q.a || ""), b: String(q.b || ""), start: String(q.start || "") });
  if (!query) return send(res, 400, { markets: {}, error: "a, b and start are needed" });
  const base = String(process.env.SUPABASE_URL || "").replace(/\/+$/, ""), key = String(process.env.SUPABASE_ANON_KEY || "").trim();
  if (!base || !key) return send(res, 200, { markets: {} });
  try {
    const r = await fetch(`${base}/rest/v1/${query}`, { headers: { apikey: key, Accept: "application/json", "User-Agent": UA }, signal: AbortSignal.timeout(FETCH_MS) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await send(res, 200, joinRows(trailMeeting(await r.json(), String(q.start || ""))));
  } catch (e) {
    return send(res, 502, { markets: {}, error: e.name === "TimeoutError" ? "timeout" : "unavailable" });
  }
}
