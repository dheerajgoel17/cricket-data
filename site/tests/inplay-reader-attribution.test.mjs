import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { liveHandler } from "../api/live.js";
import { offersSnapshot, readerUa, snapshot } from "../api/inplay.js";
import { inplayOffers } from "@cricket/engine/inplay-lines.js";

const offer = { home: "West Indies", away: "Bangladesh", kickoff: "2026-11-05T03:00:00Z" };
const full = { home: offer.home, away: offer.away, kickoff: offer.kickoff, lines: [{ kind: "player_runs", player: "Kavem Hodge", line: 24.5 }] };

test("in-play source reads identify the caller and the compact summary falls back to the full row", async () => {
  const seen = [];
  let compact = true;
  const server = createServer((req, res) => {
    assert.equal(req.headers.apikey, "anon-key");
    const url = decodeURIComponent(req.url);
    const readsOffers = url === "/rest/v1/inplay_lines?select=as_of,offers:body->offers&id=eq.1";
    const readsFull = url === "/rest/v1/inplay_lines?select=as_of,body&id=eq.1";
    assert.ok(readsOffers || readsFull, req.url);
    seen.push([readsOffers ? "offers" : "full", req.headers["user-agent"]]);
    res.setHeader("content-type", "application/json");
    const as_of = new Date().toISOString();
    res.end(JSON.stringify(readsOffers
      ? [{ as_of, offers: compact ? [offer] : null }]
      : [{ as_of, body: { matches: [full] } }]));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const saved = { u: process.env.SUPABASE_URL, k: process.env.SUPABASE_ANON_KEY };
  try {
    process.env.SUPABASE_URL = `http://127.0.0.1:${server.address().port}`;
    process.env.SUPABASE_ANON_KEY = "anon-key";

    let options;
    liveHandler(async () => null, (opts) => { options = opts; return { snapshot: async () => ({}), last: () => null }; });
    assert.equal(readerUa("live-offers"), "cricket-props-hub-inplay/0.1 (server; live-offers)");
    assert.deepEqual((await options.loadInplay()).offers, [offer]);
    assert.deepEqual(seen, [["offers", "cricket-props-hub-inplay/0.1 (server; live-offers)"]]);

    compact = false; // the snapshot writer has not produced the new field yet
    const t = Date.now();
    assert.deepEqual((await offersSnapshot(t + 16_000)).offers, [offer]);
    assert.deepEqual(seen.slice(1), [
      ["offers", "cricket-props-hub-inplay/0.1 (server; live-offers)"],
      ["full", "cricket-props-hub-inplay/0.1 (server; live-fallback)"],
    ]);

    // an old full-format snapshot still works directly, and the helper is the old eligibility filter
    assert.deepEqual((await snapshot(t + 32_000, "inplay-full")).matches, [full]);
    assert.deepEqual(inplayOffers([full]), [offer]);
  } finally {
    server.close();
    for (const [k, v] of [["SUPABASE_URL", saved.u], ["SUPABASE_ANON_KEY", saved.k]]) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  }
});
