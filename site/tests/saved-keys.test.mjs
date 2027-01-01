import assert from "node:assert/strict";
import test from "node:test";
import { heldAs, positionKey } from "@cricket/storage";
import { isPid, playerRef } from "@cricket/engine/player-ref.js";

const ids = ["0aa11111", "0bb22222", "0cc33333"];

test("a saved key by permanent id reads as this build's position key; a position key is left alone", () => {
  assert.equal(positionKey("player:@0bb22222", ids), "player:1");
  assert.equal(positionKey("prop:@0cc33333:runs:24.5:0", ids), "prop:2:runs:24.5:0");
  assert.equal(positionKey("prop:2:runs:24.5:0", ids), "prop:2:runs:24.5:0");
  assert.equal(positionKey("team:4", ids), "team:4");
  assert.equal(positionKey("player:@0dd44444", ids), null);   // not in this data: never someone else
  assert.equal(positionKey("player:@0bb22222", undefined), null);
});

test("a saved line is found in whichever form it was stored, so it is removed whole", () => {
  const list = ["prop:@0bb22222:runs:24.5:0", "prop:1:runs:24.5:0", "prop:1:runs:30.5:0", "team:1"];
  assert.deepEqual(heldAs(list, "prop:1:runs:24.5:0", ids), list.slice(0, 2));
  assert.deepEqual(heldAs(list, "prop:0:runs:24.5:0", ids), []);
});

test("a player address is an id or, as before, a position", () => {
  assert.ok(isPid("0aa11111"));
  assert.ok(!isPid("1234"));
  assert.deepEqual(playerRef("0bb22222", undefined, ids), { pid: "0bb22222", idx: 1, moved: false });
});
