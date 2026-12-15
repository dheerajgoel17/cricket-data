import test from "node:test";
import assert from "node:assert/strict";
import { tipsterNote } from "../packages/engine/tipster-note.js";

test("Enaam has a note on how his lays are graded", () => {
  const note = tipsterNote("x_iamenaam");
  assert.match(note.title, /lays are graded/);
  assert.equal(note.items.length, 1);
  assert.ok(note.items.some((t) => /Laid 2 stakes/.test(t) && /risked/.test(t)));
  assert.equal(tipsterNote("the_boss"), null);
  assert.equal(tipsterNote(""), null);
});

test("Match Adda note identifies the partial historical record", () => {
  const note = tipsterNote("match_adda_plays");
  assert.match(note.title, /under review/);
  assert.match(note.items[0], /settled positions only/);
  assert.match(note.items[0], /same-stake loss cuts/);
});
