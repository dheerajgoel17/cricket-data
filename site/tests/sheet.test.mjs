// The full scorecard of a finished match (`engine/sheet.js`), against the builder's sheet shape, with hand-computed numbers.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { Store } from "@cricket/engine/store.js";
import { sheetBucket } from "@cricket/engine/util.js";
import { withSheet } from "@cricket/engine/sheet.js";

const sheet = [{
  t: "Alpha Women", r: 15, w: 2, b: 13,
  bat: [["A", "run out (F/G)", 5, 8, 1, 0, 15, 13], ["B", "c F b X", 6, 3, 0, 1, 14, 5], ["C", "not out", 0, 3, 0, 0, null, null], ["E", "", 0, 0, 0, 0, null, null]],
  bowl: [["X", 7, 0, 13, 1], ["Y", 6, 1, 0, 0]],
  x: [0, 2, 1, 1, 0], p: [[0, 5, 2, 1, 6, 3, 14, 5]], y: ["D"],
}];
const base = { status: "final", archivedSummary: true, card: [{ n: 1, team: "Alpha", runs: 15, wkts: 2, batters: [], bowlers: [] }, { n: 2, team: "Beta", runs: 16, wkts: 1, batters: [], bowlers: [] }] };

test("the sheet draws every section of the card onto the matching innings", () => {
  const got = withSheet(base, sheet);
  const [i, other] = got.card;
  assert.equal(got.cardSource, "sheet");
  assert.equal(other, base.card[1]);
  assert.deepEqual(i.batters.map((b) => [b.name, b.out, b.dismissal]), [["A", true, "run out (F/G)"], ["B", true, "c F b X"], ["C", false, "not out"], ["E", undefined, undefined]]);
  assert.equal(i.batters[0].sr, 62.5);
  assert.equal(i.batters[3].sr, null);
  assert.deepEqual(i.bowlers.map((b) => [b.name, b.team, b.overs, b.maidens, b.conceded, b.wickets]), [["X", "Beta", 1.1, 0, 13, 1], ["Y", "Beta", 1, 1, 0, 0]]);
  assert.deepEqual(i.fow, [{ name: "B", runs: 14, balls: 5, wkts: 1 }, { name: "A", runs: 15, balls: 13, wkts: 2 }]);
  assert.deepEqual(i.partnerships, [{ a: { name: "A", runs: 5, balls: 2 }, b: { name: "B", runs: 6, balls: 3 }, runs: 14, balls: 5 }]);
  assert.deepEqual(i.extras, { byes: 0, legByes: 2, wides: 1, noBalls: 1, penalty: 0, total: 4 });
  assert.deepEqual(i.yetToBat, ["D"]);
});

test("an innings with other runs is not the same innings", () => {
  assert.equal(withSheet(base, [{ ...sheet[0], r: 14 }]), null);
  assert.equal(withSheet(base, null), null);
});

test("the store reads a match's card from the shard the builder wrote it to", async () => {
  // the sums `sheet.bucket` gives
  assert.deepEqual(["1234567", "prov-hp-v-raj-143E", "g1"].map((id) => sheetBucket(id, 256)), [39, 244, 149]);
  const asked = [];
  const n = String(sheetBucket("g1", 256)).padStart(3, "0");
  const store = Object.create(Store.prototype);
  Object.assign(store, { index: { sc: 256 }, M: { id: ["g1", "g2"] }, get: async (p) => { asked.push(p); return p === `sc/${n}.json` ? { g1: sheet } : {}; } });
  assert.equal(await store.matchSheet(0), sheet);
  assert.equal(await store.matchSheet(0), sheet);
  assert.deepEqual(asked, [`sc/${n}.json`]);
  store.index = {};
  assert.equal(await store.matchSheet(1), null);
});

test("every match of the built fixture finds its card, with the figures of its innings", async () => {
  const at = (p) => new URL(`./fixtures/data/${p}`, import.meta.url);
  const read = (p) => JSON.parse(readFileSync(at(p), "utf8"));
  const store = Object.create(Store.prototype);
  Object.assign(store, { index: read("index.json"), M: read("matches.json"), get: async (p) => (existsSync(at(p)) ? read(p) : {}) });
  assert.ok(store.M.id.length > 0);
  for (let m = 0; m < store.M.id.length; m++) {
    const got = await store.matchSheet(m);
    assert.deepEqual(got.map((i) => [i.r, i.w, i.b]), store.M.inn[m].map((row) => row.slice(1, 4)));
  }
});
