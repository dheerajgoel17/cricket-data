import assert from "node:assert/strict";
import test from "node:test";
import { filterLiveForTables, heldState, liveMarketDone, splitPaused } from "../packages/engine/inplay-lines.js";
import { rereadExtra, roundsFor } from "../scripts/inplay-snapshot.mjs";

const sides = ["Thailand", "Uzbekistan"];
const at = (overs, extra = {}) => ({ innings: [{ n: 1, team: "Uzbekistan", runs: 90, wkts: 4, overs, ...extra }] });

test("an over is done only once the scoreboard has passed it", () => {
  assert.equal(liveMarketDone(at(15.3), "Uzbekistan Runs in Over 16", sides), false);
  assert.equal(liveMarketDone(at(16), "Uzbekistan Runs in Over 16", sides), true);
  assert.equal(liveMarketDone(at(15), "15th Over, Uzbekistan - Total Runs Odd/Even", sides), true);
  assert.equal(liveMarketDone(at(5.5), "Uzbekistan 6 Over Runs", sides), false);
  assert.equal(liveMarketDone(at(6), "Uzbekistan 6 Over Runs", sides), true);
});

test("an innings that is over ends its markets; an unknown side or innings never does", () => {
  assert.equal(liveMarketDone(at(12, { wkts: 10 }), "Uzbekistan Runs in Over 16", sides), true);
  assert.equal(liveMarketDone(at(16), "Thailand Runs in Over 3", sides), false);
  assert.equal(liveMarketDone(at(16), "Runs in Over 3", sides), false);
  assert.equal(liveMarketDone(null, "Uzbekistan Runs in Over 16", sides), false);
  assert.equal(liveMarketDone(at(16), "Uzbekistan Top Runscorer", sides), false);
});

test("tables drop unoffered markets that are done or aged, and keep the rest", () => {
  const now = Date.parse("2026-12-25T06:00:00Z");
  const m = (market, extra = {}) => ({ kind: "ou", market, ...extra });
  const held = (market, mins) => m(market, { held: true, heldAt: new Date(now - mins * 60e3).toISOString() });
  const doc = { lines: [], fancy: [], live: [{ home: "Thailand", away: "Uzbekistan", markets: [
    m("Uzbekistan Runs in Over 17"), held("Uzbekistan Runs in Over 15", 1), held("Uzbekistan Runs in Over 18", 1), held("Uzbekistan 20 Over Runs", 11),
  ] }] };
  const out = filterLiveForTables(doc, null, null, now, (e, x) => liveMarketDone(at(16.2), x.market, sides));
  assert.deepEqual(out.live[0].markets.map((x) => x.market), ["Uzbekistan Runs in Over 17", "Uzbekistan Runs in Over 18"]);
});

test("a missed line keeps its price and age for two minutes, then is paused", () => {
  const now = Date.parse("2026-12-25T06:00:00Z"), at = (secs) => new Date(now - secs * 1000).toISOString();
  assert.equal(heldState(null, now), null);
  assert.deepEqual(heldState(at(40), now), { paused: false, age: "40s" });
  assert.deepEqual(heldState(at(90), now), { paused: false, age: "1m" });
  assert.equal(heldState(at(120), now).paused, true);
  assert.equal(heldState("", now).paused, true);
});

test("paused is unoffered past the grace time with no result yet", () => {
  const now = Date.parse("2026-12-25T06:00:00Z"), old = new Date(now - 5 * 60e3).toISOString(), recent = new Date(now - 30e3).toISOString();
  const rows = [{ id: "a", held: false }, { id: "b", held: true, heldAt: old }, { id: "c", quotes: [{ live: true, held: true, heldAt: old }] },
    { id: "d", held: true, heldAt: old, s: "final" }, { id: "e", quotes: [{ live: true }] }, { id: "f", held: true, heldAt: recent }];
  const { open, paused } = splitPaused(rows, (r) => r.s, now);
  assert.deepEqual(open.map((r) => r.id), ["a", "d", "e", "f"]);
  assert.deepEqual(paused.map((r) => r.id), ["b", "c"]);
});

test("a watched run rounds every 15 s and refuses a file its reader stopped writing", () => {
  assert.equal(roundsFor(""), 1);
  assert.equal(roundsFor("180"), 13);
  const load = () => [{ home: "A" }], stat = () => ({ mtimeMs: 1_000_000 });
  assert.deepEqual(rereadExtra("x", 1_000_000 + 10_000, stat, load), [{ home: "A" }]);
  assert.equal(rereadExtra("x", 1_000_000 + 61_000, stat, load), null);
});
