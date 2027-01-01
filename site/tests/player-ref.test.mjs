import assert from "node:assert/strict";
import { test } from "node:test";
import { isPid, playerRef } from "../packages/engine/player-ref.js";
import { parseSavedKey, playerKey, propKey, toggleKey } from "../packages/storage/index.js";

// A build numbers players in id order, so one new id moves every player after it.
const before = ["1a000000", "9b6e1b3f", "c0000000"];
const after = ["00000001", ...before];

test("a link by id opens the same person when a new player shifts the positions", () => {
  const was = playerRef("9b6e1b3f", null, before), now = playerRef("9b6e1b3f", null, after);
  assert.deepEqual([was.idx, now.idx], [1, 2]);
  assert.equal(before[was.idx], after[now.idx]);
  assert.equal(now.moved, false);
});

test("a position is reported as an old link, never resolved", () => {
  assert.deepEqual(playerRef("1", null, before), { legacy: 1 });
  assert.deepEqual(playerRef("9838", undefined, before), { legacy: 9838 });
});

test("?pid= wins over the path, and the address is then rewritten", () => {
  assert.deepEqual(playerRef("0", "9b6e1b3f", after), { pid: "9b6e1b3f", idx: 2, moved: true });
  assert.deepEqual(playerRef("9b6e1b3f", "9b6e1b3f", after), { pid: "9b6e1b3f", idx: 2, moved: false });
});

test("an id of eight digits is an id, not a position; other words are nothing", () => {
  assert.ok(isPid("01234567"));
  assert.equal(playerRef("01234567", null, ["01234567"]).idx, 0);
  assert.equal(playerRef("ffffffff", null, before).idx, -1);
  for (const junk of ["", "abc", "1.5", "-1", "1234567", "9B6E1B3F"]) assert.equal(playerRef(junk, null, before), null, junk);
});

test("saved keys name the player by id, in a form an older app reads as no position", () => {
  assert.equal(playerKey("9b6e1b3f"), "player:@9b6e1b3f");
  assert.equal(propKey("01234567", "runs", 24.5, 0), "prop:@01234567:runs:24.5:0");
  assert.ok(Number.isNaN(Number(propKey("01234567", "runs", 24.5, 0).split(":")[1])));
  assert.deepEqual(parseSavedKey("player:@9b6e1b3f"), { kind: "player", pid: "9b6e1b3f" });
  assert.deepEqual(parseSavedKey("prop:@9b6e1b3f:runs:24.5:0"), { kind: "prop", pid: "9b6e1b3f", stat: "runs", line: 24.5, fmt: 0 });
});

test("a key saved by position is marked old and carries no player; it never matches a new key", () => {
  assert.deepEqual(parseSavedKey("player:12"), { kind: "player", legacy: true });
  assert.deepEqual(parseSavedKey("prop:12:wickets:1.5:1"), { kind: "prop", legacy: true, stat: "wickets", line: 1.5, fmt: 1 });
  for (const other of ["team:4", "prop:12:runs", "player:abc", "prop:@xyz:runs:1.5:0", ""]) assert.equal(parseSavedKey(other), null, other);
  assert.equal(toggleKey(["prop:1:runs:24.5:0"], propKey("9b6e1b3f", "runs", 24.5, 0)).on, true); // the old key stays, a new one is added
});
