// GET /api/match-news?a=&b=&series= → { asOf, items, byKind } for Match Preview.
// Free discovery only: NEWS_SEARCH_URL (DOC artlist), optional NEWS_RSS_URL, optional SEARCH_API_KEY + SEARCH_CX + SEARCH_API_URL.
// Cached ~15 min (empty / rate-limited caches shorter). Never used for settlement.
import { buildMatchNews, newsLocale, newsQueries, parseRss, parseSearchArtlist, parseWebSearch } from "@cricket/engine/match-news.js";

const UA = "Mozilla/5.0 (compatible; cricket-props-hub/0.2; +https://github.com/dheerajgoel17/cricket-data)";
const CACHE_MS = 15 * 60e3;
const EMPTY_CACHE_MS = 45e3; // do not lock empty after a rate-limit miss
const GAP_MS = 6000; // DOC search: one request / ~5 s
const MAX_QUERIES = 2;
// DOC search is often slow to connect: a long timeout. The global fetch (the Worker has no undici dispatcher; it was emptying Preview there).
const FETCH_TIMEOUT_MS = 45_000;

const cache = new Map(); // key -> { t, body, ttl }
let lastSearchAt = 0;

function empty(extra = {}) {
  return { asOf: new Date().toISOString(), a: "", b: "", series: "", items: [], byKind: { squad: [], availability: [], preview: [] }, ...extra };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function throttle() {
  const wait = GAP_MS - (Date.now() - lastSearchAt);
  if (wait > 0) await sleep(wait);
  lastSearchAt = Date.now();
}

async function fetchBody(url) {
  const r = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      "user-agent": UA,
      accept: "application/rss+xml, application/xml, text/xml, application/json, text/plain, */*",
      "accept-language": "en-US,en;q=0.9",
    },
  });
  const text = await r.text();
  return { ok: r.ok, status: r.status, text };
}

function isRateLimit(text, status) {
  if (status === 429) return true;
  return /limit requests to one every/i.test(String(text || ""));
}

/** Build a DOC artlist URL from NEWS_SEARCH_URL base + q. */
function artlistUrl(base, q) {
  const root = String(base || "").replace(/\/+$/, "");
  if (!root) return "";
  const query = `${q} sourcelang:english`;
  const u = new URL(root);
  u.searchParams.set("query", query);
  u.searchParams.set("mode", "artlist");
  u.searchParams.set("maxrecords", "25");
  u.searchParams.set("format", "json");
  u.searchParams.set("timespan", "30d");
  u.searchParams.set("sort", "DateDesc");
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

async function pullOneSearch(url) {
  try {
    await throttle();
    let { ok, status, text } = await fetchBody(url);
    if (isRateLimit(text, status)) {
      await sleep(GAP_MS);
      await throttle();
      ({ ok, status, text } = await fetchBody(url));
    }
    if (isRateLimit(text, status)) return { items: [], rateLimited: true };
    if (!ok) return { items: [], rateLimited: false };
    return { items: parseSearchArtlist(JSON.parse(text)), rateLimited: false };
  } catch {
    return { items: [], rateLimited: false };
  }
}

async function pullSearch(queries) {
  const base = String(process.env.NEWS_SEARCH_URL || "").trim();
  const lists = [];
  let rateLimited = false;
  if (!base) return { lists, rateLimited };
  for (const q of queries.slice(0, MAX_QUERIES)) {
    const url = artlistUrl(base, q);
    if (!url) continue;
    const got = await pullOneSearch(url);
    lists.push(got.items);
    if (got.rateLimited) rateLimited = true;
  }
  return { lists, rateLimited };
}

async function pullCse(queries) {
  const lists = [];
  for (const q of queries.slice(0, 1)) {
    const url = cseUrl(q);
    if (!url) break;
    try {
      const { ok, text } = await fetchBody(url);
      if (!ok) { lists.push([]); continue; }
      lists.push(parseWebSearch(JSON.parse(text)));
    } catch {
      lists.push([]);
    }
  }
  return lists;
}

/** One or more static cricket RSS URLs (comma / whitespace / newline separated). */
function rssFeedUrls() {
  return String(process.env.NEWS_RSS_URL || "")
    .split(/[\s,]+/)
    .map((u) => u.trim())
    .filter((u) => /^https?:\/\//i.test(u));
}

async function pullRss() {
  const urls = rssFeedUrls();
  if (!urls.length) return [];
  const lists = await Promise.all(urls.map(async (url) => {
    try {
      const { ok, text } = await fetchBody(url);
      return ok ? parseRss(text) : [];
    } catch {
      return [];
    }
  }));
  return lists.flat();
}

/** Optional RSS search template with `{q}` (and `{hl}` `{gl}` `{ceid}`, the edition for the fixture's league or sides) (e.g. Google News RSS). Free, no key — better than DOC artlist when that API is rate-limited. */
async function pullRssSearch(queries, loc) {
  const tmpl = String(process.env.NEWS_RSS_SEARCH_URL || "").trim();
  if (!tmpl || !tmpl.includes("{q}")) return [];
  const lists = [];
  for (const q of queries.slice(0, 2)) {
    const url = tmpl.replaceAll("{q}", encodeURIComponent(q)).replaceAll("{hl}", loc.hl).replaceAll("{gl}", loc.gl).replaceAll("{ceid}", encodeURIComponent(loc.ceid).replace("%3A", ":"));
    try {
      const { ok, text } = await fetchBody(url);
      lists.push(ok ? parseRss(text) : []);
    } catch {
      lists.push([]);
    }
  }
  return lists;
}

export async function loadMatchNews(query = {}, { readSnapshot } = {}) {
  const a = String(query.a || "").trim();
  const b = String(query.b || "").trim();
  const series = String(query.series || "").trim();
  const terms = String(query.terms || "").replace(/[^\w\s]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80); // extra search words (the article writer asks for pitch, XI, prediction)
  if (!a && !b) return empty({ error: "a and b required" });
  const key = `${a}|${b}|${series}|${terms}`.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < hit.ttl) return hit.body;

  const hasSearch = !!(process.env.NEWS_SEARCH_URL || "").trim();
  const hasRss = !!(process.env.NEWS_RSS_URL || "").trim();
  const hasRssSearch = !!(process.env.NEWS_RSS_SEARCH_URL || "").trim();
  const hasCse = !!(process.env.SEARCH_API_KEY || "").trim() && !!(process.env.SEARCH_CX || "").trim() && !!(process.env.SEARCH_API_URL || "").trim();
  let snapshot;
  try { snapshot = await readSnapshot?.(); } catch { /* live RSS remains the fallback */ }
  const snapAge = Date.now() - Date.parse(snapshot?.asOf || "");
  const retained = snapshot?.version === 1 && snapAge >= 0 && snapAge <= 7 * 86_400_000 && Array.isArray(snapshot.items) && snapshot.items.length;
  if (!hasSearch && !hasRss && !hasRssSearch && !hasCse && !retained) {
    const body = empty({ a, b, series, error: "news search is off" });
    cache.set(key, { t: Date.now(), ttl: CACHE_MS, body });
    return body;
  }

  const queries = newsQueries(a, b, series || "Big Bash");
  if (terms && queries.length) queries.splice(1, 1, `${queries[0]} (${terms.split(" ").join(" OR ")})`);
  // RSS search first (fast, free); static RSS; DOC artlist last (slow + rate-limited)
  const rssSearchLists = await pullRssSearch(queries, newsLocale(a, b, series));
  const rss = retained ? snapshot.items : await pullRss();
  const cseLists = await pullCse(queries);
  let searchLists = [], rateLimited = false;
  const early = buildMatchNews([...rssSearchLists, ...cseLists, rss], { a, b, series: series || "Big Bash League", limit: 24 });
  if (early.items.length >= 4 || !hasSearch) {
    const ttl = early.items.length ? CACHE_MS : EMPTY_CACHE_MS;
    if (retained) early.rssAsOf = snapshot.asOf;
    cache.set(key, { t: Date.now(), ttl, body: early });
    return early;
  }
  ({ lists: searchLists, rateLimited } = await pullSearch(queries));
  const body = buildMatchNews([...rssSearchLists, ...searchLists, ...cseLists, rss], { a, b, series: series || "Big Bash League", limit: 24 });
  if (retained) body.rssAsOf = snapshot.asOf;
  if (rateLimited && !body.items.length) body.warning = "news search rate-limited; try again in a minute";
  const ttl = body.items.length ? CACHE_MS : EMPTY_CACHE_MS;
  cache.set(key, { t: Date.now(), ttl, body });
  return body;
}

export default async function handler(req, res, options) {
  res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=600");
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });
  try {
    return res.status(200).json(await loadMatchNews(req.query || {}, options));
  } catch (e) {
    return res.status(502).json(empty({ error: String(e?.message || e) }));
  }
}
