// GET /api/x-feed?h=<handle> — the RSS timeline of a public X account, fetched from Cloudflare's network for the tips poller (GitHub's addresses are refused by the mirror).
// Authorization: Bearer <TIPS_INGEST_TOKEN>. Off (503) until the token and X_FEED_BASE are set. Returns { handle, xml }; the poller parses the feed.
import { keyOk } from "./tips-ingest.js";

const HANDLE = /^[A-Za-z0-9_]{1,15}$/;
const UA = "Mozilla/5.0 (compatible; cricket-props-hub-tips-relay/0.1)";

function fail(res, code, msg) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(code).json({ error: msg });
}

export default async function handler(req, res) {
  if (req.method !== "GET") return fail(res, 405, "GET only");
  const want = (process.env.TIPS_INGEST_TOKEN || "").trim();
  const base = (process.env.X_FEED_BASE || "").trim().replace(/\/+$/, "");
  if (!want || !/^https:\/\/[^/\s]+$/.test(base)) return fail(res, 503, "x feed relay is off");
  const bearer = /^Bearer\s+(.+)$/i.exec(String(req.headers?.authorization || ""))?.[1];
  if (!keyOk(bearer, want)) return fail(res, 401, "bad key");
  const handle = String(req.query?.h || "").replace(/^@/, "");
  if (!HANDLE.test(handle)) return fail(res, 400, "h must be an X handle");
  try {
    // with_replies=1: the mirror's default profile-timeline query fails upstream (404/500); its replies query still returns the timeline.
    const r = await fetch(`${base}/${handle}/feed.xml?with_replies=1`, { headers: { "User-Agent": UA, Accept: "application/rss+xml,text/xml" }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) return fail(res, 502, `upstream ${r.status}`);
    const xml = await r.text();
    if (xml.length > 2_000_000) return fail(res, 502, "upstream too large");
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ handle, xml });
  } catch (e) {
    return fail(res, 502, e.name === "TimeoutError" ? "timeout" : "unavailable");
  }
}
