import test from "node:test";
import assert from "node:assert/strict";
import {
  manhattanBars,
  wormSeries,
  overFromBalls,
  approxOverFromTape,
  wicketMarks,
  inningsChart,
  matchInningsCharts,
} from "../packages/engine/innings-charts.js";

test("manhattanBars diffs a cumulative tape", () => {
  assert.deepEqual(
    manhattanBars([9, 21, 27, 30]).map((b) => b.runs),
    [9, 12, 6, 3],
  );
  assert.equal(manhattanBars([]), null);
  assert.equal(manhattanBars(null), null);
});

test("wormSeries keeps cumulative points", () => {
  assert.deepEqual(wormSeries([6, 30]), [
    { over: 1, runs: 6 },
    { over: 2, runs: 30 },
  ]);
});

test("overFromBalls uses cricket over.ball notation", () => {
  assert.equal(overFromBalls(1, 6), 0.1);
  assert.equal(overFromBalls(6, 6), 0.6);
  assert.equal(overFromBalls(7, 6), 1.1);
  assert.equal(overFromBalls(12, 6), 1.6);
});

test("approxOverFromTape snaps to first completed over at or past the fall", () => {
  assert.equal(approxOverFromTape([9, 21, 27, 30], 10), 2);
  assert.equal(approxOverFromTape([9, 21, 27, 30], 30), 4);
});

test("wicketMarks prefer fowb for exact placement", () => {
  const exact = wicketMarks([10, 30], [7, 24], [9, 21, 27, 30], 6);
  assert.equal(exact.length, 2);
  assert.equal(exact[0].exact, true);
  assert.equal(exact[0].over, 1.1);
  const approx = wicketMarks([10, 30], [], [9, 21, 27, 30], 6);
  assert.equal(approx[0].exact, false);
  assert.equal(approx[0].over, 2);
});

test("inningsChart is null without a tape", () => {
  assert.equal(inningsChart([]), null);
  const c = inningsChart([9, 21], [10], [7], 6);
  assert.equal(c.bars.length, 2);
  assert.equal(c.exactMarks, true);
});

test("matchInningsCharts skips empty tapes", () => {
  const store = {
    n: 1,
    teamName: (i) => (i === 0 ? "Alpha" : "Beta"),
    M: {
      ov: [[[9, 21], []]],
      fow: [[[10], []]],
      fowb: [[[7], []]],
      inn: [[[0, 21, 1, 12], [1, 0, 0, 0]]],
      bpo: [6],
    },
  };
  const charts = matchInningsCharts(store, 0);
  assert.equal(charts.length, 1);
  assert.equal(charts[0].team, "Alpha");
});
