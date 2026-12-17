// GET /api/live -> {asOf, source, matches[]} (plain JSON; wrapped only when WRAP_ROUTES names "live"). Source A only, cached ~3 s.
// The source's home list still shows a Test at stumps after the schedule page (live and upcoming only, cached ~5 min) has dropped it; both pages give match URLs and scores. Only matches the books price are kept.
// A finished match drops off those pages soon after the end; a priced one that began in the keep window (24 h, 6 days for a Test, including close of play) is then read from its own match page (the path is in our schedule file).
// For live ones (and ones about to start) the match page (max-age 10 s) adds fresh scores, the current pair, partnership and run rates,
// and the match-scorecard page (getSC4) adds every innings. All three are HTML pages ($LIVE_SOURCE_BASE robots Allow).
// With LIVE_FEED_BASE set, a live match's record and scorecard rows are polled from there first and the pages are the fallback (feed.js).
// Each match also carries `lines`: where every line the books priced for it stands (value, state, Cleared / Missed / Push, Not in XI), settled here with the identity table
// so the browser does no matching of its own. While a match is on that is "so far"; a "final" state in a finished match is its result (the archive job stores those).
// An ETag over the content (never `asOf` or the `reads` counters) lets If-None-Match get a bodyless 304; an error or stale fallback carries no ETag.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { LIVE_SCORE_TTL_MS } from "@cricket/engine/live.js";
import { createFeed } from "@cricket/engine/feed.js";
import { identityIndex, NO_IDENTITY } from "@cricket/engine/identity.js";
import { wireFeed } from "@cricket/engine/wrap-node.js";
import { etagMatches, liveEtag } from "@cricket/engine/live-etag.js";
import { snapshot as inplaySnapshot } from "./inplay.js";

// Where the pages live is configuration, not code: LIVE_SOURCE_BASE (no trailing slash) comes from the deployment's environment variables.
const base = () => {
  const b = String(process.env.LIVE_SOURCE_BASE || "").replace(/\/+$/, "");
  if (!b) throw new Error("LIVE_SOURCE_BASE is not set");
  return b;
};
const UA = "Mozilla/5.0 (compatible; cricket-props-hub/0.2; +https://github.com/dheerajgoel17/cricket-data)";
const HTML_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const FETCH_MS = 8000;
const IDENTITY_FILE = "public/data/identity.json"; // the player-identity table of this deployment, shipped with the function (vercel.json includeFiles)
const IDENTITY_TTL_MS = 30 * 60e3;
const IDENTITY_RETRY_MS = 60e3;

// Where the polled records are (score-feed.js), read first for a live match. Unset, the pages alone are read.
const feedBase = () => process.env.LIVE_FEED_BASE || "";

async function getJson(url) {
  const r = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(FETCH_MS) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

async function getText(url) {
  const r = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(FETCH_MS) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

async function getHtml(url) {
  const r = await fetch(url, { headers: { "user-agent": HTML_UA, accept: "text/html" }, signal: AbortSignal.timeout(FETCH_MS) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

/**
 * The player-identity table (our id <-> the source's id, the names the books use), from the file shipped with this deployment, else from IDENTITY_URL or the site's own
 * production domain. Without it names decide, as before: a missing table costs matches, never a wrong number.
 */
function identityLoader(readIdentity) {
  let identity = { t: 0, ttl: 0, idx: NO_IDENTITY };
  return async () => {
    if (Date.now() - identity.t < identity.ttl) return identity.idx;
    let doc = await readIdentity().catch(() => null);
    const url = process.env.IDENTITY_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}/data/identity.json` : "");
    if (!doc && url) doc = await getJson(url).catch(() => null);
    const idx = identityIndex(doc);
    identity = { t: Date.now(), ttl: idx.size ? IDENTITY_TTL_MS : IDENTITY_RETRY_MS, idx };
    return idx;
  };
}

async function send(res, status, body) {
  return res.status(status).json(wireFeed("live", body));
}

/** A matching If-None-Match ends the response with no body: the client keeps the snapshot it holds (the ETag was over content, never a clock). */
function notModified(res) {
  res.setHeader("Cache-Control", `public, s-maxage=${LIVE_SCORE_TTL_MS / 1000}`);
  const out = res.status(304);
  if (typeof out?.end === "function") out.end();
  else if (typeof res.end === "function") res.end();
  return out;
}

export function liveHandler(readIdentity = () => readFile(join(process.cwd(), IDENTITY_FILE), "utf8").then(JSON.parse), makeFeed = createFeed) {
  const feed = makeFeed({ base, feedBase, getJson, getText, getHtml, loadIdentity: identityLoader(readIdentity), loadInplay: inplaySnapshot, ttlMs: LIVE_SCORE_TTL_MS, readBudget: Number(process.env.LIVE_READ_BUDGET) || undefined });
  return async function handler(req, res) {
    res.setHeader("Cache-Control", `public, s-maxage=${LIVE_SCORE_TTL_MS / 1000}`);
    if (req.method !== "GET") return res.status(405).json({ error: "GET only" });
    try {
      const body = await feed.snapshot();
      const etag = await liveEtag(body);
      res.setHeader("ETag", etag);
      const inm = (req.headers || {})["if-none-match"];
      if (etagMatches(inm, etag)) return notModified(res);
      return send(res, 200, body);
    } catch (e) {
      res.setHeader("Cache-Control", "no-store");
      if (feed.last()) return send(res, 200, { ...feed.last(), stale: true });
      const msg = e.name === "TimeoutError" ? "timeout" : String(e.message || "unavailable").slice(0, 80);
      return send(res, 502, { error: msg, asOf: new Date().toISOString(), source: "live", matches: [] });
    }
  };
}

export default liveHandler();
