import test from "node:test";
import assert from "node:assert/strict";
import { filterSquad, roleGroup, squadCounts, squadPlayers, squadRows } from "../packages/engine/squad.js";

// two fixtures of format 0 for team 1 (matches 0 and 2), one for another team (1); players: 0,1 are team 1's regulars, 2 is team 1's but not seen since, 3 is another team's
const store = {
  n: 3,
  M: { f: [0, 0, 0], a: [1, 2, 1], b: [2, 3, 3], d: [100, 110, 120] },
  P: { id: ["a", "b", "c", "d"], tm: [1, 1, 1, 2], last: [120, 100, 50, 120], fm: [1, 1, 1, 1], n: [5, 9, 20, 7] },
};

test("a keeper counts as a batter; unknown codes have no group", () => {
  assert.equal(roleGroup("WK"), "bat");
  assert.equal(roleGroup("AR"), "ar");
  assert.equal(roleGroup("BWL"), "bowl");
  assert.equal(roleGroup("XX"), null);
  assert.equal(roleGroup(undefined), null);
});

test("squadPlayers: the team's regulars since its last fixtures, most appearances first", () => {
  assert.deepEqual(squadPlayers(store, 1, 0), [1, 0]); // c last played before the cutoff (100)... c.last=50 < 100
  assert.deepEqual(squadPlayers(store, 1, 0, 1), [0]); // last 1 fixture starts at 120: only a
  assert.deepEqual(squadPlayers(store, 1, 1), []); // the team never played format 1
});

test("rows carry the profile role label; counts and filters follow the group", () => {
  const profiles = {
    l: { r: { BAT: "Batter", AR: "All-rounder" }, w: { OB: "Off-spin" } },
    p: { a: { r: "BAT", b: "RHB" }, b: { r: "AR", b: "LHB", w: "OB" } },
  };
  const rows = squadRows([0, 1], { idOf: (p) => store.P.id[p], nameOf: (p) => `P${p}`, profiles });
  assert.deepEqual(rows.map((r) => [r.name, r.group, r.role, r.detail]), [
    ["P0", "bat", "Batter", "Batter · RHB"],
    ["P1", "ar", "All-rounder", "All-rounder · LHB · Off-spin"],
  ]);
  assert.deepEqual(squadCounts(rows), { all: 2, bat: 1, bowl: 0, ar: 1 });
  assert.deepEqual(filterSquad(rows, "ar").map((r) => r.name), ["P1"]);
  assert.equal(filterSquad(rows, "all").length, 2);
});

test("a player without a profile stays in All with no role", () => {
  const rows = squadRows([0], { idOf: (p) => store.P.id[p], nameOf: () => "X", profiles: null });
  assert.deepEqual(rows[0].group, null);
  assert.equal(rows[0].role, "");
  assert.equal(rows[0].detail, "");
  assert.equal(squadCounts(rows).all, 1);
});
