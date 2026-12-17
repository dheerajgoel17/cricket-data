import test from "node:test";
import assert from "node:assert/strict";
import worker from "../cloudflare/worker.js";

const BROWSER = { "user-agent": "Mozilla/5.0 Chrome/120.0" };
const ctx = { waitUntil: (p) => p };

test("the Worker's shared snapshot stays a full 200; a matching If-None-Match is answered 304 from it and is never cached", async () => {
  const prior = process.env.DATA_WRAP_KEY;
  process.env.DATA_WRAP_KEY = "test-only";
  const body = JSON.stringify({ asOf: "2026-12-17T05:30:00Z", matches: [{ id: "m1" }] });
  const etag = '"live-1-abc"';
  const calls = [];
  const env = { DATA_WRAP_KEY: "test-only", SNAPSHOTS: { getByName: (name) => ({ fetch: async (url) => {
    calls.push({ name, url });
    return new Response(body, { headers: { "content-type": "application/json", "cache-control": "public, s-maxage=3", etag } });
  } }) } };
  const get = (headers = {}) => worker.fetch(new Request("https://fallback.example/api/live", { headers: { ...BROWSER, ...headers } }), env, ctx);
  try {
    const full = await get();
    assert.equal(full.status, 200);
    assert.equal(full.headers.get("etag"), etag);
    assert.equal(await full.text(), body);
    const was304 = await get({ "if-none-match": etag });
    assert.equal(was304.status, 304);
    assert.equal(was304.headers.get("etag"), etag);
    assert.equal(await was304.text(), "");
    const again = await get();
    assert.equal(again.status, 200, "the next unconditional reader still gets the full body");
    assert.equal(await again.text(), body);
    assert.deepEqual(calls.map((c) => c.name), ["/api/live", "/api/live", "/api/live"]);
    assert.equal(calls.some((c) => c.url.includes("if-none-match")), false);
  } finally {
    if (prior === undefined) delete process.env.DATA_WRAP_KEY;
    else process.env.DATA_WRAP_KEY = prior;
  }
});

test("a 304 answered from the edge cache keeps the cached snapshot and does not overwrite it", async () => {
  const prior = process.env.DATA_WRAP_KEY;
  process.env.DATA_WRAP_KEY = "test-only";
  const body = JSON.stringify({ matches: [{ id: "cached" }] });
  const etag = '"live-1-cached"';
  let puts = 0;
  const realCaches = globalThis.caches;
  globalThis.caches = { default: {
    match: async () => new Response(body, { headers: { "content-type": "application/json", "cache-control": "public, max-age=14400", Age: "1", etag } }),
    put: async () => { puts++; },
  } };
  const env = { DATA_WRAP_KEY: "test-only" };
  const get = (headers = {}) => worker.fetch(new Request("https://fallback.example/api/live", { headers: { ...BROWSER, ...headers } }), env, ctx);
  try {
    const hit = await get({ "if-none-match": etag });
    assert.equal(hit.status, 304);
    assert.equal(hit.headers.get("etag"), etag);
    assert.equal(await hit.text(), "");
    const unresolved = await get({ "if-none-match": '"live-1-other"' });
    assert.equal(unresolved.status, 200);
    assert.equal(await unresolved.text(), body);
    assert.equal(puts, 0, "no 304 ever goes into the shared cache");
  } finally {
    globalThis.caches = realCaches;
    if (prior === undefined) delete process.env.DATA_WRAP_KEY;
    else process.env.DATA_WRAP_KEY = prior;
  }
});

test("the short in-play view uses its own Worker cache key and Durable Object, never the full view's", async () => {
  const prior = process.env.DATA_WRAP_KEY;
  process.env.DATA_WRAP_KEY = "test-only";
  const realCaches = globalThis.caches;
  const asked = [], keys = [], put = [];
  globalThis.caches = { default: { match: async (key) => { keys.push(key); return undefined; }, put: async (key) => { put.push(key); } } };
  const names = [];
  const env = { DATA_WRAP_KEY: "test-only", SNAPSHOTS: { getByName: (name) => ({ fetch: async (url) => { names.push(name); asked.push(url); return new Response("{}", { headers: { "content-type": "application/json" } }); } }) } };
  const get = (path) => worker.fetch(new Request("https://fallback.example" + path, { headers: BROWSER }), env, ctx);
  try {
    assert.equal((await get("/api/inplay?v=2")).status, 200);
    assert.equal((await get("/api/inplay")).status, 200);
    assert.deepEqual(names, ["/api/inplay?v=2", "/api/inplay"]);
    assert.ok(keys[0].endsWith("/api/inplay?v=2"));
    assert.ok(keys[1].endsWith("/api/inplay"));
    assert.ok(put[0].endsWith("/api/inplay?v=2"));
    assert.ok(put[1].endsWith("/api/inplay"));
    assert.equal(new URL(asked[0]).searchParams.get("v"), "2");
  } finally {
    globalThis.caches = realCaches;
    if (prior === undefined) delete process.env.DATA_WRAP_KEY;
    else process.env.DATA_WRAP_KEY = prior;
  }
});
