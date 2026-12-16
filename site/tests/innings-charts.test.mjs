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
  matchIndexForFixture,
  archivedFinalFromStore,
} from "../packages/engine/innings-charts.js";
import { fixtureScoreMatch, teamScore } from "../packages/engine/live.js";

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

test("archivedFinalFromStore rebuilds team totals for an aged-off fixture", () => {
  const store = {
    n: 1,
    teams: [{ n: "Alpha" }, { n: "Beta" }],
    index: { formats: ["T20", "ODI", "Test", "Hundred", "T10", "O60", "FC"] },
    teamName: (i) => (i === 0 ? "Alpha" : "Beta"),
    M: {
      id: ["m1"],
      d: ["2026-12-10"],
      f: [0],
      a: [0],
      b: [1],
      w: [0],
      r: [0],
      inn: [[[1, 142, 8, 120], [0, 143, 3, 108]]],
      bpo: [6],
    },
  };
  const fx = { a: "Alpha", b: "Beta", a_ix: 0, b_ix: 1, start: "2026-12-10T16:00Z", fmt: "T20" };
  assert.equal(matchIndexForFixture(store, fx), 0);
  const card = archivedFinalFromStore(store, fx);
  assert.equal(card.archivedSummary, true);
  assert.equal(card.archiveSource, "store");
  assert.equal(card.summary, "Alpha won");
  assert.equal(teamScore(card, "Beta").display, "142/8");
  assert.equal(teamScore(card, "Alpha").display, "143/3");
  assert.equal(fixtureScoreMatch(null, card), card);
  assert.equal(archivedFinalFromStore(store, { ...fx, start: "2026-06-01T16:00Z" }), null);
});

test("archivedFinalFromStore keeps a washed-out single innings", () => {
  const store = {
    n: 1,
    teams: [{ n: "Alpha" }, { n: "Beta" }],
    index: { formats: ["T20", "ODI", "Test", "Hundred", "T10", "O60", "FC"] },
    M: {
      id: ["m2"],
      d: ["2026-12-13"],
      f: [0],
      a: [0],
      b: [1],
      w: [-1],
      r: [2],
      inn: [[[1, 32, 5, 31]]],
      bpo: [6],
    },
  };
  const card = archivedFinalFromStore(store, { a: "Alpha", b: "Beta", a_ix: 0, b_ix: 1, start: "2026-12-13T16:00Z", fmt: "T20" });
  assert.equal(card.summary, "No Result");
  assert.equal(card.teams.length, 1);
  assert.equal(card.teams[0].display, "32/5");
  assert.equal(card.card.length, 1);
});

test("archivedFinalFromStore refuses two same-day meetings of the same sides", () => {
  const store = {
    n: 2, teams: [{ n: "Alpha" }, { n: "Beta" }], index: { formats: ["T20"] },
    M: { id: ["m1", "m2"], d: ["2026-12-10", "2026-12-10"], f: [0, 0], a: [0, 0], b: [1, 1],
      inn: [[1, 2], [3, 4]] },
  };
  const fx = { a: "Alpha", b: "Beta", a_ix: 0, b_ix: 1, start: "2026-12-10T16:00Z", fmt: "T20" };
  assert.equal(matchIndexForFixture(store, fx), -1);
  assert.equal(archivedFinalFromStore(store, fx), null);
});

test("archivedFinalFromStore leaves a missing ball count blank and never says a nameless side won", () => {
  const store = {
    n: 1,
    teams: [{ n: "Alpha" }, { n: "Beta" }],
    index: { formats: ["T20"] },
    teamName: (i) => (i === 0 ? "Alpha" : i === 1 ? "Beta" : ""),
    M: {
      id: ["m3"],
      d: ["2026-12-15"],
      f: [0],
      a: [0],
      b: [1],
      w: [5],
      r: [0],
      inn: [[[0, 169, 6, null], [1, 150, 8, 120]]],
      bpo: [6],
    },
  };
  const fx = { a: "Alpha", b: "Beta", a_ix: 0, b_ix: 1, start: "2026-12-15T16:00Z", fmt: "T20" };
  const card = archivedFinalFromStore(store, fx);
  assert.equal(card.summary, "", "no team name for the winner index: no bare \"won\"");
  assert.equal(card.card[0].overs, null, "no ball count recorded: blank, not 0 ov");
  assert.equal(card.card[1].overs, 20, "120 balls at 6 an over is 20 overs");
});
