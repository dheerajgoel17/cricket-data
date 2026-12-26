import assert from "node:assert/strict";
import test from "node:test";
import { scopedLines } from "@cricket/engine/lines.js";

test("only the first-innings copy of a whole-match line is skipped", () => {
  const line = (n, source, extra) => ({ pid: "p", stat: "runs", line: n, books: [{ source }], ...extra });
  const whole = line(47.5, "Book", { whole: true }), copy = line(47.5, "Book", { inn: 1 }), first = line(20.5, "Book", { inn: 1 }), other = line(47.5, "Other", { inn: 1 });
  assert.deepEqual(scopedLines([whole, copy, first]), [whole, first]);
  assert.deepEqual(scopedLines([whole, other]), [whole, other]);
  assert.deepEqual(scopedLines([copy]), [copy]);
});

test("an old innings sixes or wickets line is the match's", () => {
  const sixes = { pid: "p", stat: "sixes", line: 0.5, inn: 1, books: [{ source: "A", over: 3.75, under: 1.25 }] };
  assert.deepEqual(scopedLines([sixes], "2026-12-26T08:00:00Z").map((x) => [x.inn, x.whole]), [[undefined, true]]);
  assert.deepEqual(scopedLines([sixes], "2027-01-03T08:00:00Z"), [sixes]);
});
