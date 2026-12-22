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
  storeScorecard,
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

test("an archive fixture labelled Test finds its FC record in the store", () => {
  const store = {
    n: 1,
    teams: [{ n: "Alpha" }, { n: "Beta" }],
    index: { formats: ["T20", "ODI", "Test", "Hundred", "T10", "O60", "FC"] },
    teamName: (i) => (i === 0 ? "Alpha" : "Beta"),
    M: {
      id: ["m-fc"], d: ["2026-12-13"], f: [6], a: [0], b: [1], w: [0], r: [0],
      inn: [[[1, 142, 8, 120], [0, 143, 3, 108]]], bpo: [6],
    },
  };
  const fx = { a: "Alpha", b: "Beta", a_ix: 0, b_ix: 1, start: "2026-12-13T16:00Z", fmt: "Test" };
  assert.equal(matchIndexForFixture(store, fx), 0);
  assert.equal(archivedFinalFromStore(store, fx)?.summary, "Alpha won");
  assert.equal(matchIndexForFixture(store, { ...fx, fmt: "FC" }), 0, "the reverse label also works");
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

test("an adjacent-day tie is decided only by the fixture's unique source match_id", () => {
  const store = {
    n: 2, teams: [{ n: "Alpha" }, { n: "Beta" }], index: { formats: ["T20"] },
    M: { id: ["prov-8th-AAA", "prov-10th-BBB"], d: ["2026-12-15", "2026-12-17"], f: [0, 0], a: [0, 0], b: [1, 1],
      inn: [[[0, 150, 5, 120], [1, 151, 4, 118]], [[0, 160, 5, 120], [1, 161, 4, 116]]] },
  };
  const fx = { a: "Alpha", b: "Beta", a_ix: 0, b_ix: 1, start: "2026-12-16T23:00Z", fmt: "T20", match_id: "prov-10th-BBB" };
  assert.equal(matchIndexForFixture(store, fx), 1);
  assert.equal(matchIndexForFixture(store, { ...fx, match_id: "BBB" }), 1, "a short source key names the same match as the full id");
  assert.equal(matchIndexForFixture(store, { ...fx, match_id: "not-one-of-the-tied-ids" }), -1);
  assert.equal(matchIndexForFixture(store, { ...fx, match_id: "" }), -1);
});

test("an upcoming fixture never takes the previous day's meeting as its stored scorecard", () => {
  const store = {
    n: 1,
    teams: [{ n: "Alpha" }, { n: "Beta" }],
    index: { formats: ["T20", "ODI"] },
    teamName: (i) => (i === 0 ? "Alpha" : "Beta"),
    M: {
      id: ["1539525"],
      d: ["2026-12-21"],
      f: [1],
      a: [1],
      b: [0],
      w: [0],
      r: [0],
      inn: [[[1, 194, 9, 276], [0, 197, 3, 203]]],
      bpo: [6],
    },
  };
  const fx = { a: "Alpha", b: "Beta", a_ix: 0, b_ix: 1, start: "2026-12-22T22:00Z", fmt: "ODI", status: "Upcoming" };
  assert.equal(matchIndexForFixture(store, fx), -1);
  assert.equal(archivedFinalFromStore(store, fx), null);
  assert.equal(matchIndexForFixture(store, { ...fx, status: "Completed" }), 0);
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

// A finished match whose live card and schedule row are gone: totals from matches.json, players from the competition file.
function cardStore(ev) {
  return {
    n: 1,
    teams: [{ n: "Alpha" }, { n: "Beta" }],
    index: { formats: ["T20", "ODI", "Test", "Hundred", "T10", "O60", "FC"], kinds: ["", "bowled", "caught", "caught and bowled", "lbw", "stumped", "hit wicket", "run out", "retired out", "obstructing the field", "other", "retired hurt"] },
    P: { id: ["s1", "s2", "s3", "s4"], nm: ["A One", "A Two", "B One", "B Two"] },
    playerName(i) { return this.P.nm[i]; },
    eventFile: async (e) => (e === 3 ? ev : null),
    M: { id: ["m9"], d: ["2026-12-02"], f: [0], e: [3], a: [0], b: [1], w: [1], r: [0], bpo: [6],
      inn: [[[0, 131, 10, 118, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 7], [1, 164, 2, 100, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5]]] },
  };
}
const fx9 = { a: "Alpha", b: "Beta", a_ix: 0, b_ix: 1, start: "2026-12-02T08:00Z", fmt: "T20" };

test("storeScorecard fills the batting and bowling of an aged-off final", async () => {
  const ev = {
    // batting: p m i t q o r b f s k  (two Alpha batters in innings 1, one Beta batter in innings 2; a row of another match is ignored)
    bat: { p: [1, 0, 2, 0], m: [0, 0, 0, 5], i: [1, 1, 2, 1], t: [0, 0, 1, 0], q: [1, 1, 0, 1], o: [2, 1, 1, 1], r: [40, 60, 90, 1], b: [30, 45, 50, 1], f: [4, 6, 9, 0], s: [1, 2, 5, 0], k: [2, 0, 0, 1] },
    // bowling: Beta bowled innings 1, Alpha bowled innings 2
    bowl: { p: [3, 1], m: [0, 0], i: [1, 2], t: [1, 0], q: [0, 1], w: [3, 1], c: [22, 40], n: [24, 21] },
  };
  const store = cardStore(ev);
  const base = archivedFinalFromStore(store, fx9);
  const full = await storeScorecard(store, fx9, base);
  assert.equal(full.cardSource, "store");
  assert.equal(full.summary, base.summary);
  const [one, two] = full.card;
  assert.deepEqual(one.batters.map((b) => b.name), ["A One", "A Two"]); // batting order, not file order
  assert.equal(one.batters[0].dismissal, "not out");
  assert.equal(one.batters[1].dismissal, "caught");
  assert.equal(one.batters[1].out, true);
  assert.equal(one.batters[0].pid, "s1");
  assert.equal(one.batters[0].id, undefined);
  assert.deepEqual(one.bowlers.map((b) => [b.name, b.wickets, b.overs, b.conceded]), [["B Two", 3, 4, 22]]);
  assert.equal(one.extras.total, 7);
  assert.deepEqual(two.batters.map((b) => [b.name, b.runs]), [["B One", 90]]);
  assert.deepEqual(two.bowlers.map((b) => [b.name, b.overs]), [["A Two", 3.3]]);
});

test("storeScorecard places scraped rows by side and leaves unknown dismissals blank", async () => {
  const ev = {
    bat: { p: [0, 2], m: [0, 0], i: [0, 0], t: [0, 1], q: [1, 0], o: [0, 0], r: [12, 30], b: [10, 20], f: [1, 3], s: [0, 1], k: [-1, -1] },
    bowl: { p: [2], m: [0], i: [0], t: [1], q: [0], w: [2], c: [18], n: [24] },
  };
  const store = cardStore(ev);
  const full = await storeScorecard(store, fx9, archivedFinalFromStore(store, fx9));
  assert.equal(full.card[0].batters[0].name, "A One");
  assert.equal(full.card[0].batters[0].dismissal, undefined);
  assert.equal(full.card[1].batters[0].name, "B One");
  assert.equal(full.card[0].bowlers[0].name, "B One"); // Beta's bowler goes to Alpha's innings
});

test("storeScorecard is null without a competition file or rows", async () => {
  const store = cardStore(null);
  const base = archivedFinalFromStore(store, fx9);
  assert.equal(await storeScorecard(store, fx9, base), null);
  const empty = cardStore({ bat: { p: [], m: [] }, bowl: { p: [], m: [] } });
  assert.equal(await storeScorecard(empty, fx9, base), null);
  assert.equal(await storeScorecard(store, { ...fx9, start: "2026-06-01T08:00Z" }, base), null);
});
