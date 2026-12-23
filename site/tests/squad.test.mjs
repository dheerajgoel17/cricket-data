import test from "node:test";
import assert from "node:assert/strict";
import { filterSquad, roleGroup, squadCounts, squadFigures, squadLeaders, squadPlayers, squadRows } from "../packages/engine/squad.js";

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

test("squad figures: only this side's rows in the given matches; leaders skip a zero", async () => {
  const bat = (m, t, r) => ({ m, t, i: 0, r, b: 20, f: 0, s: 0, k: 1 }), bowl = (m, t, w) => ({ m, t, i: 0, w, c: 24, n: 24 });
  const rows = { 0: { bat: [bat(0, 1, 40), bat(2, 1, 25), bat(1, 9, 99), bat(5, 1, 70)], bowl: [] }, 1: { bat: [bat(0, 1, 0)], bowl: [bowl(0, 1, 2), bowl(2, 1, 3)] }, 2: { bat: [], bowl: [] } };
  const f = await squadFigures({ playerRows: async (p) => rows[p] }, 1, [0, 1, 2], [0, 1, 2]); // match 1 was for side 9, match 5 is outside the window
  assert.deepEqual([f.get(0).runs, f.get(0).hs, f.get(0).inns], [65, 40, 2]);
  assert.deepEqual([f.get(1).wkts, f.get(1).econ], [5, 6]);
  assert.equal(f.has(2), false);
  assert.deepEqual(squadLeaders(f, "runs").map((x) => x.p), [0]);
  assert.deepEqual(squadLeaders(f, "wkts").map((x) => x.p), [1]);
});
