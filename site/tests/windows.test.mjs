import assert from "node:assert/strict";
import { test } from "node:test";
import { barState, curveAt, curveLines, hitRateCurve, windowRate, windowRates } from "@cricket/engine/windows.js";

const e = (value, extra = {}) => ({ value, ...extra });
// oldest -> newest: 3, 0, 5, DNP, 2, 4, VOID, 1
const entries = [e(3), e(0), e(5), e(null), e(2), e(4), e(null, { void: true }), e(1)];

test("hit rate ignores DNP / VOID fixtures (hand-computed)", () => {
  // over 1.5 across the played ones: 3 y, 0 n, 5 y, 2 y, 4 y, 1 n -> 4 of 6
  const all = windowRate(entries, 0, 1.5, "over");
  assert.deepEqual([all.fixtures, all.played, all.hits], [8, 6, 4]);
  assert.ok(Math.abs(all.p - 4 / 6) < 1e-12);
  assert.ok(Math.abs(all.mean - 15 / 6) < 1e-12);
});

test("L5 is the last five fixtures, DNPs included in the span but not in the rate", () => {
  // last 5 = [e(null), 2, 4, VOID, 1] -> played 2,4,1 -> over 1.5: 2 of 3
  const l5 = windowRate(entries, 5, 1.5, "over");
  assert.deepEqual([l5.label, l5.fixtures, l5.played, l5.hits], ["L5", 5, 3, 2]);
});

test("under side and pushes: a value exactly on the line is neither over nor under", () => {
  const w = windowRate([e(2), e(1), e(3)], 0, 2, "under");
  assert.deepEqual([w.played, w.hits], [3, 1]); // only the 1 is under 2
  const o = windowRate([e(2), e(1), e(3)], 0, 2, "over");
  assert.deepEqual([o.played, o.hits], [3, 1]); // only the 3 is over 2
});

test("no played fixture gives a null rate, not 0%", () => {
  const w = windowRate([e(null), e(null, { void: true })], 0, 0.5);
  assert.equal(w.p, null);
  assert.equal(w.mean, null);
});

test("windows larger than the history are dropped but All stays", () => {
  const ws = windowRates(entries, 1.5, "over");
  assert.deepEqual(ws.map((w) => w.label), ["L5", "All"]); // 8 fixtures: L10/L20/L30 do not fit
  assert.deepEqual(windowRates([e(1), e(2)], 1.5).map((w) => w.label), ["All"]);
});

test("hitRateCurve is the windowRate at each half-line (hand-computed, DNP/VOID out)", () => {
  // played 3, 0, 5, 2, 4, 1 — over 0.5: 5 of 6; over 1.5: 4 of 6; over 4.5: 1 of 6; over 5.5: 0 of 6
  const pts = hitRateCurve(entries, 0, "over");
  const at = (line) => pts.find((p) => p.line === line);
  assert.deepEqual([at(0.5).hits, at(0.5).played, at(0.5).p], [5, 6, 5 / 6]);
  assert.deepEqual([at(1.5).hits, at(1.5).p], [4, 4 / 6]);
  assert.equal(at(4.5).hits, 1);
  assert.equal(at(5.5).p, 0);
  assert.equal(pts[0].line, 0.5);
  assert.equal(pts[pts.length - 1].line, 5.5);
});

test("hitRateCurve uses the same L5 slice as windowRate", () => {
  const pts = hitRateCurve(entries, 5, "over");
  const w = windowRate(entries, 5, 1.5, "over");
  const at = pts.find((p) => p.line === 1.5);
  assert.deepEqual([at.played, at.hits, at.p], [w.played, w.hits, w.p]);
});

test("hitRateCurve under side: a value on the line is not a hit", () => {
  const pts = hitRateCurve([e(2), e(1), e(3)], 0, "under", { focus: 2 });
  assert.equal(pts.find((p) => p.line === 2).hits, 1); // only the 1
});

test("hitRateCurve is empty when nothing was played", () => {
  assert.deepEqual(hitRateCurve([e(null), e(null, { void: true })], 0, "over"), []);
});

test("curveLines keeps the ends and the focus when thinning", () => {
  const lines = curveLines(0.5, 50.5, 0.5, 21, 24.5);
  assert.ok(lines.length <= 21);
  assert.equal(lines[0], 0.5);
  assert.equal(lines[lines.length - 1], 50.5);
  assert.ok(lines.some((x) => x === 24.5));
});

test("curveAt snaps to the nearest point", () => {
  const pts = [{ line: 0.5, p: 1 }, { line: 2.5, p: 0.5 }, { line: 4.5, p: 0 }];
  assert.equal(curveAt(pts, 0).line, 0.5);
  assert.equal(curveAt(pts, 1).line, 4.5);
  assert.equal(curveAt(pts, 0.5).line, 2.5);
  assert.equal(curveAt([], 0.5), null);
});

test("barState names every kind of bar", () => {
  assert.equal(barState(e(3), 1.5), "hit");
  assert.equal(barState(e(1), 1.5), "miss");
  assert.equal(barState(e(2), 2), "push");
  assert.equal(barState(e(1), 1.5, "under"), "hit");
  assert.equal(barState(e(null), 1.5), "dnp");
  assert.equal(barState(e(null, { void: true }), 1.5), "void");
  assert.equal(barState(e(null, { unknown: true }), 1.5), "na");
});
