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
