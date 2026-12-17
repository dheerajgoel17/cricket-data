import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createStore, MATCH_COLUMN_FILES } from "@cricket/engine/store.js";
import { matchInningsCharts } from "@cricket/engine/innings-charts.js";
import { phaseSplits } from "@cricket/engine/phase-splits.js";
import { marketReport, teamFowReport } from "@cricket/engine/markets.js";
import { playerPhaseRows } from "@cricket/engine/phase-splits.js";
import { loadFixture, fixtureDir } from "./helpers.mjs";

const base = join(fixtureDir, "data");
const read = async (p) => JSON.parse(await readFile(join(base, p), "utf8"));

/** A store over the committed fixture, recording every file it asks for. */
async function trackedStore() {
  const asked = [];
  const store = await createStore({ fetchJson: async (p) => { asked.push(p); return read(p); } });
  return { store, asked };
}

test("the home first load asks only for matches.json, not the optional tapes", async () => {
  const { store, asked } = await trackedStore();
  assert.ok(asked.includes("matches.json"));
  assert.equal(asked.some((p) => Object.values(MATCH_COLUMN_FILES).includes(p)), false);
  for (const name of Object.keys(MATCH_COLUMN_FILES)) assert.equal(store.M[name], undefined);
  assert.ok(Array.isArray(store.M.inn), "the core innings column is still in matches.json");
});

test("loadColumns asks for one file per column it has not loaded, once", async () => {
  const { store, asked } = await trackedStore();
  await Promise.all([store.loadColumns(["ov"]), store.loadColumns(["ov", "fow"])]);
  assert.deepEqual(asked.filter((p) => p.startsWith("matches-")).sort(), Object.values(MATCH_COLUMN_FILES).filter((f) => f !== "matches-fowb.json").sort());
  assert.ok(Array.isArray(store.M.ov) && Array.isArray(store.M.fow));
  assert.equal(store.M.fowb, undefined);
  const before = asked.length;
  await store.loadColumns(["ov", "fow"]);
  assert.equal(asked.length, before, "an already loaded column is not fetched again");
});

test("the sliced store gives the same engine output as the full-data store", async () => {
  const { store: full } = await loadFixture(); // the fixture store with every column loaded
  const { store } = await trackedStore();
  await store.loadColumns(["ov", "fow", "fowb"]);
  const ms = store.M.id.map((_, m) => m);
  for (const m of ms) {
    assert.deepEqual(matchInningsCharts(store, m), matchInningsCharts(full, m), `innings charts match ${m}`);
    assert.deepEqual(phaseSplits(store, m), phaseSplits(full, m), `phase splits match ${m}`);
  }
  for (const key of ["first_over", "overs_5", "match_runs"]) assert.deepEqual(marketReport(store, ms, key), marketReport(full, ms, key), key);
  assert.deepEqual(teamFowReport(store, ms, 0), teamFowReport(full, ms, 0));
  for (const team of [0, 1]) assert.deepEqual(teamFowReport(store, ms, team), teamFowReport(full, ms, team));
});

test("a build that still has the columns inline needs no optional request", async () => {
  const doc = await read("matches.json");
  for (const name of Object.keys(MATCH_COLUMN_FILES)) doc[name] = (await read(`matches-${name}.json`))[name];
  const index = await read("index.json"), meta = await read("meta.json");
  const asked = [];
  const store = await createStore({ fetchJson: async (p) => {
    asked.push(p);
    if (p === "meta.json") return meta;
    if (p === "index.json") return index;
    if (p === "matches.json") return structuredClone(doc);
    throw new Error(`unexpected fetch: ${p}`);
  } });
  await store.loadColumns(["ov", "fow", "fowb"]);
  assert.equal(asked.some((p) => p.startsWith("matches-") && p !== "matches.json"), false);
  assert.ok(Array.isArray(store.M.ov) && Array.isArray(store.M.fow) && Array.isArray(store.M.fowb));
});

test("a missing optional file leaves its column absent instead of failing the view", async () => {
  const index = await read("index.json"), meta = await read("meta.json"), matches = await read("matches.json");
  const store = await createStore({ fetchJson: async (p) => {
    if (p === "meta.json") return meta;
    if (p === "index.json") return index;
    if (p === "matches.json") return matches;
    throw new Error(`HTTP 404: ${p}`);
  } });
  await assert.doesNotReject(store.loadColumns(["ov"]));
  assert.equal(store.M.ov, undefined);
  assert.equal(typeof store.loadColumns, "function");
});

async function fullStore() {
  const { store } = await loadFixture();
  for (let p = 0; p < store.P.id.length; p++) await store.loadPlayerFamilies(p);
  return store;
}

const pad = (n) => String(n).padStart(2, "0");

test("the questions a player's core shard answers do not fetch the optional families", async () => {
  const { store, asked } = await trackedStore();
  const idx = store.P.nm.indexOf("HC Brook"), shard = pad(store.shardOf(idx));
  const { bat, bowl } = await store.playerRows(idx);
  assert.ok(bat.length);
  assert.equal(bat.some((r) => r.ph) || bowl.some((r) => r.bw), false);
  assert.deepEqual(asked.filter((p) => p.startsWith("p/")), [`p/${shard}.json`]);
  // phase runs are the view that needs `ph`: the query awaits that one family, and the rows carry it
  await store.loadPlayerFamilies(idx, ["ph"]);
  assert.deepEqual(asked.filter((p) => p.startsWith("p/")).sort(), [`p/${shard}.json`, `p/${shard}-ph.json`].sort());
  assert.ok((await store.playerRows(idx)).bat.some((r) => r.ph));
  assert.equal(asked.some((p) => p.endsWith("-mw.json") || p.endsWith("-bw.json")), false);
});

test("loading a player's families reproduces the full-data rows and pair rows", async () => {
  const full = await fullStore(), { store } = await trackedStore();
  for (let p = 0; p < store.n; p++) {
    await store.loadPlayerFamilies(p);
    const a = await store.playerRows(p), b = await full.playerRows(p);
    assert.deepEqual(a.bat, b.bat, `bat rows player ${p}`);
    assert.deepEqual(a.bowl, b.bowl, `bowl rows player ${p}`);
    assert.deepEqual(a.fld, b.fld, `fielding rows player ${p}`);
  }
  const brook = full.P.nm.indexOf("HC Brook"), duckett = full.P.nm.indexOf("BM Duckett");
  const want = await full.pairRows(brook, duckett);
  assert.ok(want.length, "the fixture has a Brook/Duckett partnership");
  assert.deepEqual(await store.pairRows(brook, duckett), want, "pairRows loads the partnership family itself");
  const withPh = (await full.playerRows(brook)).bat.filter((r) => r.ph);
  assert.ok(withPh.length && playerPhaseRows(withPh, { fmt: "T20", lastN: 8 })?.length);
});
