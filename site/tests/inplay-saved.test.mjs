import assert from "node:assert/strict";
import test from "node:test";
import { savedRows } from "../packages/engine/inplay-lines.js";

const over = { kind: "ou", market: "Kuwait Runs in Over 2", line: 6.5, over: 1.8, under: 1.9, book: "A", result: 11, verdict: "over" };

test("savedRows joins the books of one market and line and keeps the file's verdict", () => {
  const rows = savedRows({ lines: [
    { kind: "ou", market: "Kuwait Runs in Over 10", line: 7.5, over: 1.85, book: "A" },
    over, { ...over, book: "B", over: 1.75 },
    { kind: "pick", market: "A Bat To Score 50", outcomes: [{ label: "Yes", price: 3 }], book: "A", void: true },
    { kind: "player_runs", player: "A Bat", line: 20.5, over: 1.8, book: "A", result: 20.5, verdict: "push" },
  ] }, ["Kuwait", "Bahrain"]);
  assert.deepEqual(rows.map((r) => [r.label, r.state, r.outcome]), [
    ["A Bat runs", "push", "20.5 · Push"], ["A Bat To Score 50", "void", "VOID"], ["Kuwait Runs in Over 2", "graded", "11 · Over"], ["Kuwait Runs in Over 10", "open", "No result"],
  ]);
  assert.equal(rows[2].sub, "Line 6.5 · O 1.80 U 1.90 A · +1");
  assert.equal(rows[2].team, "Kuwait");
});
