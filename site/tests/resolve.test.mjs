import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "@cricket/engine/store.js";
import { Resolver } from "@cricket/engine/resolve.js";

const TEAMS = [{ n: "Sri Lanka", g: 1 }, { n: "Other", g: 0 }];
const data = {
  "meta.json": { schema: 1, built_at: "2026-10-28T00:00Z", matches: 1, players: 2, newest_base: "2026-10-20", provisional_matches: 0, newest_provisional: "", provisional_included: false },
  "index.json": {
    players: { id: ["ac56b5a7", "deadbeef"], nm: ["AC Jayangani", "R Athapaththu"], g: [1, 0], last: ["2026-10-20", "2024-01-01"], n: [40, 2], tm: [0, 1], fm: [1, 1] },
    aliases: { 0: ["Chamari Athapaththu"] },
    teams: TEAMS, venues: ["Ground"], events: ["Series"],
    hosts: ["Sri Lanka"], kinds: [""], formats: ["T20", "ODI", "Test", "Hundred", "T10", "O60"], nshard: 1,
  },
  "matches.json": { id: ["t0"], d: ["2026-10-01"], f: [0], g: [1], i: [1], e: [0], v: [0], a: [0], b: [1],
    w: [0], r: [0], o: [20], dy: [5], h: [0], fi: [0], pv: [0], q: [1], ho: [0], mc: [0], ts: [0], xq: [1], inn: [] },
  "p/00.json": { bat: {}, bowl: {}, pt: {}, xi: {} },
};

const load = async () => createStore({ fetchJson: async (p) => structuredClone(data[p]) });

test("Athapaththu (playing name) resolves to AC Jayangani, not a namesake", async () => {
  const rz = new Resolver(await load());
  const hit = rz.player("Chamari Athapaththu", { gender: 1 });
  assert.equal(hit?.name, "AC Jayangani");
  assert.equal(rz.player("Athapaththu", { gender: 1 })?.name, "AC Jayangani");
  assert.equal(rz.player("Jayangani", { gender: 1 })?.name, "AC Jayangani");
});

test("an alias for an initials name beats a same-surname namesake for the full and short spellings", async () => {
  const extra = structuredClone(data);
  extra["index.json"].players = {
    id: ["ig", "su"], nm: ["LU Igalagamage", "Shakthi Udara"], g: [0, 0], last: ["2026-11-17", "2026-09-13"], n: [40, 37], tm: [0, 0], fm: [1, 1],
  };
  extra["index.json"].aliases = { 0: ["Lahiru Udara"] };
  extra["index.json"].teams = [{ n: "Sri Lanka", g: 0 }, { n: "Other", g: 0 }];
  const rz = new Resolver(await createStore({ fetchJson: async (p) => structuredClone(extra[p]) }));
  for (const q of ["Lahiru Udara", "L Udara"]) assert.equal(rz.players(q, { team: 0 })[0].name, "LU Igalagamage", q);
});

test("a given name and a short surname prefix beat a popular Shah", async () => {
  const extra = structuredClone(data);
  extra["index.json"].players = {
    id: ["aa", "bb", "cc", "dd"],
    nm: ["Abhishek Sharma", "OA Shah", "KH Abe", "Naseem Shah"],
    g: [0, 0, 0, 0], last: ["2026-10-20", "2026-10-20", "2024-01-01", "2026-10-20"],
    n: [40, 200, 80, 160], tm: [1, 1, 1, 1], fm: [1, 1, 1, 1],
  };
  extra["index.json"].aliases = {};
  extra["index.json"].venues = ["Sharjah Cricket Stadium, Sharjah", "Eden Park, Auckland", "Lord's, London"];
  extra["matches.json"].v = [0];
  const rz = new Resolver(await createStore({ fetchJson: async (p) => structuredClone(extra[p]) }));
  const given = rz.players("abhishek", {}, 5).map((p) => p.name);
  assert.equal(given[0], "Abhishek Sharma");
  assert.ok(!given.includes("KH Abe"));
  assert.equal(rz.players("abhishek sha", {}, 3)[0].name, "Abhishek Sharma");
  assert.equal(rz.venues("sharjah", 3)[0].name, "Sharjah Cricket Stadium, Sharjah");
  assert.equal(rz.venues("eden park", 3)[0].name, "Eden Park, Auckland");
});

test("the word index preserves full-scan rankings for aliases, prefixes, initials and typos", async () => {
  const store = await load();
  const indexed = new Resolver(store);
  const fullScan = new Resolver(store);
  fullScan._wordCandidates = () => fullScan.info.map((_, i) => i);
  for (const query of ["Chamari Ath", "AC J", "R Athapaththu", "Jayngani", "Athapaththu Athapaththu", "No Match"]) {
    assert.deepEqual(indexed.players(query), fullScan.players(query), query);
  }
});

test("a book's two-word name is never read as a long spelling of its first word (Huzaifa Ahsan is not Mohammad Huzaifa)", async () => {
  const { Resolver } = await import("@cricket/engine/resolve.js");
  const P = { id: ["a", "b"], nm: ["Mohammad Huzaifa", "Mirza Ahsan"], g: [0, 0], last: ["2026-11-10", "2023-07-23"], n: [1, 18], tm: [0, 1], fm: [2, 1] };
  const rz = new Resolver({ P, index: {}, venues: [], teams: [], meta: { newest_base: "2026-12-04" }, n: 0, M: { v: [], a: [], b: [] } });
  assert.deepEqual(rz.players("Huzaifa Ahsan", { team: 0 }).filter((h) => h.score >= 8), []);
  assert.equal(rz.players("Mohammad Huzaifa", { team: 0 })[0].name, "Mohammad Huzaifa");
});
