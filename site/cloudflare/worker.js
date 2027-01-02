import { LIVE_SCORE_TTL_MS } from "@cricket/engine/live.js";
import { etagMatches } from "@cricket/engine/live-etag.js";
import gate from "../api/gate.js";
import adsAdmin from "../api/ads-admin.js";
import geo from "../api/geo.js";
import inplay from "../api/inplay.js";
import { marketHandler } from "../api/market.js";
import trail from "../api/trail.js";
import { liveHandler } from "../api/live.js";
import { unwrapJson } from "../api/load-data.js";
import state from "../api/state.js";
import tips from "../api/tips.js";
import tipsIngest from "../api/tips-ingest.js";
import push from "../api/push.js";
import xFeed from "../api/x-feed.js";
import matchNews from "../api/match-news.js";
import broadcasterLogos from "../api/broadcaster-logos.js";
import middleware, { CRAWLER, crawlerSharePath } from "../middleware.js";
import { media } from "./cards.js";
import { namesOf, shellFor, withBody, withHead } from "./page-head.js";
export { Cards } from "./cards.js";
export { MarketStore } from "./market-store.js";

// /api/inplay's row is ~1.2 MB and is re-read from Supabase on every refresh. The snapshot job writes ~every 15 s but the
// route already tolerates a three-minute-old copy; keeping it for 60 s cuts the biggest Supabase egress read 4x. The
// client's own 15 s poll is unchanged (it hits this cached response).
const ttl = new Map([["/api/live", LIVE_SCORE_TTL_MS / 1000], ["/api/inplay", 60], ["/api/state", 10]]); // only feeds with one shared snapshot per path; match-news takes query strings and runs as a plain route
const routes = new Map([
  ["/api/gate", gate],
  ["/api/geo", geo],
  ["/api/ads-admin", adsAdmin],
  ["/api/trail", trail], // ?a=&b=&start=; where each in-play line of a match has stood since it first appeared
  ["/api/tips", tips], // query filters (?tipster=&status=); cached per query (QUERY_CACHE)
  ["/api/tips-ingest", tipsIngest],
  ["/api/push", push], // the app registers for notifications here (rate limited; it cannot send)
  ["/api/x-feed", xFeed], // the poller reads X timelines through here (token-gated)
  ["/api/broadcaster-logos", broadcasterLogos], // Preview: stored logo URLs (an hour)
  ["/api/match-news", matchNews], // Preview: free news/search links for squad / availability (not DO-cached long)
]);
// Read routes that answer per query. Each visitor's request used to reach the database (their `s-maxage` does nothing for a Worker's own response), so one answer
// per query is now kept at this edge, never longer than the clients' own poll: the seconds it is kept, and the only query names that make a different answer.
const QUERY_CACHE = new Map([
  ["/api/tips", { seconds: 30, params: ["from", "limit", "record", "source", "status", "tipster", "to"] }], // polled every 60 s
  ["/api/trail", { seconds: 15, params: ["a", "b", "start"] }], // polled every 15 s while a match is on
  ["/api/market", { seconds: 15, params: ["a", "b", "start", "id", "brief"] }],
]);
const POST_BODY = new Set([adsAdmin, tipsIngest, push]);
const POST_MAX = new Map([[adsAdmin, 8192], [tipsIngest, 512_000], [push, 32_768]]);

async function readBody(request, maxBytes) {
  const reader = request.body?.getReader();
  const decoder = new TextDecoder();
  let size = 0, text = "";
  while (reader) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.length;
    if (size > maxBytes) {
      await reader.cancel();
      return { error: Response.json({ error: "Request too large" }, { status: 413 }) };
    }
    text += decoder.decode(part.value, { stream: true });
  }
  text += decoder.decode();
  return { text };
}

async function runHandler(handler, request, options) {
  const headers = new Headers();
  let status = 200;
  let body;
  const url = new URL(request.url);
  const req = {
    method: request.method,
    headers: Object.fromEntries(request.headers),
    secure: true,
    query: Object.fromEntries(url.searchParams),
  };
  if (POST_BODY.has(handler) && request.method === "POST") {
    const got = await readBody(request, POST_MAX.get(handler) || 8192);
    if (got.error) return got.error;
    req.body = got.text;
  }
  req.headers["x-forwarded-for"] = request.headers.get("cf-connecting-ip") || "?";
  const res = {
    setHeader(name, value) { headers.set(name, value); },
    status(code) { status = code; return res; },
    json(value) { body = value; return res; },
  };
  await handler(req, res, options);
  return Response.json(body, { status, headers });
}

const feedHandlers = (env) => new Map([
  ["/api/inplay", inplay],
  ["/api/state", state],
  ["/api/live", liveHandler(async () => {
    const response = await env.ASSETS.fetch(new Request("https://assets.invalid/data/identity.json"));
    return response.ok ? unwrapJson(await response.json(), env.DATA_WRAP_KEY) : null;
  })],
]);

/** One prepared response per feed held in `slot` ({ cache, pending }): readers inside its lifetime share it, readers during a run wait for that run. */
async function sharedSnapshot(slot, handler, path, request) {
  if (!slot.cache || Date.now() >= slot.cache.expires) {
    slot.pending ||= (async () => {
      const response = await runHandler(handler, request);
      return {
        body: await response.text(),
        status: response.status,
        headers: [...response.headers],
        expires: Date.now() + (response.ok ? ttl.get(path) * 1000 : 1000),
      };
    })().finally(() => { slot.pending = null; });
    slot.cache = await slot.pending;
  }
  const { body, status, headers } = slot.cache;
  return new Response(body, { status, headers });
}

// One object per feed shares a prepared response across visitors and edge locations.
export class Snapshots {
  constructor(_ctx, env) {
    this.cache = null;
    this.pending = null;
    this.handlers = feedHandlers(env);
  }

  async fetch(request) {
    const path = new URL(request.url).pathname;
    const handler = this.handlers.get(path);
    if (!handler || request.method !== "GET") return new Response(null, { status: 405 });
    return sharedSnapshot(this, handler, path, request);
  }
}

// When a Durable Object cannot answer (the free tier's daily allowance is spent, it is being replaced, the edge cannot reach it) the Worker runs the feed itself,
// one prepared response per feed in this isolate with the same lifetime, instead of a Cloudflare 1101 for every reader of the scores.
const local = { handlers: null, slots: new Map() };
function runHere(path, request, env, key = path) {
  local.handlers ||= feedHandlers(env);
  if (!local.slots.has(key)) local.slots.set(key, { cache: null, pending: null });
  return sharedSnapshot(local.slots.get(key), local.handlers.get(path), path, request);
}

/** The short in-play view (`?v=2`) is a different response: its own edge-cache entry and local slot, never the full view's. */
function feedKey(path, request) {
  return path === "/api/inplay" && new URL(request.url).searchParams.get("v") === "2" ? "/api/inplay?v=2" : path;
}

/** The per-client 304 for /api/live, after the shared 200 response has been taken from the edge or the snapshot slot. */
function liveNotModified(path, request, headers) {
  if (path !== "/api/live") return null;
  const etag = headers.get("etag");
  if (!etag || !etagMatches(request.headers.get("if-none-match"), etag)) return null;
  const out = new Headers(headers);
  out.delete("content-type");
  out.delete("content-length");
  out.delete("content-encoding");
  return new Response(null, { status: 304, headers: out });
}

async function snapshot(path, request, env, ctx) {
  if (request.method !== "GET") return Response.json({ error: "GET only" }, { status: 405 });
  const key = feedKey(path, request);
  const url = new URL(key, request.url);
  const cache = globalThis.caches?.default;
  const cached = await cache?.match(url.href);
  if (cached) {
    // The edge hands back its stored copy with the zone's browser lifetime (4 hours) in place of the one stored with it, and a browser that keeps that copy shows an hours-old feed that a hard refresh does not clear:
    // a hit is sent on with the short lifetime, minus the seconds it has already spent in the cache.
    const headers = new Headers(cached.headers);
    headers.set("Cache-Control", `public, max-age=${Math.max(1, ttl.get(path) - (Number(headers.get("age")) || 0))}`);
    headers.delete("Last-Modified");
    const notModified = liveNotModified(path, request, headers);
    if (notModified) return notModified;
    return new Response(cached.body, { status: cached.status, headers });
  }
  let response;
  try { response = await env.SNAPSHOTS.getByName(key).fetch(url.href); }
  catch { response = await runHere(path, new Request(url.href), env, key); }
  if (!response.ok || !cache || response.headers.get("Cache-Control") === "no-store") {
    return response.ok ? (liveNotModified(path, request, response.headers) || response) : response;
  }
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", `public, max-age=${ttl.get(path)}`);
  const out = new Response(response.body, { status: response.status, headers });
  ctx.waitUntil(cache.put(url.href, out.clone()));
  return liveNotModified(path, request, headers) || out;
}

/** A browser keeps no copy of its own: its poll is what keeps a chart current, and the edge copy makes that cheap. */
function forBrowser(body, status, headers) {
  const out = new Headers(headers);
  out.set("Cache-Control", "no-cache");
  out.delete("x-fresh-until");
  out.delete("Last-Modified");
  return new Response(body, { status, headers: out });
}

/** `handler` behind this edge's copy of the same query. Only a success is kept; `EDGE_CACHE="off"` serves every request from the handler. */
async function queryCached(request, env, ctx, handler) {
  const url = new URL(request.url);
  const { seconds, params } = QUERY_CACHE.get(url.pathname);
  const cache = globalThis.caches?.default;
  if (request.method !== "GET" || !cache || env.EDGE_CACHE === "off") return runHandler(handler, request);
  const key = new URL(url.pathname, url);
  for (const name of params) if (url.searchParams.get(name)) key.searchParams.set(name, url.searchParams.get(name));
  const hit = await cache.match(key.href);
  // the copy's own expiry is checked too: the zone's cache settings must never make a price older than the seconds above
  if (hit && Number(hit.headers.get("x-fresh-until")) > Date.now()) return forBrowser(hit.body, hit.status, hit.headers);
  const response = await runHandler(handler, new Request(key.href, request)); // the handler sees the query the answer is filed under, no more
  if (!response.ok) return response;
  const body = await response.text();
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", `public, max-age=${seconds}`);
  headers.set("x-fresh-until", String(Date.now() + seconds * 1000));
  ctx.waitUntil(cache.put(key.href, new Response(body, { status: response.status, headers })));
  return forBrowser(body, response.status, headers);
}

const marketStore = (env, query = "") => env.MARKETS.getByName("log").fetch(`https://markets.invalid/${query}`);
// the recorder keeps itself going; live traffic starts it after a first deploy (and would restart it), at most once in ten minutes per isolate
let woken = 0;
function wake(env, ctx) {
  if (!env.MARKETS || Date.now() - woken < 600e3) return;
  woken = Date.now();
  ctx.waitUntil(Promise.resolve().then(() => marketStore(env)).catch(() => {}));
}

const NO_STORE = { "Cache-Control": "no-store" };

// `not_found_handling` is "none", so only a path with no static file reaches the Worker (existing assets are served, uncounted, by the assets layer).
// A page route (no file extension: /props, /player/12) gets the app shell; anything else that is missing (a chunk of an older build, a stale data file) is a real 404 that no cache may keep,
// because the single-page fallback used to answer those with HTML that a long-lived cache entry then held under a hashed URL for a year.
async function page(request, env, url) {
  if (!["GET", "HEAD"].includes(request.method)) return new Response("Not found", { status: 404, headers: NO_STORE });
  const asset = await env.ASSETS.fetch(request);
  if (asset.status !== 404) return asset;
  if (/\.[A-Za-z0-9]+$/.test(url.pathname) || /^\/(assets|books|\.well-known)\//.test(url.pathname)) return new Response("Not found", { status: 404, headers: NO_STORE });
  const shell = await env.ASSETS.fetch(new Request(new URL("/", url), request));
  const headers = new Headers(shell.headers);
  headers.set("Cache-Control", "public, max-age=0, must-revalidate");
  if (!shell.ok) return new Response(shell.body, { status: shell.status, headers });
  // a path the app has no page for answers 404 (the app still shows its not-found screen); a player, team, competition or ground gets its own title
  const entity = /^\/(player|team|venue|league)\/\d/.test(url.pathname);
  const head = shellFor(url.pathname, entity ? await loadNames(env) : null);
  headers.delete("content-length");
  if (head.status === 404) headers.set("Cache-Control", "no-store");
  const body = request.method === "HEAD" ? null : withBody(withHead(await shell.text(), head), url.pathname, head);
  return new Response(body, { status: head.status, headers });
}

// A file read once per deploy (a new deploy is a new isolate). Only the finished value is kept, never the promise: the runtime cancels a request's reads when it
// ends, so a promise shared across requests can stay unsettled for good and fail every later request of the isolate.
function oncePerDeploy(read) {
  const done = new WeakMap();
  return async (env) => {
    const kept = done.get(env.ASSETS);
    if (kept) return kept;
    const value = await read(env).catch(() => null);
    if (value) done.set(env.ASSETS, value);
    return value;
  };
}

// The names in the site's index; null when the file cannot be read, and then no entity page turns into a 404.
const loadNames = oncePerDeploy(async (env) => {
  const r = await env.ASSETS.fetch(new Request("https://assets.invalid/data/index.json"));
  return r.ok ? namesOf(unwrapJson(await r.json(), env.DATA_WRAP_KEY || "")) : null;
});

// The build lists the content hash of every data file (`data-manifest.json`, the same values the page carries as `window.__DV`).
// A `?v=` URL is kept as immutable only when it names the bytes this deploy holds: a page of the previous build (or a deploy still rolling out)
// asking for its own hash gets the current file once, uncached, and never leaves an old body behind under a new hashed URL.
const loadManifest = oncePerDeploy(async (env) => {
  const r = await env.ASSETS.fetch(new Request("https://assets.invalid/data-manifest.json"));
  return r.ok ? r.json() : null;
});

async function dataFile(request, env, url) {
  const asset = await env.ASSETS.fetch(request);
  const headers = new Headers(asset.headers);
  const v = url.searchParams.get("v");
  let cache = url.pathname === "/data/meta.json" ? "public, max-age=60" : "private, max-age=120";
  if (asset.status !== 200) cache = "no-store";
  else if (v) {
    const m = await loadManifest(env);
    cache = m && m[url.pathname.slice("/data/".length)] === v ? "private, max-age=31536000, immutable" : "no-store";
  }
  headers.set("Cache-Control", cache);
  headers.set("X-Robots-Tag", "noindex, nofollow, nosnippet");
  return new Response(asset.body, { status: asset.status, headers });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (!env.DATA_WRAP_KEY?.trim() || process.env.DATA_WRAP_KEY !== env.DATA_WRAP_KEY) {
      return Response.json({ error: "Fallback is not configured" }, { status: 503 });
    }
    if (path.startsWith("/card/") || path === "/api/card" || path === "/api/og") {
      try { return await media(request, env, ctx); }
      catch {
        if (path.startsWith("/card/")) return Response.redirect(new URL("/og.png", url), 302);
        return Response.json({ error: "Card rendering temporarily unavailable" }, { status: 503 });
      }
    }
    if (path.startsWith("/share/") || path === "/api/share") {
      return media(request, env, ctx, path === "/api/share" ? url.searchParams.get("path") || "" : path.slice(7));
    }
    if (CRAWLER.test(request.headers.get("user-agent") || "") && /^\/(?:player|fixture|venue)\//.test(path)) {
      return media(request, env, ctx, crawlerSharePath(url));
    }
    if (!path.startsWith("/data/") && !path.startsWith("/api/")) return page(request, env, url);
    const denied = await middleware(request);
    if (denied) return denied;
    if (path.startsWith("/api/")) {
      if (path === "/api/live") wake(env, ctx);
      // ?a=&b=&start=; the match's saved prices as chart series
      if (path === "/api/market") return queryCached(request, env, ctx, marketHandler(async (q) => (await marketStore(env, `?${new URLSearchParams(q)}`)).json()));
      if (QUERY_CACHE.has(path)) return queryCached(request, env, ctx, routes.get(path));
      if (ttl.has(path)) return snapshot(path, request, env, ctx);
      if (path === "/api/tips-ingest") return runHandler(tipsIngest, request, {
        readExitOdds: async (q) => (await marketStore(env, `?${new URLSearchParams(q)}`)).json(),
      });
      const handler = routes.get(path);
      const options = handler === matchNews ? { readSnapshot: async () => {
        const r = await env.ASSETS.fetch(new Request("https://assets.invalid/data/news-snapshot.json"));
        if (!r.ok) return null;
        return unwrapJson(await r.json(), env.DATA_WRAP_KEY || "");
      } } : undefined;
      return handler ? runHandler(handler, request, options) : Response.json({ error: "Not found" }, { status: 404 });
    }
    return dataFile(request, env, url);
  },
};
