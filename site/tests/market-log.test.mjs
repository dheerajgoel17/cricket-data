import test from "node:test";
import assert from "node:assert/strict";
import { parseMarkets } from "@cricket/engine/live.js";
import { marketRows, planMarkets } from "@cricket/engine/market-log.js";
import { BUSY_MS, MarketStore, QUIET_MS } from "../cloudflare/market-store.js";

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

test("upcoming prices are saved too, a finished match's are not", () => {
  assert.equal(marketRows(live(parseMarkets(SV), { status: "upcoming", innings: [] }), AT).length, 1);
  assert.equal(marketRows(live(parseMarkets(SV), { status: "final" }), AT).length, 0);
});

const sqlite = await import("node:sqlite").catch(() => null);

test("the Worker's store saves only changes, answers the match whichever way round, and keeps its alarm going", { skip: !sqlite }, async () => {
  const db = new sqlite.DatabaseSync(":memory:");
  let alarm = null, body = live(parseMarkets(SV));
  const ctx = { storage: { sql: { exec: (q, ...p) => { const rows = db.prepare(q).all(...p); return { toArray: () => rows }; } }, getAlarm: async () => alarm, setAlarm: async (t) => { alarm = t; } } };
  const store = new MarketStore(ctx, { SNAPSHOTS: { getByName: () => ({ fetch: async () => Response.json(body) }) } });
  assert.equal(await store.record(Date.parse(AT)), BUSY_MS);
  await store.record(Date.parse(AT) + 10e3);
  body = live(parseMarkets({ ...SV, rate: "47", rate2: "49" }));
  await store.record(Date.parse(AT) + 20e3);
  const rows = await (await store.fetch(new Request("https://x.invalid/?a=Namibia&b=Italy&start=2026-12-06T07:00:00Z"))).json();
  assert.deepEqual(rows.map((r) => [r.back, r.lay, r.fav_name, r.home]), [[1.48, 1.5, "Namibia", "Italy"], [1.47, 1.49, "Namibia", "Italy"]]);
  assert.ok(alarm, "a request starts the alarm");
  body = { matches: [] };
  await store.alarm();
  assert.ok(alarm - Date.now() > QUIET_MS - 5e3, "nothing priced: the next read is a minute off");
});
