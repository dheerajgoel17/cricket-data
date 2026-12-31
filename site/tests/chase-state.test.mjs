import test from "node:test";
import assert from "node:assert/strict";
import { wicketsAtOver, chaseState, chaseTape, chaseWinProb, winProbSeries, matchIndexForFixture, chaseInputs, roughPct } from "../packages/engine/chase-state.js";

test("matchIndexForFixture does not hand an upcoming fixture the previous day's meeting", () => {
  const store = {
    n: 1, teams: [{ n: "Alpha" }, { n: "Beta" }], index: { formats: ["T20"] },
    M: { id: ["old"], d: ["2026-12-21"], f: [0], a: [0], b: [1], inn: [[[0, 150, 5, 120]]] },
  };
  const fx = { a: "Alpha", b: "Beta", a_ix: 0, b_ix: 1, start: "2026-12-22T22:00Z", fmt: "T20", status: "Upcoming" };
  assert.equal(matchIndexForFixture(store, fx), -1);
  assert.equal(matchIndexForFixture(store, { ...fx, status: "Completed" }), 0);
});

test("wicketsAtOver counts FOW at or below the over total", () => {
  const ov = [8, 15, 22, 30];
  const fow = [10, 22, 40];
  assert.equal(wicketsAtOver(ov, fow, 1), 0);
  assert.equal(wicketsAtOver(ov, fow, 2), 1);
  assert.equal(wicketsAtOver(ov, fow, 3), 2);
  assert.equal(wicketsAtOver(ov, fow, 5), null);
  assert.equal(wicketsAtOver([], fow, 1), null);
});

test("chaseState needs a positive target and completed over", () => {
  const ov = [40, 80, 120];
  const fow = [55];
  assert.equal(chaseState({ ov, fow, tg: null, over: 2, fmt: "T20" }), null);
  const s = chaseState({ ov, fow, tg: 161, over: 2, fmt: "T20" });
  assert.deepEqual(
    { over: s.over, runs: s.runs, wkts: s.wkts, target: s.target, need: s.need, ballsLeft: s.ballsLeft },
    { over: 2, runs: 80, wkts: 1, target: 161, need: 81, ballsLeft: 108 },
  );
  assert.ok(s.rrr > 4 && s.rrr < 5);
});

test("chaseTape skips Test/FC and empty targets", () => {
  assert.deepEqual(chaseTape({ ov: [10, 20], fow: [], tg: 100, fmt: "Test" }), []);
  assert.deepEqual(chaseTape({ ov: [10, 20], fow: [], tg: null, fmt: "T20" }), []);
  assert.equal(chaseTape({ ov: [10, 20, 30], fow: [12], tg: 90, fmt: 0 }).length, 3);
});

test("chaseWinProb rises when the chase is ahead of a typical rate", () => {
  const easy = chaseWinProb({ need: 20, ballsLeft: 60, target: 160, rrr: 2 }, "T20");
  const hard = chaseWinProb({ need: 80, ballsLeft: 24, target: 160, rrr: 20 }, "T20");
  assert.ok(easy > 0.7);
  assert.ok(hard < 0.3);
  assert.equal(chaseWinProb({ need: 0, ballsLeft: 12, target: 100, rrr: 0 }, "T20"), 0.95);
  assert.equal(winProbSeries({ ov: [40, 80, 120], fow: [], tg: 161, fmt: "T20" }).length, 3);
});

test("The Hundred counts five balls to a set and rates the chase per six balls", () => {
  const ov = [8, 16, 24, 32, 40, 48, 56, 64, 72, 80]; // after ten sets: 50 balls bowled, 50 left
  const s = chaseState({ ov, fow: [], tg: 141, over: 10, fmt: "Hundred" });
  assert.deepEqual({ need: s.need, ballsLeft: s.ballsLeft }, { need: 61, ballsLeft: 50 });
  assert.equal(Number(s.rrr.toFixed(2)), 7.32);
  // even money at 8.8 per six balls in The Hundred, 7.5 in a T20
  assert.equal(chaseWinProb({ ...s, rrr: 8.8 }, "Hundred"), 0.5);
  assert.equal(chaseWinProb({ ...s, rrr: 7.5 }, "T20"), 0.5);
  assert.equal(chaseState({ ov, fow: [], tg: 141, over: 10, fmt: "T20" }).ballsLeft, 60); // other formats are unchanged
});

test("a rain-cut chase is rated against the overs it was given, part overs included", () => {
  const ov = [10, 20, 30, 40, 50, 60];
  const cut = chaseState({ ov, fow: [], tg: 120, over: 6, fmt: "T20", overs: 12 });
  assert.deepEqual({ need: cut.need, ballsLeft: cut.ballsLeft, rrr: cut.rrr }, { need: 60, ballsLeft: 36, rrr: 10 });
  assert.equal(chaseState({ ov, fow: [], tg: 120, over: 6, fmt: "T20", overs: 16.3 }).ballsLeft, 63); // 99 balls, 36 bowled
  assert.equal(chaseState({ ov, fow: [], tg: 120, over: 6, fmt: "T20" }).ballsLeft, 84);
  const series = (overs) => winProbSeries({ ov, fow: [], tg: 120, fmt: "T20", overs }).at(-1).p;
  assert.ok(series(12) < series(null), "the same score is a harder chase with fewer overs");
});

test("chaseInputs uses the stated target and never guesses one in a weather-decided match", () => {
  const store = {
    index: { formats: ["T20"] },
    M: {
      f: [0, 0, 0], dls: [0, 1, 1], tg: [[null, null], [null, null], [null, 90]], tgo: { 2: 12 },
      inn: [[[0, 150], [1, 140]], [[0, 150], [1, 80]], [[0, 150], [1, 80]]],
      ov: [[[], [7]], [[], [7]], [[], [7]]], fow: [[[], []], [[], []], [[], []]],
    },
  };
  assert.deepEqual(chaseInputs(store, 0), { ov: [7], fow: [], tg: 151, fmt: "T20", overs: null });
  assert.equal(chaseInputs(store, 1), null);
  assert.deepEqual(chaseInputs(store, 2), { ov: [7], fow: [], tg: 90, fmt: "T20", overs: 12 });
  assert.equal(chaseInputs(store, -1), null);
  store.M.tgo = { 2: 0 }; // cut after the chase began: no one target held, so nothing is drawn
  assert.equal(chaseInputs(store, 2), null);
});

test("a shorter chase is even money at a higher rate, a full one is unchanged", () => {
  const full = chaseState({ ov: [7], fow: [], tg: 150, over: 1, fmt: "T20" });
  assert.equal("stretch" in full, false);
  const half = chaseState({ ov: [7], fow: [], tg: 100, over: 1, fmt: "T20", overs: 10 });
  assert.equal(half.stretch, 2);
  const even = 7.5 * 2 ** 0.4; // 9.90 a six-ball over for a 10-over chase
  assert.equal(chaseWinProb({ ...half, rrr: even }, "T20"), 0.5);
  assert.ok(chaseWinProb({ ...half, rrr: 7.5 }, "T20") > 0.75);
  const odi = chaseState({ ov: [7], fow: [], tg: 120, over: 1, fmt: "ODI", overs: 25 });
  assert.equal(chaseWinProb({ ...odi, rrr: 5.5 * 2 ** 0.6 }, "ODI"), 0.5);
});

test("the chance shown is to the nearest 5 and never certain", () => {
  assert.deepEqual([0.01, 0.337, 0.5, 0.62, 0.63, 0.99].map(roughPct), [5, 35, 50, 60, 65, 95]);
});
