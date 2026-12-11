// GET /api/match-news?a=&b=&series= → { asOf, items, byKind } for Match Preview.
// Free discovery only: NEWS_SEARCH_URL (DOC artlist), optional NEWS_RSS_URL, optional SEARCH_API_KEY + SEARCH_CX + SEARCH_API_URL.
// Cached ~15 min. Never used for settlement. Empty when no search env is set.
import { buildMatchNews, newsQueries, parseRss, parseSearchArtlist, parseWebSearch } from "@cricket/engine/match-news.js";

const UA = "Mozilla/5.0 (compatible; cricket-props-hub/0.2; +https://github.com/dheerajgoel17/cricket-data)";
const FETCH_MS = 10000;
const CACHE_MS = 15 * 60e3;
const GAP_MS = 5500; // DOC search asks for ~1 request / 5 s
const MAX_QUERIES = 3;

const cache = new Map(); // key -> { t, body }
let lastSearchAt = 0;

function empty(extra = {}) {
  return { asOf: new Date().toISOString(), a: "", b: "", series: "", items: [], byKind: { squad: [], availability: [], preview: [] }, ...extra };
}

async function getText(url) {
  const r = await fetch(url, { headers: { "user-agent": UA, accept: "*/*" }, signal: AbortSignal.timeout(FETCH_MS) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

async function getJson(url) {
  const r = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(FETCH_MS) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function throttle() {
  const wait = GAP_MS - (Date.now() - lastSearchAt);
  if (wait > 0) await sleep(wait);
  lastSearchAt = Date.now();
}

/** Build a DOC artlist URL from NEWS_SEARCH_URL base (no query string) + q. */
function artlistUrl(base, q) {
  const root = String(base || "").replace(/\/+$/, "");
  if (!root) return "";
  const query = `${q} sourcelang:english`;
  const u = new URL(root.includes("?") ? root : `${root}`);
  if (!root.includes("?")) {
    u.searchParams.set("query", query);
    u.searchParams.set("mode", "artlist");
    u.searchParams.set("maxrecords", "12");
    u.searchParams.set("format", "json");
    u.searchParams.set("timespan", "14d");
  } else {
    // Caller supplied a full template URL with existing params; only set query.
    u.searchParams.set("query", query);
  }
  return u.toString();
}

function cseUrl(q) {
  const key = String(process.env.SEARCH_API_KEY || "").trim();
  const cx = String(process.env.SEARCH_CX || "").trim();
  const base = String(process.env.SEARCH_API_URL || "").replace(/\/+$/, "");
  if (!key || !cx || !base) return "";
  const u = new URL(base);
  u.searchParams.set("key", key);
  u.searchParams.set("cx", cx);
  u.searchParams.set("q", q);
  u.searchParams.set("num", "8");
  return u.toString();
}

async function pullSearch(queries) {
  const base = String(process.env.NEWS_SEARCH_URL || "").trim();
  const lists = [];
  if (!base) return lists;
  for (const q of queries.slice(0, MAX_QUERIES)) {
    const url = artlistUrl(base, q);
    if (!url) continue;
    try {
      await throttle();
      const doc = await getJson(url);
      lists.push(parseSearchArtlist(doc));
    } catch {
      lists.push([]);
    }
  }
  return lists;
}

async function pullCse(queries) {
  const lists = [];
  for (const q of queries.slice(0, 2)) {
    const url = cseUrl(q);
    if (!url) break;
    try {
      const doc = await getJson(url);
      lists.push(parseWebSearch(doc));
    } catch {
      lists.push([]);
    }
  }
  return lists;
}

async function pullRss() {
  const url = String(process.env.NEWS_RSS_URL || "").trim();
  if (!url) return [];
  try {
    return parseRss(await getText(url));
  } catch {
    return [];
  }
}

export async function loadMatchNews(query = {}) {
  const a = String(query.a || "").trim();
  const b = String(query.b || "").trim();
  const series = String(query.series || "").trim();
  if (!a && !b) return empty({ error: "a and b required" });
  const key = `${a}|${b}|${series}`.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < CACHE_MS) return hit.body;

  const hasSearch = !!(process.env.NEWS_SEARCH_URL || "").trim();
  const hasRss = !!(process.env.NEWS_RSS_URL || "").trim();
  const hasCse = !!(process.env.SEARCH_API_KEY || "").trim() && !!(process.env.SEARCH_CX || "").trim() && !!(process.env.SEARCH_API_URL || "").trim();
  if (!hasSearch && !hasRss && !hasCse) {
    const body = empty({ a, b, series, error: "news search is off" });
    cache.set(key, { t: Date.now(), body });
    return body;
  }

  const queries = newsQueries(a, b, series);
  const [searchLists, cseLists, rss] = await Promise.all([
    pullSearch(queries),
    pullCse(queries),
    pullRss(),
  ]);
  const body = buildMatchNews([...searchLists, ...cseLists, rss], { a, b, series, limit: 24 });
  cache.set(key, { t: Date.now(), body });
  return body;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=600");
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });
  try {
    return res.status(200).json(await loadMatchNews(req.query || {}));
  } catch (e) {
    return res.status(502).json(empty({ error: String(e?.message || e) }));
  }
}
