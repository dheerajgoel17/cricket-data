// The polled feeds must stay compressible: a wrapped body is random base64, so the edge could not shrink it (340 KB a poll for scores that gzip to 42 KB).
import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { unwrap } from "@cricket/engine/wrap.js";
import { wireFeed, wireSync } from "@cricket/engine/wrap-node.js";

const BODY = { asOf: "2026-12-13T10:00:00Z", matches: Array.from({ length: 400 }, (_, i) => ({ id: `m${i}`, status: "live", teams: [{ name: "Australia" }, { name: "New Zealand" }] })) };
const zipped = (doc) => gzipSync(JSON.stringify(doc)).length;

async function ask(handler) {
  let status, body;
  const res = { setHeader() {}, status(c) { status = c; return res; }, json(v) { body = v; return res; } };
  await handler({ method: "GET", headers: {}, query: {} }, res);
  return { status, body };
}

test("a feed goes out plain even with the wrap key set", () => {
  assert.deepEqual(wireFeed("live", BODY, { DATA_WRAP_KEY: "k3y" }), BODY);
  assert.ok(zipped(wireSync(BODY, "k3y")) > 4 * zipped(BODY), "the wrapped form is many times larger on the wire");
});

test("WRAP_ROUTES wraps the routes it names again, and only those", async () => {
  const env = { DATA_WRAP_KEY: "k3y", WRAP_ROUTES: "inplay" };
  assert.deepEqual(wireFeed("live", BODY, env), BODY);
  const wrapped = wireFeed("inplay", BODY, env);
  assert.equal(wrapped.v, 1);
  assert.deepEqual(await unwrap(wrapped, "k3y"), BODY, "clients read it as they always have");
  assert.equal(wireFeed("inplay", BODY, { WRAP_ROUTES: "live,inplay" }), BODY, "no key: nothing to wrap with");
});

test("/api/live and /api/inplay answer with plain JSON", async () => {
  process.env.DATA_WRAP_KEY = "k3y";
  delete process.env.WRAP_ROUTES;
  delete process.env.SUPABASE_URL;
  delete process.env.LIVE_SOURCE_BASE;
  const { default: inplay } = await import("../api/inplay.js");
  const { liveHandler } = await import("../api/live.js");
  for (const handler of [inplay, liveHandler(async () => null)]) {
    const { body } = await ask(handler);
    assert.ok(Array.isArray(body.matches) && body.ct === undefined);
  }
});
