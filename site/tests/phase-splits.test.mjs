import test from "node:test";
import assert from "node:assert/strict";
import { Store } from "../packages/engine/store.js";
import {
  groundPhaseHeat, matchIndexForFixture, phaseFacedRuns, phaseRuns, phaseSplits, phaseWindows,
  phaseRanges, phaseRecordColumns, phaseRecordGrid, phaseRecordRows, playerPhaseRows, teamPhaseRows, venuePhaseAverages,
} from "../packages/engine/phase-splits.js";

test("T20 / ODI / Hundred windows match parse.py; Test and FC have none", () => {
  assert.deepEqual(phaseWindows("T20"), [[1, 6], [7, 15], [16, 20]]);
  assert.deepEqual(phaseWindows(0), [[1, 6], [7, 15], [16, 20]]);
  assert.deepEqual(phaseWindows("ODI"), [[1, 10], [11, 40], [41, 50]]);
  assert.deepEqual(phaseWindows("Hundred"), [[1, 5], [6, 15], [16, 20]]);
  assert.deepEqual(phaseWindows("T10"), [[1, 3], [4, 7], [8, 10]]);
  assert.deepEqual(phaseWindows("O60"), [[1, 12], [13, 48], [49, 60]]);
  assert.equal(phaseWindows("Test"), null);
  assert.equal(phaseWindows("FC"), null);
  assert.equal(phaseWindows(2), null);
});

test("phaseRuns from a cumulative tape: PP 36, middle 24 incomplete, death null (hand-computed)", () => {
  // 6 completed PP overs of 6 ones = 36; over 7 six fours = +24; innings ends. Tape is cumulative.
  const ov = [6, 12, 18, 24, 30, 36, 60];
  const windows = phaseWindows("T20");
  const r = phaseRuns(ov, windows);
  assert.deepEqual(r.map((p) => [p.key, p.runs, p.complete]), [
    ["pp", 36, true],
    ["middle", 24, false],
    ["death", null, false],
  ]);
});

test("a missing or empty tape is null, never zeros", () => {
  const w = phaseWindows("T20");
  assert.equal(phaseRuns(null, w), null);
  assert.equal(phaseRuns([], w), null);
  assert.equal(phaseRuns(["x"], w), null);
});

test("a full T20 tape splits PP / middle / death by over checkpoints", () => {
  // 20 completed overs: +2 per over → tape 2,4,...,40. PP overs 1–6 = 12; middle 7–15 = 18; death 16–20 = 10.
  const ov = Array.from({ length: 20 }, (_, i) => (i + 1) * 2);
  const r = phaseRuns(ov, phaseWindows("T20"));
  assert.deepEqual(r.map((p) => p.runs), [12, 18, 10]);
  assert.ok(r.every((p) => p.complete));
});

function tapeStore(rows) {
  const n = rows.length;
  const M = {
    id: rows.map((_, m) => `m${m}`),
    f: rows.map((r) => r.f ?? 0),
    d: rows.map((r) => r.d || "2024-01-10"),
    a: rows.map((r) => r.a ?? 0),
    b: rows.map((r) => r.b ?? 1),
    inn: rows.map((r) => r.inn),
    ov: rows.map((r) => r.ov),
  };
  return {
    n, M, teams: [{ n: "Alpha", g: 0 }, { n: "Beta", g: 0 }],
    teamName: (i) => ["Alpha", "Beta"][i] || "?",
    index: { formats: ["T20", "ODI", "Test", "Hundred", "T10", "O60", "FC"] },
  };
}

test("phaseSplits is null for Test; empty tape innings stay phases:null", () => {
  const t20 = tapeStore([{ inn: [[0, 60], [1, 50]], ov: [[6, 12, 18, 24, 30, 36, 60], []] }]);
  const split = phaseSplits(t20, 0);
  assert.equal(split.inns[0].phases[0].runs, 36);
  assert.equal(split.inns[1].phases, null);
  const testM = tapeStore([{ f: 2, inn: [[0, 400]], ov: [[10, 20]] }]);
  assert.equal(phaseSplits(testM, 0), null);
});

test("venue averages skip missing tapes and never invent zeros", () => {
  const store = tapeStore([
    { inn: [[0, 80], [1, 70]], ov: [Array.from({ length: 20 }, (_, i) => (i + 1) * 4), Array.from({ length: 20 }, (_, i) => (i + 1) * 3)] },
    { inn: [[0, 90], [1, 80]], ov: [null, []] },
  ]);
  const avg = venuePhaseAverages(store, [0, 1], "T20");
  // match 0 only: 1st inns +4/over → PP 24, middle 36, death 20; 2nd +3/over → 18, 27, 15
  assert.deepEqual(avg.rows[0].runs, [24, 36, 20]);
  assert.deepEqual(avg.rows[1].runs, [18, 27, 15]);
  assert.deepEqual(avg.rows[0].n, [1, 1, 1]);
});

test("groundPhaseHeat uses this-match innings then venue avgs; Test is omitted", () => {
  const ov1 = Array.from({ length: 20 }, (_, i) => (i + 1) * 4);
  const ov2 = Array.from({ length: 20 }, (_, i) => (i + 1) * 3);
  const store = tapeStore([{ d: "2024-01-10", inn: [[0, 80], [1, 60]], ov: [ov1, ov2] }]);
  const grid = groundPhaseHeat(store, [0], "T20", { a: "Alpha", b: "Beta", a_ix: 0, b_ix: 1, start: "2024-01-10T14:00:00Z", fmt: "T20" });
  assert.deepEqual(grid.cols, ["PP", "Middle", "Death"]);
  assert.equal(grid.rows[0].label, "Alpha");
  assert.deepEqual(grid.rows[0].values, [24, 36, 20]);
  assert.equal(grid.rows[1].label, "Beta");
  assert.deepEqual(grid.rows[2].label, "1st inns avg");
  assert.equal(groundPhaseHeat(store, [0], "Test"), null);
});

test("matchIndexForFixture matches sides, format and start day", () => {
  const store = tapeStore([{ d: "2024-01-10", a: 0, b: 1, f: 0, inn: [], ov: [] }]);
  assert.equal(matchIndexForFixture(store, { a: "Alpha", b: "Beta", a_ix: 0, b_ix: 1, start: "2024-01-10T18:00:00Z", fmt: "T20" }), 0);
  assert.equal(matchIndexForFixture(store, { a: "Alpha", b: "Beta", start: "2024-06-01T18:00:00Z", fmt: "T20" }), -1);
});

test("matchIndexForFixture leaves an upcoming fixture without a row, not the previous day's meeting", () => {
  const store = tapeStore([{ d: "2024-01-10", a: 0, b: 1, f: 0, inn: [], ov: [] }]);
  const fx = { a: "Alpha", b: "Beta", a_ix: 0, b_ix: 1, start: "2024-01-11T18:00:00Z", fmt: "T20", status: "Upcoming" };
  assert.equal(matchIndexForFixture(store, fx), -1);
  assert.equal(matchIndexForFixture(store, { ...fx, status: "Completed" }), 0);
});

test("0 balls in a phase is no sample, not a duck", () => {
  const ph = { r: [12, 0, 6], b: [8, 0, 4], f: [2, 0, 0], s: [0, 0, 1] };
  assert.equal(phaseFacedRuns(ph, 0), 12);
  assert.equal(phaseFacedRuns(ph, 1), null);
  assert.equal(phaseFacedRuns(ph, 2), 6);
  assert.equal(phaseFacedRuns(null, 0), null);
});

test("playerPhaseRows keeps last N with ph; teamPhaseRows sums faced phases only", () => {
  const bat = [
    { fmt: 0, opp: 1, date: "2024-01-01", ph: { r: [10, 20, 5], b: [8, 12, 4] } },
    { fmt: 1, opp: 1, date: "2024-01-02", ph: { r: [40, 10, 0], b: [30, 8, 0] } },
    { fmt: 0, opp: 1, date: "2024-01-03", ph: { r: [0, 15, 0], b: [0, 10, 0] } },
  ];
  const rows = playerPhaseRows(bat, { fmt: "T20", lastN: 8, teamName: () => "Beta" });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].label, "Beta · 01-01");
  assert.deepEqual(rows[0].runs, [10, 20, 5]);
  assert.deepEqual(rows[1].runs, [null, 15, null]);
  const team = teamPhaseRows([{ name: "A", p: 0, bat }], { fmt: "T20" });
  assert.deepEqual(team[0].runs, [10, 35, 5]);
});

test("playerRows joins ph companion columns onto the batting innings", async () => {
  const shard = {
    bat: { p: [0], m: [0], i: [1], t: [0], q: [1], o: [1], r: [60], b: [42], f: [6], s: [0], k: [0], tb: [0], mt: [0] },
    ph: {
      p: [0], m: [0], i: [1],
      r0: [36], b0: [36], f0: [0], s0: [0],
      r1: [24], b1: [6], f1: [6], s1: [0],
      r2: [0], b2: [0], f2: [0], s2: [0],
    },
  };
  const M = { d: ["2024-01-10"], f: [0], g: [0], i: [1], e: [0], v: [0], a: [0], b: [1], pv: [0], q: [1], inn: [[[0]]], h: [-1], fi: [0] };
  const index = { players: { id: ["00"], nm: ["A"] }, teams: [{ n: "Alpha", g: 0 }, { n: "Beta", g: 0 }], venues: ["G"], events: [], hosts: [], nshard: 1 };
  const store = new Store({}, index, M, async () => shard);
  store.n = 1;
  const { bat } = await store.playerRows(0);
  assert.deepEqual(bat[0].ph, { r: [36, 24, 0], b: [36, 6, 0], f: [0, 6, 0], s: [0, 0, 0] });
});

// columns of a p/NN-phs.json file: player 3, format 0; a batting and a bowling side, and another player who must not leak in
const PHS = { p: [3, 3, 3, 4], f: [0, 0, 0, 0], s: [0, 0, 1, 0], k: [2, 0, 0, 0], n: [4, 9, 2, 1], b: [3, 60, 24, 6], r: [6, 90, 31, 6], d: [1, 20, 10, 2], x4: [1, 10, 3, 0], x6: [0, 3, 1, 1], w: [0, 4, 2, 0] };

test("phaseRecordRows: one side of one player in phase order, with strike rate for batting and economy for bowling", () => {
  const bat = phaseRecordRows(PHS, 3, 0, 0);
  assert.deepEqual(bat.map((r) => r.label), ["PP", "Death"]);
  assert.deepEqual(bat[0], { phase: 0, label: "PP", innings: 9, balls: 60, runs: 90, outs: 4, sr: 150, econ: null, average: 22.5, dot: 0.3333, boundary: 0.2167, low: false });
  assert.deepEqual([bat[1].average, bat[1].low], [null, true]); // never out there; 3 balls is under the minimum
  const bowl = phaseRecordRows(PHS, 3, 0, 1);
  assert.deepEqual([bowl.length, bowl[0].econ, bowl[0].sr, bowl[0].average], [1, 7.75, null, 15.5]); // 31 off 24 balls = 7.75 an over
  assert.deepEqual(phaseRecordRows(null, 3, 0, 0), []);
});

test("phaseRanges names the overs of each phase; the Hundred counts balls; a Test has none", () => {
  assert.equal(phaseRanges("T20"), "PP overs 1-6, middle 7-15, death 16-20");
  assert.equal(phaseRanges("Hundred"), "PP balls 1-25, middle 26-75, death 76-100");
  assert.equal(phaseRanges("Test"), "");
});

test("phaseRecordGrid: a column per phase, a dash for a phase not played and for rates under the minimum", () => {
  assert.deepEqual(phaseRecordColumns(0), ["Batting", "PP", "Middle", "Death"]);
  assert.deepEqual(phaseRecordColumns(1)[0], "Bowling");
  assert.deepEqual(phaseRecordGrid(phaseRecordRows(PHS, 3, 0, 0), 0), [
    ["Innings", "9", "-", "4"], ["Balls", "60", "-", "3"], ["Runs", "90", "-", "6"], ["Outs", "4", "-", "0"],
    ["Strike rate", "150", "-", "-"], ["Average", "22.5", "-", "-"], ["Dot balls", "33%", "-", "-"], ["4s and 6s", "22%", "-", "-"],
  ]);
  const bowling = phaseRecordGrid(phaseRecordRows(PHS, 3, 0, 1), 1);
  assert.deepEqual([bowling[3], bowling[4]], [["Wickets", "2", "-", "-"], ["Economy", "7.75", "-", "-"]]);
});
