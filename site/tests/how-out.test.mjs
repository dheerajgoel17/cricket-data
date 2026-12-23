import test from "node:test";
import assert from "node:assert/strict";
import { bowlKindProfile, howOutProfile, howOutSlices, kindLabel, UNKNOWN_KIND } from "@cricket/engine/how-out.js";

test("k=-1 is not recorded; k=0 is not out; kinds keep their labels", () => {
  assert.equal(kindLabel(-1), UNKNOWN_KIND);
  assert.equal(kindLabel(0), "not out");
  assert.equal(kindLabel(2), "caught");
  assert.equal(kindLabel(4), "lbw");
  const p = howOutProfile([{ k: 2 }, { k: 2 }, { k: 1 }, { k: 0 }, { k: -1 }]);
  assert.equal(p.n, 5);
  assert.equal(p.recorded, 3);
  assert.equal(p.notOut, 1);
  assert.equal(p.unknown, 1);
  assert.deepEqual(p.buckets.map((b) => [b.key, b.n]), [["caught", 2], ["bowled", 1], ["not out", 1], [UNKNOWN_KIND, 1]]);
});

test("an all-scraped sample is only not recorded, never guessed kinds", () => {
  const p = howOutProfile([{ k: -1 }, { k: -1 }]);
  assert.equal(p.unknown, 2);
  assert.deepEqual(p.buckets, [{ key: UNKNOWN_KIND, n: 2 }]);
  const slices = howOutSlices(p);
  assert.equal(slices.length, 1);
  assert.equal(slices[0].tone, "muted");
});

test("bowler kd sums known spells and ignores totals-only rows", () => {
  const p = bowlKindProfile([
    { kd: [1, 2, 0, 0, 0, 0] },
    { kd: [0, 1, 1, 0, 0, 0] },
    { kd: null, w: 3 },
  ]);
  assert.equal(p.n, 2);
  assert.equal(p.unknown, 1);
  assert.deepEqual(p.buckets.map((b) => [b.key, b.n]), [["caught", 3], ["bowled", 1], ["caught and bowled", 1]]);
});

test("howOutSlices gives neighbouring kinds different colours", () => {
  const tones = howOutSlices({ buckets: ["caught", "bowled", "caught and bowled", "stumped", "lbw"].map((key) => ({ key, n: 1 })) }).map((s) => s.tone);
  assert.equal(new Set(tones).size, 5);
  assert.ok(!(tones.includes("hit") && tones.includes("primary"))); // one green
});
