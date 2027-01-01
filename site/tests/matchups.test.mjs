import test from "node:test";
import assert from "node:assert/strict";
import {
  BATTER_MATCHUPS, BOWLER_MATCHUPS, MIN_SAMPLE, batterMatchupRows, bowlerHandRows,
  ballCoverage, splitCoverage, headToHeadRows, matchupBoundaryCi, matchupCell, matchupHeatValue,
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

test("average is runs per dismissal, not runs per ball, and is empty while never out", () => {
  const rows = batterMatchupRows([{ fmt: 0, mw: { pace: [18, 9, 0, 0, 0, 0], spin: [30, 20, 2, 0, 0, 0] } }], { fmt: 0 });
  assert.equal(matchupHeatValue(rows[0], "avg"), null);
  assert.equal(matchupHeatValue(rows[1], "avg"), 15);
});

// columns of a p/NN-vs.json file: player 7 v bowlers 3 and 4 in format 0, and 3 again in format 1; player 8 must not leak in
const VS = { p: [7, 7, 7, 8], f: [0, 0, 1, 0], o: [4, 3, 3, 3], n: [1, 2, 1, 1], b: [4, 12, 30, 6], r: [1, 20, 45, 6], w: [0, 1, 0, 1], d: [3, 6, 9, 2], x4: [0, 2, 5, 0], x6: [0, 1, 0, 1] };

test("headToHeadRows: one player, one format, most balls first, rates from the counts", () => {
  const rows = headToHeadRows(VS, 7, 0);
  assert.deepEqual(rows.map((x) => x.opp), [3, 4]);
  assert.deepEqual(rows[0], { opp: 3, innings: 2, balls: 12, runs: 20, outs: 1, sr: 166.7, average: 20, dot: 0.5, boundary: 0.25, low: false });
  assert.deepEqual([rows[1].average, rows[1].low], [null, true]); // never out; 4 balls is under MIN_SAMPLE
  assert.equal(headToHeadRows(VS, 7, 1)[0].balls, 30); // formats stay apart
  assert.deepEqual(headToHeadRows(null, 7, 0), []);
});

test("headToHeadRows: out without a ball faced (stumped off a wide) has no rates, not zeros", () => {
  const [row] = headToHeadRows({ p: [1], f: [0], o: [2], n: [1], b: [0], r: [0], w: [1], d: [0], x4: [0], x6: [0] }, 1, 0);
  assert.deepEqual([row.outs, row.sr, row.dot, row.boundary, row.average], [1, null, null, null, 0]);
});

test("ballCoverage counts the innings with deliveries: scraped ones (pv) have none", () => {
  const rows = [{ fmt: 0, pv: 0 }, { fmt: 0, pv: 1 }, { fmt: 0, pv: 0 }, { fmt: 1, pv: 0 }];
  assert.deepEqual(ballCoverage(rows, 0), { covered: 2, total: 3 });
  assert.deepEqual(ballCoverage([], 0), { covered: 0, total: 0 });
});

test("splitCoverage also counts a scraped innings whose ball-by-ball passed the scorecard check; the named records do not", () => {
  const rows = [{ fmt: 0, pv: 0 }, { fmt: 0, pv: 1, bb: true }, { fmt: 0, pv: 1, bb: false }, { fmt: 1, pv: 0 }];
  assert.deepEqual(splitCoverage(rows, 0), { covered: 2, total: 3 });
  assert.deepEqual(ballCoverage(rows, 0), { covered: 1, total: 3 });
  assert.deepEqual(splitCoverage(null, 0), { covered: 0, total: 0 });
});
