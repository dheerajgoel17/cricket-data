import test from "node:test";
import assert from "node:assert/strict";
import { liveHandler } from "../api/live.js";
import worker from "../cloudflare/worker.js";

const snapshot = (asOf = "2026-12-17T10:00:00Z", score = "151/4") => ({
  asOf, source: "live", delaySec: 3, linked: 2, reads: { live: 1 }, matches: [{ id: "m1", status: "live", score }],
});

function handlerReply() {
  let status = 200, body, ended = false;
  const headers = {};
  const res = {
    setHeader(k, v) { headers[k.toLowerCase()] = v; return res; },
    status(code) { status = code; return res; },
    json(value) { body = value; return res; },
    end() { ended = true; return res; },
  };
  return { res, req: (inbound = {}) => ({ method: "GET", headers: inbound }), get: () => ({ status, body, ended, headers }) };
}

test("the live handler returns ETag, 304 for its match, and 200 for an old client or changed content", async () => {
  let current = snapshot();
  const feed = { snapshot: async () => current, last: () => current };
  const handler = liveHandler(async () => null, () => feed);
  const run = async (inbound = {}) => {
    const r = handlerReply();
    await handler(r.req(inbound), r.res);
    return r.get();
  };
  const first = await run();
  assert.equal(first.status, 200);
  assert.match(first.headers.etag, /^"live-[0-9a-f]{64}"$/);
  assert.equal((await run({ "if-none-match": first.headers.etag })).status, 304);
  assert.equal((await run({ "if-none-match": `W/${first.headers.etag}` })).status, 304);
  assert.equal((await run({ "if-none-match": '"other"' })).status, 200);
  assert.equal((await run()).status, 200, "an old client gets the full body");

  current = snapshot("2026-12-17T10:00:03Z");
  assert.equal((await run({ "if-none-match": first.headers.etag })).status, 304, "only the clock moved");
  current = snapshot("2026-12-17T10:00:03Z", "155/4");
  const changed = await run({ "if-none-match": first.headers.etag });
  assert.equal(changed.status, 200);
  assert.notEqual(changed.headers.etag, first.headers.etag);
});

test("a stale fallback has no validator, so the next poll cannot be a 304", async () => {
  const current = snapshot();
  const feed = { snapshot: async () => { throw new Error("upstream down"); }, last: () => current };
  const handler = liveHandler(async () => null, () => feed);
  const r = handlerReply();
  await handler(r.req({ "if-none-match": '"any"' }), r.res);
  const first = r.get();
  assert.equal(first.status, 200);
  assert.equal(first.body.stale, true);
  assert.equal(first.headers.etag, undefined);
});

const browser = { "user-agent": "Mozilla/5.0 Chrome/120.0", "sec-fetch-site": "same-origin" };
function workerFetch(env, headers = {}, ctx = { waitUntil: (p) => p }) {
  return worker.fetch(new Request("https://fallback.example/api/live", { headers: { ...browser, ...headers } }), env, ctx);
}
function workerEnv(body, etag) {
  return {
    DATA_WRAP_KEY: "test-only",
    SNAPSHOTS: { getByName: () => ({ fetch: async () => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json", "cache-control": "public, max-age=3", ...(etag ? { etag } : {}) } }) }) },
  };
}

test("the Worker answers a matching If-None-Match with 304 and an old client with 200", async () => {
  const prior = process.env.DATA_WRAP_KEY;
  process.env.DATA_WRAP_KEY = "test-only";
  try {
    const body = snapshot();
    const env = workerEnv(body, '"live-abc"');
    const old = await workerFetch(env);
    assert.equal(old.status, 200);
    assert.deepEqual(await old.json(), body);
    assert.equal(old.headers.get("etag"), '"live-abc"');
    const hit = await workerFetch(env, { "if-none-match": '"live-abc"' });
    assert.equal(hit.status, 304);
    assert.equal(await hit.text(), "");
    assert.equal(hit.headers.get("etag"), '"live-abc"');
    assert.equal((await workerFetch(env, { "if-none-match": '"other"' })).status, 200);
    assert.equal((await workerFetch(env, { "if-none-match": 'W/"live-abc"' })).status, 304);
  } finally {
    if (prior === undefined) delete process.env.DATA_WRAP_KEY; else process.env.DATA_WRAP_KEY = prior;
  }
});

test("the edge cache path also honours If-None-Match without asking the snapshot slot again", async () => {
  const prior = process.env.DATA_WRAP_KEY, priorCaches = globalThis.caches;
  process.env.DATA_WRAP_KEY = "test-only";
  const store = new Map();
  globalThis.caches = { default: {
    match: async (key) => store.get(key)?.clone(),
    put: async (key, response) => { store.set(key, new Response(await response.text(), { status: response.status, headers: response.headers })); },
  } };
  try {
    let calls = 0;
    const env = { DATA_WRAP_KEY: "test-only", SNAPSHOTS: { getByName: () => ({ fetch: async () => { calls++; return new Response(JSON.stringify(snapshot()), { status: 200, headers: { "content-type": "application/json", "cache-control": "public, max-age=3", etag: '"live-cached"' } }); } }) } };
    const waits = [];
    const ctx = { waitUntil: (p) => waits.push(p) };
    const first = await workerFetch(env, {}, ctx);
    assert.equal(first.status, 200);
    await Promise.all(waits);
    assert.equal(calls, 1);
    const second = await workerFetch(env, { "if-none-match": '"live-cached"' }, ctx);
    assert.equal(second.status, 304);
    assert.equal(calls, 1, "the cached representation is reused without refreshing the DO");
    const old = await workerFetch(env, {}, ctx);
    assert.equal(old.status, 200);
    assert.equal(calls, 1);
  } finally {
    globalThis.caches = priorCaches;
    if (prior === undefined) delete process.env.DATA_WRAP_KEY; else process.env.DATA_WRAP_KEY = prior;
  }
});

test("a snapshot without an ETag is never turned into a 304", async () => {
  const prior = process.env.DATA_WRAP_KEY;
  process.env.DATA_WRAP_KEY = "test-only";
  try {
    const res = await workerFetch(workerEnv(snapshot(), null), { "if-none-match": '"live-abc"' });
    assert.equal(res.status, 200);
  } finally {
    if (prior === undefined) delete process.env.DATA_WRAP_KEY; else process.env.DATA_WRAP_KEY = prior;
  }
});
