import test from "node:test";
import assert from "node:assert/strict";
import {
  BATTER_MATCHUPS, BOWLER_MATCHUPS, MIN_SAMPLE, batterMatchupRows, bowlerHandRows,
  matchupBoundaryCi, matchupCell, matchupHeatValue,
} from "../packages/engine/matchups.js";

test("MIN_SAMPLE is small enough for thin matchup samples", () => {
  assert.equal(MIN_SAMPLE, 6);
});

test("matchupCell ignores empty / zero-ball buckets (never fake zeros)", () => {
  assert.equal(matchupCell(null), null);
  assert.equal(matchupCell([0, 0, 0, 0, 0, 0]), null);
  assert.deepEqual(matchupCell([12, 8, 1, 1, 0, 3]), { r: 12, b: 8, out: 1, f: 1, s: 0, d: 3 });
});

test("batterMatchupRows aggregates pace/spin and marks thin samples", () => {
  const bat = [
    { fmt: 0, mw: { pace: [10, 5, 0, 1, 0, 2], spin: [0, 0, 0, 0, 0, 0] } },
    { fmt: 0, mw: { pace: [8, 4, 1, 0, 1, 1], spin: [6, 6, 0, 0, 0, 3] } },
    { fmt: 1, mw: { pace: [100, 50, 0, 0, 0, 0], spin: [100, 50, 0, 0, 0, 0] } }, // other format
  ];
  const rows = batterMatchupRows(bat, { fmt: "T20" });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].key, "pace");
  assert.equal(rows[0].n, 9);
  assert.equal(rows[0].r, 18);
  assert.equal(rows[0].low, false); // 9 >= 6
  assert.equal(rows[1].key, "spin");
  assert.equal(rows[1].n, 6);
  assert.equal(rows[1].sr, 100);
});

test("batterMatchupRows skips unknown-style innings with no mw", () => {
  assert.deepEqual(batterMatchupRows([{ fmt: 0, r: 20, b: 10 }], { fmt: 0 }), []);
});

test("bowlerHandRows aggregates LHB/RHB", () => {
  const bowl = [
    { fmt: 0, bw: { lhb: [4, 8, 1, 0, 0, 4], rhb: [12, 12, 0, 2, 0, 3] } },
  ];
  const rows = bowlerHandRows(bowl, { fmt: 0 });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].key, "lhb");
  assert.equal(rows[0].n, 8);
  assert.equal(rows[0].out, 1);
  assert.equal(rows[1].key, "rhb");
  assert.equal(rows[1].boundary, 0.1667); // round(2/12, 4)
});

test("labels are fixed vocabulary", () => {
  assert.deepEqual(BATTER_MATCHUPS.map((x) => x.key), ["pace", "spin"]);
  assert.deepEqual(BOWLER_MATCHUPS.map((x) => x.key), ["lhb", "rhb"]);
});

test("matchupHeatValue and Wilson boundary CI", () => {
  const row = { n: 20, sr: 130, avg: 1.3, boundary: 0.25, f: 4, s: 1, b: 20, low: false };
  assert.equal(matchupHeatValue(row, "sr"), 130);
  assert.equal(matchupHeatValue(row, "boundary"), 25);
  const ci = matchupBoundaryCi(row);
  assert.ok(ci.lo != null && ci.hi != null && ci.lo <= 0.25 && ci.hi >= 0.25);
});
