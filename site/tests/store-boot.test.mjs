import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "@cricket/engine/store.js";

const index = { players: { id: ["aa"], nm: ["A"] }, nshard: 1, teams: [], venues: [], events: [] };

test("deferMatches returns the index before matches.json and attaches it on ready", async () => {
  let sawMatches = false;
  const fetchJson = async (p) => {
    if (p === "matches.json") {
      sawMatches = true;
      await new Promise((r) => setTimeout(r, 40));
      return { id: ["m1"] };
    }
    if (p === "meta.json") return {};
    if (p === "index.json") return index;
    return [];
  };
  const t0 = Date.now();
  const store = await createStore({ fetchJson, deferMatches: true });
  assert.ok(Date.now() - t0 < 30, "createStore waited for matches.json");
  assert.equal(sawMatches, true);
  assert.equal(store.n, 0);
  await store.ready;
  assert.equal(store.n, 1);
  assert.equal(store.M.id[0], "m1");
});

test("a failed index does not leave matches.json as an unhandled rejection", async () => {
  const fetchJson = async (p) => {
    if (p === "matches.json") return Promise.reject(new Error("no data origin"));
    if (p === "meta.json") return Promise.reject(new Error("no data origin"));
    if (p === "index.json") return Promise.reject(new Error("no data origin"));
    return [];
  };
  await assert.rejects(() => createStore({ fetchJson }), /no data origin/);
  await new Promise((r) => setImmediate(r));
});

test("lazy match history starts only when needed and is shared by concurrent readers", async () => {
  let reads = 0;
  const store = await createStore({ deferMatches: true, lazyMatches: true, fetchJson: async (path) => {
    if (path === "index.json") return index;
    if (path === "matches.json") { reads++; return { id: ["m1"] }; }
    if (path.startsWith("matches-")) throw new Error(`${path}: HTTP 404`);
    return {};
  } });
  assert.equal(reads, 0);
  assert.equal(store.n, 0);
  await Promise.all([store.ready, store.ready]);
  assert.equal(reads, 1);
  assert.equal(store.n, 1);
});

const whole = { id: ["m1", "m2"], a: [0, 2], b: [1, 3], v: [0, 0], inn: [[[0, 150, 4, 120, 9], [1, 120, 10, 100, 3, 7]], [[3, 90, 2, 60, 1]]] };
const core = { id: whole.id, a: whole.a, b: whole.b, v: whole.v, it: [[0, 1], [1]], stamp: "s1" };
const rest = { stamp: "s1", cols: [[150, 120, 90], [4, 10, 2], [120, 100, 60], [9, 3, 1]], tops: [[], [7], []] };
const parts = (files) => {
  const read = [];
  return { read, fetchJson: async (p) => {
    if (p === "index.json") return { ...index, teams: [{ n: "A" }, { n: "B" }, { n: "C" }, { n: "D" }], venues: ["X"] };
    if (p === "meta.json") return {};
    read.push(p);
    if (files[p]) return structuredClone(files[p]);
    throw new Error(`${p}: HTTP 404`);
  } };
};
const lazy = (files) => { const p = parts(files); return createStore({ fetchJson: p.fetchJson, deferMatches: true, lazyMatches: true }).then((store) => ({ store, read: p.read })); };
const all = { "matches.json": whole, "matches-core.json": core, "matches-inn.json": rest };

test("the slim view holds each innings' side, throws on any other figure, and leaves the store itself unloaded", async () => {
  const { store, read } = await lazy(all);
  const view = await store.slim();
  assert.deepEqual(read, ["matches-core.json"]);
  assert.equal(view.n, 2);
  assert.deepEqual(view.M.inn.map((m) => m.map((row) => row[0])), [[0, 1], [3]]);
  assert.throws(() => view.M.inn[0][0][1], /not loaded/);
  assert.equal(store.M, null);
  assert.equal(store.n, 0);
});

test("asking for the whole table after the slim view fetches only the rest and rebuilds matches.json exactly", async () => {
  const { store, read } = await lazy(all);
  const view = await store.slim();
  await store.ready;
  assert.deepEqual(read, ["matches-core.json", "matches-inn.json"]);
  assert.deepEqual(store.M, whole);
  assert.deepEqual(view.M.inn, whole.inn);
  assert.equal(await store.slim(), store, "with the whole table in, there is nothing slimmer to hand out");
});

test("the whole table is matches.json when the parts are missing or come from two builds", async () => {
  for (const files of [{ "matches.json": whole }, { ...all, "matches-inn.json": { ...rest, stamp: "other" } }]) {
    const { store, read } = await lazy(files);
    await store.ready;
    assert.deepEqual(store.M, whole);
    assert.equal(read.at(-1), "matches.json");
  }
});

test("a build without the slim file gives the player page the whole table", async () => {
  const { store } = await lazy({ "matches.json": whole });
  const view = await store.slim();
  assert.deepEqual(view.M, whole);
});
