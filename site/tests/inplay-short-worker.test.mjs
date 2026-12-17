import test from "node:test";
import assert from "node:assert/strict";
import worker from "../cloudflare/worker.js";

const BROWSER = { "user-agent": "Mozilla/5.0 Chrome/120.0" };
const ctx = { waitUntil: (p) => p };

test("the short in-play view uses its own Worker cache key and Durable Object, never the full view's", async () => {
  const prior = process.env.DATA_WRAP_KEY;
  process.env.DATA_WRAP_KEY = "test-only";
  const realCaches = globalThis.caches;
  const asked = [], keys = [], put = [], names = [];
  globalThis.caches = { default: {
    match: async (key) => { keys.push(key); return undefined; },
    put: async (key) => { put.push(key); },
  } };
  const env = { DATA_WRAP_KEY: "test-only", SNAPSHOTS: { getByName: (name) => ({ fetch: async (url) => {
    names.push(name); asked.push(url);
    return new Response("{}", { headers: { "content-type": "application/json" } });
  } }) } };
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
