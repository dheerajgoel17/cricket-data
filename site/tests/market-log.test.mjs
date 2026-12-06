import test from "node:test";
import assert from "node:assert/strict";
import { parseMarkets } from "@cricket/engine/live.js";
import { marketRows, planMarkets } from "@cricket/engine/market-log.js";
import { createMarketLogger } from "../scripts/market-log.mjs";
import { run } from "../scripts/inplay-snapshot.mjs";

const AT = "2026-12-06T09:00:15.000Z";
// a live ODI as the page's record gives it: the favourite NAM at 48 / 50, no session, no run line
const SV = { rate: "48", rate2: "50", rt: "Namibia", rtShort: "NAM", rtKey: "19", session: "--", session2: "--", session_overs: "--", lambi: "--", lambi2: "--", lambi_overs: "--" };

test("the favourite's price is kept raw and as a decimal only for a 1-99 point price", () => {
  const m = parseMarkets(SV);
  assert.deepEqual(m.match, { back_raw: "48", lay_raw: "50", back: 1.48, lay: 1.5 });
  assert.deepEqual(m.fav, { key: "19", abbr: "NAM", name: "Namibia" });
  assert.equal(m.session, null);
  assert.equal(m.lambi, null);
  assert.equal(parseMarkets({ ...SV, rate: "105", rate2: "107" }).match.back, null, "a notation we do not know stays raw, never guessed");
  assert.equal(parseMarkets({ ...SV, rate: "105", rate2: "107" }).match.back_raw, "105");
});

test("no price, a closed market and a bare record give nothing; a session or run line is read as a pair with its overs", () => {
  assert.equal(parseMarkets({ ...SV, rate: "0", rate2: "0" }), null);
  assert.equal(parseMarkets({ ...SV, rate: "--", rate2: "--" }), null);
  assert.equal(parseMarkets(null), null);
  const m = parseMarkets({ ...SV, rate: "", rate2: "", session: "52", session2: "53", session_overs: "6", lambi: "341", lambi2: "343", lambi_overs: "50" });
  assert.equal(m.match, null);
  assert.equal(m.fav, null, "no price, no favourite: the side is only named with its price");
  assert.deepEqual(m.session, { a: "52", b: "53" });
  assert.equal(m.session_overs, "6");
  assert.deepEqual(m.lambi, { a: "341", b: "343" });
  assert.equal(m.lambi_overs, "50");
});

const live = (markets, over = {}) => ({ asOf: AT, matches: [{ status: "live", fmt: "ODI", start: "2026-12-06T07:00:00Z", session: "", teams: [{ name: "Italy", batting: false }, { name: "Namibia", batting: true }],
  innings: [{ n: 1, team: "Namibia", runs: 120, wkts: 3, overs: 22.1 }], markets, ...over }] });

test("rows carry the score at that moment and only live matches with prices", () => {
  const rows = marketRows(live(parseMarkets(SV)), AT);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].match_key, "italy|namibia@2026-12-06T07:00:00.000Z");
  assert.deepEqual([rows[0].back_raw, rows[0].lay_raw, rows[0].fav_abbr, rows[0].runs, rows[0].wkts, rows[0].overs, rows[0].bat_team], ["48", "50", "NAM", 120, 3, 22.1, "Namibia"]);
  assert.equal(marketRows(live(null), AT).length, 0);
  assert.equal(marketRows(live(parseMarkets(SV), { status: "final" }), AT).length, 0);
});

test("a repeated read writes nothing, a move writes one row", () => {
  const last = new Map();
  const p1 = planMarkets(last, marketRows(live(parseMarkets(SV)), AT));
  assert.equal(p1.rows.length, 1);
  p1.commit(1);
  assert.equal(planMarkets(last, marketRows(live(parseMarkets(SV)), AT)).rows.length, 0);
  const moved = planMarkets(last, marketRows(live(parseMarkets({ ...SV, rate: "47", rate2: "49" })), AT));
  assert.equal(moved.rows.length, 1);
  assert.equal(moved.rows[0].back, 1.47);
});

test("the writer reads the live body once, writes changes, skips what an earlier run wrote, and a failure is a warning", async () => {
  const logs = [], written = [];
  const body = live(parseMarkets(SV));
  const fetchImpl = async () => ({ ok: true, json: async () => body });
  const mk = (over = {}) => createMarketLogger({ base: "https://db.test", key: "k", siteUrl: "https://site.test", fetchImpl, log: (l) => logs.push(l), load: async () => null, append: async ({ rows }) => (written.push(...rows), rows.length), ...over });
  const record = mk();
  assert.equal((await record(AT)).rows, 1);
  assert.equal((await record(AT)).rows, 0);
  assert.equal(written.length, 1);
  const prior = marketRows(body, AT)[0].ctx.sig;
  assert.equal((await mk({ load: async () => prior })(AT)).rows, 0, "a new run does not repeat the last run's row");
  assert.deepEqual(await mk({ load: async () => { throw new Error("db down"); } })(AT), { rows: 0, unchanged: 0, skipped: 1 });
  assert.equal((await mk({ fetchImpl: async () => ({ ok: false, status: 503, text: async () => "" }) })(AT)).rows, 0);
  assert.ok(logs.every((l) => l.startsWith("::warning::market log")) && logs.length === 2);
});

test("the prices are logged on their own: books with nothing on, or a failing book read, do not stop them and their failure does not fail the round", async () => {
  const marked = [], logs = [];
  const out = await run({ read: async () => [], save: async () => {}, marks: async (at) => { marked.push(at); }, sleep: async () => {}, log: (l) => logs.push(l), rounds: 3 });
  assert.equal(marked.length, 1, "nothing in the books ends the run after one round, and the prices were still read in it");
  assert.equal(out.failed, 0);
  const bad = await run({ read: async () => { throw new Error("books down"); }, save: async () => {}, marks: async () => { throw new Error("source down"); }, sleep: async () => {}, log: (l) => logs.push(l), rounds: 2 });
  assert.equal(bad.failed, 2);
  assert.ok(logs.some((l) => l.includes("market log failed")));
});
