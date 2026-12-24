import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { liveHandler } from "../api/live.js";
import { readerUa, snapshot } from "../api/inplay.js";

test("in-play source reads identify the caller in the existing gateway User-Agent field", async () => {
  const seen = [];
  const server = createServer((req, res) => {
    assert.equal(req.headers.apikey, "anon-key");
    assert.match(req.url, /^\/rest\/v1\/inplay_lines\?select=as_of,body&id=eq\.1$/);
    seen.push(req.headers["user-agent"]);
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify([{ as_of: new Date().toISOString(), body: { matches: [] } }]));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const saved = { u: process.env.SUPABASE_URL, k: process.env.SUPABASE_ANON_KEY };
  try {
    process.env.SUPABASE_URL = `http://127.0.0.1:${server.address().port}`;
    process.env.SUPABASE_ANON_KEY = "anon-key";

    let options;
    liveHandler(async () => null, (opts) => { options = opts; return { snapshot: async () => ({}), last: () => null }; });
    assert.equal(readerUa("live"), "cricket-props-hub-inplay/0.1 (server; live)");
    await options.loadInplay();
    const t = Date.now();
    await snapshot(t + 16_000, "inplay-full");
    await snapshot(t + 32_000, "inplay-short");
    assert.deepEqual(seen, [
      "cricket-props-hub-inplay/0.1 (server; live)",
      "cricket-props-hub-inplay/0.1 (server; inplay-full)",
      "cricket-props-hub-inplay/0.1 (server; inplay-short)",
    ]);
  } finally {
    server.close();
    for (const [k, v] of [["SUPABASE_URL", saved.u], ["SUPABASE_ANON_KEY", saved.k]]) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  }
});
