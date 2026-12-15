import test from "node:test";
import assert from "node:assert/strict";
import { wicketsAtOver, chaseState, chaseTape, chaseWinProb, winProbSeries } from "../packages/engine/chase-state.js";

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
