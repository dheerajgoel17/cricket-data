import test from "node:test";
import assert from "node:assert/strict";
import { etagMatches, liveEtag } from "@cricket/engine/live-etag.js";

const snapshot = (asOf = "2026-12-17T10:00:00Z", score = "151/4") => ({
  asOf, source: "live", delaySec: 3, linked: 2, reads: { live: 1 }, matches: [{ id: "m1", status: "live", score }],
});

test("the live ETag ignores only the clock and changes with the snapshot content", async () => {
  const a = await liveEtag(snapshot());
  const b = await liveEtag(snapshot("2026-12-17T10:00:03Z"));
  const changed = await liveEtag(snapshot("2026-12-17T10:00:03Z", "155/4"));
  assert.match(a, /^"live-[0-9a-f]{64}"$/);
  assert.equal(a, b);
  assert.notEqual(a, changed);
});

test("a stale fallback has no validator; a read warning is hashed as content", async () => {
  assert.equal(await liveEtag({ ...snapshot(), stale: true }), null);
  assert.match(await liveEtag({ ...snapshot(), unread: ["home"] }), /^"live-[0-9a-f]{64}"$/);
  assert.notEqual(await liveEtag({ ...snapshot(), unread: ["home"] }), await liveEtag(snapshot()));
  assert.equal(await liveEtag(null), null);
});

test("If-None-Match accepts an exact tag, a weak tag, a list and *", () => {
  const tag = '"live-abc"';
  assert.equal(etagMatches(tag, tag), true);
  assert.equal(etagMatches(`W/${tag}`, tag), true);
  assert.equal(etagMatches(`"other", ${tag}`, tag), true);
  assert.equal(etagMatches("*", tag), true);
  assert.equal(etagMatches('"other"', tag), false);
  assert.equal(etagMatches("", tag), false);
});
