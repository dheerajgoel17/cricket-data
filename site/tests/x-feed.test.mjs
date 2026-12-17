import assert from "node:assert/strict";
import test from "node:test";
import handler from "../api/x-feed.js";

function call(req) {
  const out = { headers: {} };
  const res = { setHeader(k, v) { out.headers[k] = v; }, status(code) { out.status = code; return res; }, json(v) { out.body = v; return res; } };
  return handler({ method: "GET", headers: {}, query: {}, ...req }, res).then(() => out);
}

test("x-feed is off until the token and the feed base are set, and wants the token", async () => {
  delete process.env.TIPS_INGEST_TOKEN; delete process.env.X_FEED_BASE;
  assert.equal((await call({})).status, 503);
  process.env.TIPS_INGEST_TOKEN = "tok"; process.env.X_FEED_BASE = "https://mirror.invalid";
  assert.equal((await call({ query: { h: "abc" } })).status, 401);
  assert.equal((await call({ query: { h: "abc" }, headers: { authorization: "Bearer nope" } })).status, 401);
  assert.equal((await call({ method: "POST" })).status, 405);
});

test("x-feed only fetches a real X handle and returns the feed text", async () => {
  process.env.TIPS_INGEST_TOKEN = "tok"; process.env.X_FEED_BASE = "https://mirror.invalid/";
  const headers = { authorization: "Bearer tok" };
  const original = global.fetch;
  const seen = [];
  global.fetch = async (url) => { seen.push(String(url)); return { ok: true, text: async () => "<rss>ok</rss>" }; };
  try {
    for (const bad of ["", "a/b", "../x", "way_too_long_handle_name", "a b"]) assert.equal((await call({ query: { h: bad }, headers })).status, 400, bad);
    const ok = await call({ query: { h: "@CricketRahul7" }, headers });
    assert.deepEqual([ok.status, ok.body], [200, { handle: "CricketRahul7", xml: "<rss>ok</rss>" }]);
    assert.deepEqual(seen, ["https://mirror.invalid/CricketRahul7/feed.xml?with_replies=1"]);
    global.fetch = async () => ({ ok: false, status: 404 });
    assert.equal((await call({ query: { h: "abc" }, headers })).status, 502);
    global.fetch = async () => { throw new Error("down"); };
    assert.equal((await call({ query: { h: "abc" }, headers })).status, 502);
  } finally {
    global.fetch = original;
  }
});
