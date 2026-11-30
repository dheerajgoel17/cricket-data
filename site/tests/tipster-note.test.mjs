import test from "node:test";
import assert from "node:assert/strict";
import { tipsterNote } from "../packages/engine/tipster-note.js";

test("Enaam has a note on how his lays are graded; other tipsters have none", () => {
  const note = tipsterNote("x_iamenaam");
  assert.match(note.title, /lays are graded/);
  assert.ok(note.items.some((t) => /2 STAKES/.test(t) && /liability/.test(t)));
  assert.equal(tipsterNote("the_boss"), null);
  assert.equal(tipsterNote(""), null);
});
