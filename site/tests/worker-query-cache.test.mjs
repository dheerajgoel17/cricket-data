// /api/tips, /api/trail and /api/market: one database read per query per cache window, however many visitors ask.
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../cloudflare/worker.js";

const KEY = "test-only", ORIGIN = "https://site.example";
const BROWSER = { "user-agent": "Mozilla/5.0 Chrome/120.0", "sec-fetch-site": "same-origin" };
const TRAIL = "/api/trail?a=Australia&b=India&start=2026-12-13T04:00:00Z";

/** The edge cache as the Worker sees it: whole responses by URL. */
function edge() {
  const kept = new Map();
  return {
    default: {
      async match(url) { return kept.get(url)?.clone(); },
      async put(url, res) { kept.set(url, res.clone()); },
    },
    kept,
  };
}

async function harness(run, { env = {}, ok = true } = {}) {
  const prior = { fetch: globalThis.fetch, caches: globalThis.caches, now: Date.now, env: { ...process.env } };
  const reads = [];
  let clock = Date.parse("2026-12-13T10:00:00Z");
  const cache = edge();
  globalThis.caches = cache;
  Date.now = () => clock;
  globalThis.fetch = async (url) => { reads.push(String(url)); return ok ? Response.json([]) : new Response("down", { status: 500 }); };
  Object.assign(process.env, { DATA_WRAP_KEY: KEY, SUPABASE_URL: "https://db.invalid", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_KEY: "service" });
  const pending = [];
  const ctx = { waitUntil: (p) => pending.push(p) };
  const get = async (path, init = {}) => {
    const res = await worker.fetch(new Request(ORIGIN + path, { headers: BROWSER, ...init }), { DATA_WRAP_KEY: KEY, ...env }, ctx);
    await Promise.all(pending.splice(0));
    return res;
  };
  try {
    await run({ get, reads, cache, wait: (s) => { clock += s * 1000; } });
  } finally {
    globalThis.fetch = prior.fetch;
    globalThis.caches = prior.caches;
    Date.now = prior.now;
    process.env = prior.env;
  }
}

test("the same query is read once per window, whatever else the address carries", () => harness(async ({ get, reads, wait }) => {
  const first = await get(TRAIL);
  assert.equal(first.status, 200);
  const once = reads.length;
  assert.equal(once, 1);
  for (const path of [TRAIL, "/api/trail?start=2026-12-13T04:00:00Z&b=India&a=Australia&cachebust=9"]) {
    const res = await get(path);
    assert.equal(res.headers.get("cache-control"), "no-cache", "the browser asks again each poll");
    assert.equal(res.headers.get("x-fresh-until"), null);
  }
  assert.equal(reads.length, once);
  wait(16);
  await get(TRAIL);
  assert.equal(reads.length, 2 * once, "read again after 15 s");
}));

test("a different query is its own answer, and the tips feed is kept for 30 s", () => harness(async ({ get, reads, wait }) => {
  await get("/api/tips?tipster=a");
  const once = reads.length;
  await get("/api/tips?tipster=b");
  assert.ok(reads.length > once, "another tipster is read");
  const two = reads.length;
  wait(29);
  await get("/api/tips?tipster=a");
  assert.equal(reads.length, two);
  wait(2);
  await get("/api/tips?tipster=a");
  assert.ok(reads.length > two);
}));

test("a failure is never kept", () => harness(async ({ get, reads, cache }) => {
  assert.equal((await get(TRAIL)).status, 502);
  assert.equal((await get(TRAIL)).status, 502);
  assert.equal(reads.length, 2);
  assert.equal((await get("/api/trail?a=Australia")).status, 400);
  assert.equal(cache.kept.size, 0);
}, { ok: false }));

test("EDGE_CACHE=off serves every request from the route", () => harness(async ({ get, reads, cache }) => {
  await get(TRAIL);
  await get(TRAIL);
  assert.equal(reads.length, 2);
  assert.equal(cache.kept.size, 0);
}, { env: { EDGE_CACHE: "off" } }));
