import test from "node:test";
import assert from "node:assert/strict";
import { reviewBreakdown, umpireDirectory, umpireSummary } from "@cricket/engine/umpires.js";

const sample = {
  stand: [
    { m: 0, date: "2024-01-01", fmt: 0, role: 0, wd: 4, nb: 1, bl: 120, lb: 2, bw: 10 },
    { m: 1, date: "2024-02-01", fmt: 1, role: 0, wd: 6, nb: 0, bl: 300, lb: 1, bw: 8 },
    { m: 1, date: "2024-02-01", fmt: 1, role: 1, wd: 6, nb: 0, bl: 300, lb: 1, bw: 8 }, // TV: not for rates
    { m: 2, date: "2024-03-01", fmt: 6, role: 0, wd: 3, nb: 0, bl: 400, lb: 0, bw: 5 }, // FC: no reviews
  ],
  rev: [
    { m: 0, date: "2024-01-01", fmt: 0, d: 0, uc: 1, b: -1 },
    { m: 0, date: "2024-01-01", fmt: 0, d: 1, uc: 0, b: 3 },
    { m: 1, date: "2024-02-01", fmt: 1, d: 0, uc: -1, b: -1 },
  ],
};

test("umpireSummary aggregates on-field matches and honest DRS nulls", () => {
  const all = umpireSummary(sample, null);
  assert.equal(all.matches, 3);
  assert.equal(all.lbw, 3);
  assert.equal(all.wickets, 23);
  assert.equal(all.lbwShare, 0.1304);
  assert.equal(all.widesPer100, 1.59); // 13 wides / 820 balls * 100
  assert.equal(all.reviews_n, 3);
  assert.equal(all.struck_down, 2);
  assert.equal(all.upheld, 1);
  assert.equal(all.upheldRate, 0.3333);

  const fc = umpireSummary(sample, 6);
  assert.equal(fc.matches, 1);
  assert.equal(fc.reviews_n, 0);
  assert.equal(fc.upheldRate, null);
  assert.equal(fc.struckRate, null);
  assert.equal(fc.umpiresCallRate, null);
  assert.deepEqual(reviewBreakdown(fc), []);
});

test("reviewBreakdown lists counts only when a sample exists", () => {
  const t20 = umpireSummary(sample, 0);
  const rows = reviewBreakdown(t20);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].n, 1);
  assert.equal(rows[1].n, 1);
  assert.equal(rows[2].n, 0);
});

test("umpireDirectory searches names and sorts by matches", () => {
  const index = {
    umpires: {
      id: ["aa", "bb", "cc"],
      nm: ["A Morris", "R Black", "N Bathi"],
      n: [2, 10, 0],
      last: ["2024", "2025", ""],
      fm: [1, 3, 0],
    },
  };
  assert.deepEqual(umpireDirectory(index, { q: "bla" }).map((r) => r.name), ["R Black"]);
  assert.equal(umpireDirectory(index, { limit: 2 })[0].name, "R Black");
});
