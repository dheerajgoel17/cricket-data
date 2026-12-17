import test from "node:test";
import assert from "node:assert/strict";
import { etagMatches, liveContentText, liveEtag } from "@cricket/engine/live-etag.js";

const body = (over = {}) => ({ asOf: "2026-12-17T05:30:00.000Z", source: "live", delaySec: 3, linked: 4, reads: { live: 3, polled: 0 }, matches: [{ id: "m1", status: "live", teams: [{ name: "A", display: "12/1" }, { name: "B", display: "0/0" }] }], ...over });

function fakeRes() {
  const state = { status: 200, body: undefined, ended: false }, headers = {};
  const res = {
    setHeader(k, v) { headers[String(k).toLowerCase()] = String(v); },
    status(c) { state.status = c; return res; },
    json(v) { state.body = v; return res; },
    end() { state.ended = true; return res; },
  };
  return { res, state, headers };
}

async function call(handler, headers = {}) {
  const r = fakeRes();
  await handler({ method: "GET", headers }, r.res);
  return r;
}

test("the live ETag is a version of the content only: it ignores asOf and reads, and changes with every real change", async () => {
  const a = await liveEtag(body()), b = await liveEtag(body({ asOf: "2026-12-17T05:30:05.000Z", reads: { live: 0, polled: 3 } }));
  assert.equal(a, b);
  assert.match(a, /^"live-1-[0-9a-f]{32}"$/);
  assert.notEqual(a, await liveEtag(body({ matches: [{ id: "m1", status: "final" }] })), "a changed score is a new version");
  assert.equal(liveContentText({ b: 1, a: { d: 2, c: 3 }, asOf: "x" }), '{"a":{"c":3,"d":2},"b":1}', "keys have a fixed order and the clock is left out");
  assert.equal(etagMatches(a, a), true);
  assert.equal(etagMatches(`W/${a}`, a), true);
  assert.equal(etagMatches(`"other", ${a}`, a), true);
  assert.equal(etagMatches("*", a), true);
  assert.equal(etagMatches('"other"', a), false);
  assert.equal(etagMatches(undefined, a), false);
});

test("a matching If-None-Match gets 304 with no body; unchanged polls stay 304, changed content is 200 with a new ETag", async () => {
  const saved = { w: process.env.DATA_WRAP_KEY, y: process.env.WRAP_ROUTES };
  delete process.env.DATA_WRAP_KEY; delete process.env.WRAP_ROUTES;
  const { liveHandler } = await import("../api/live.js");
  let current = body();
  const feed = { snapshot: async () => current, last: () => null };
  const handler = liveHandler(async () => null, () => feed);
  try {
    const first = await call(handler);
    assert.equal(first.state.status, 200);
    const etag = first.headers.etag;
    assert.match(etag, /^"live-1-/);
    assert.equal(first.state.body.matches[0].id, "m1");

    current = body({ asOf: "2026-12-17T05:30:05.000Z", reads: { live: 0 } }); // only the volatile fields change
    const same = await call(handler, { "if-none-match": etag });
    assert.equal(same.state.status, 304);
    assert.equal(same.headers.etag, etag);
    assert.equal(same.state.body, undefined, "304 has no body");
    assert.equal(same.state.ended, true);

    current = body({ matches: [{ id: "m1", status: "final" }, { id: "m2", status: "live" }] });
    const changed = await call(handler, { "if-none-match": etag });
    assert.equal(changed.state.status, 200);
    assert.notEqual(changed.headers.etag, etag);
    assert.equal(changed.state.body.matches.length, 2);
  } finally {
    for (const [k, v] of [["DATA_WRAP_KEY", saved.w], ["WRAP_ROUTES", saved.y]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});

test("an old client (no If-None-Match), a reconnect ask and a stale validator always get the full 200 body", async () => {
  const saved = { w: process.env.DATA_WRAP_KEY, y: process.env.WRAP_ROUTES };
  delete process.env.DATA_WRAP_KEY; delete process.env.WRAP_ROUTES;
  const { liveHandler } = await import("../api/live.js");
  const current = body();
  const feed = { snapshot: async () => current, last: () => null };
  const handler = liveHandler(async () => null, () => feed);
  try {
    const old = await call(handler); // an old client sends no validator
    assert.equal(old.state.status, 200);
    assert.equal(old.state.body.matches.length, 1);
    const gap = await call(handler, { "if-none-match": '"live-1-00000000000000000000000000000000"' });
    assert.equal(gap.state.status, 200, "a validator from another version is a miss, not a 304");
    assert.equal(gap.state.body.matches.length, 1);
    const reconnect = await call(handler, { "if-none-match": "" });
    assert.equal(reconnect.state.status, 200);
  } finally {
    for (const [k, v] of [["DATA_WRAP_KEY", saved.w], ["WRAP_ROUTES", saved.y]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});

test("an error fallback is a stale 200 with no ETag, so it can never answer 304 and hide the failure", async () => {
  const saved = { w: process.env.DATA_WRAP_KEY, y: process.env.WRAP_ROUTES };
  delete process.env.DATA_WRAP_KEY; delete process.env.WRAP_ROUTES;
  const { liveHandler } = await import("../api/live.js");
  const last = body();
  let fail = false;
  const feed = { snapshot: async () => { if (fail) throw new Error("source down"); return last; }, last: () => last };
  const handler = liveHandler(async () => null, () => feed);
  try {
    const good = await call(handler);
    assert.equal(good.state.status, 200);
    fail = true;
    const stale = await call(handler, { "if-none-match": good.headers.etag });
    assert.equal(stale.state.status, 200);
    assert.equal(stale.headers.etag, undefined, "no validator on a fallback");
    assert.equal(stale.state.body.stale, true);
    const none = { snapshot: async () => { throw new Error("down"); }, last: () => null };
    const bad = await call(liveHandler(async () => null, () => none));
    assert.equal(bad.state.status, 502);
    assert.equal(bad.headers.etag, undefined);
  } finally {
    for (const [k, v] of [["DATA_WRAP_KEY", saved.w], ["WRAP_ROUTES", saved.y]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});
