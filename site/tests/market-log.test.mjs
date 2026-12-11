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
  assert.equal(m.match3, null);
  assert.equal(m.session, null);
  assert.equal(m.lambi, null);
  assert.equal(parseMarkets({ ...SV, rate: "105", rate2: "107" }).match.back, null, "a notation we do not know stays raw, never guessed");
  assert.equal(parseMarkets({ ...SV, rate: "105", rate2: "107" }).match.back_raw, "105");
});

// a live Test as the page's record gives it: decimal odds on all three runners (not points), fav = team1
const SV3 = {
  rate: "20", rate2: "21", rt: "South Africa Women", rtShort: "SA-W", rtKey: "17",
  rT: "1.74", rT2: "1.75", rt2: "India Women", rt2short: "IND-W", rt2Key: "16",
  rD: "2.62", rD2: "2.64", t1f: "17", t2f: "16",
  session: "--", session2: "--", session_overs: "--", lambi: "--", lambi2: "--", lambi_overs: "--",
};

test("a Test board keeps home / Draw / away as decimal odds (never points)", () => {
  const m = parseMarkets(SV3);
  assert.deepEqual(m.match, { back_raw: "20", lay_raw: "21", back: 20, lay: 21 }, "fav pair stays decimal on a 3-way board");
  assert.deepEqual(m.fav, { key: "17", abbr: "SA-W", name: "South Africa Women" });
  assert.equal(m.match3.length, 3);
  assert.deepEqual(m.match3.map((r) => [r.id, r.abbr, r.back, r.lay]), [
    ["home", "SA-W", 20, 21],
    ["draw", "DRAW", 2.62, 2.64],
    ["away", "IND-W", 1.74, 1.75],
  ]);
  // favourite is team2: still team1 · Draw · team2
  const flipped = parseMarkets({ ...SV3, rate: "1.74", rate2: "1.75", rt: "India Women", rtShort: "IND-W", rtKey: "16", rT: "20", rT2: "21", rt2: "South Africa Women", rt2short: "SA-W", rt2Key: "17" });
  assert.deepEqual(flipped.match3.map((r) => [r.id, r.abbr, r.back]), [["home", "SA-W", 20], ["draw", "DRAW", 2.62], ["away", "IND-W", 1.74]]);
  assert.equal(parseMarkets({ ...SV3, rD: "--", rD2: "--" }).match3, null, "no draw pair: not a 3-way board");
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

test("a half-point price (10.5 = 1.105) is a decimal, and the graph keeps a logged row that has only the raw figure", async () => {
  const m = parseMarkets({ ...SV, rate: "10.5", rate2: "12" }).match;
  assert.deepEqual([m.back, m.lay], [1.105, 1.12]);
  const { shapeSeries, fmtOdds } = await import("@cricket/engine/market-series.js");
  const s = shapeSeries([{ at: AT, back: null, lay: null, back_raw: "10.5", lay_raw: "12", fav_abbr: "SAW" }]);
  assert.deepEqual([s.match[0].back, s.match[0].lay], [1.105, 1.12]);
  assert.deepEqual([fmtOdds(1.1), fmtOdds(1.105)], ["1.10", "1.105"]);
});

test("a session line suspended for over ten minutes is hidden, and shows again when it is priced", async () => {
  const { sessionShown } = await import("@cricket/engine/market-series.js");
  const T = Date.parse(AT), min = 60e3;
  const mk = (a, b) => ({ match: null, session: { a, b }, session_overs: "65", lambi: null });
  const groups = [{ inn: 1, overs: "65", points: [{ t: T - 40 * min, a: 175, b: 175 }] }];
  assert.equal(sessionShown(mk("0", "0"), groups, T).session, null, "off for 40 minutes: hidden");
  assert.deepEqual(sessionShown(mk("0", "0"), groups, T - 35 * min).session, { a: "0", b: "0" }, "off for 5 minutes: still shown");
  assert.deepEqual(sessionShown(mk("176", "177"), groups, T).session, { a: "176", b: "177" }, "priced again: shown at once");
  assert.equal(sessionShown(mk("0", "0"), [], T).session, null, "never priced here: hidden");
  assert.equal(sessionShown(null, groups, T), null);
});

test("a draw-only price move survives SQLite and the graph API, alongside an old packed point", { skip: !sqlite }, async () => {
  const { marketHandler } = await import("../api/market.js");
  const { selectionRun } = await import("@cricket/engine/market-series.js");
  const db = new sqlite.DatabaseSync(":memory:");
  const ctx = { storage: { sql: { exec: (q, ...p) => { const rows = db.prepare(q).all(...p); return { toArray: () => rows }; } } } };
  const store = new MarketStore(ctx, {});
  const t = Date.parse(AT), kickoff = "2026-12-06T07:00:00Z";
  const sides = ["South Africa Women", "India Women"];
  const doc = (draw) => live(parseMarkets({ ...SV3, rD: draw }), { fmt: "Test", teams: sides.map((name) => ({ name })) });
  // A deployment must still be able to read the original 14-field layout (old storage had only the favourite).
  const sample = marketRows(doc("2.62"), AT)[0];
  db.prepare("insert into matches (id, key, pair, kickoff, home, away, sig) values (?, ?, ?, ?, ?, ?, ?)").run(1, sample.match_key, sample.pair, Date.parse(kickoff), ...sides, "old-sig");
  db.prepare("insert into points (match, at, v) values (?, ?, ?)").run(1, t - 10000, JSON.stringify(["SA-W", sides[0], 20, 21, null, null, null, null, null, null, 10, 0, 2.1, 1]));
  for (const [i, price] of ["2.62", "2.73", "2.73"].entries()) store.save(marketRows(doc(price), new Date(t + i * 10000).toISOString()));
  const rows = store.read(...sides, kickoff);
  assert.equal(rows.length, 3, "old, initial three-way board, and draw-only change; no repeat");
  assert.equal(rows[0].match3, undefined);
  assert.deepEqual(rows.slice(1).map((r) => r.match3.map((p) => p.back)), [[20, 2.62, 1.74], [20, 2.73, 1.74]]);
  const prior = process.env.DATA_WRAP_KEY, priorBase = process.env.SUPABASE_URL;
  try {
    delete process.env.DATA_WRAP_KEY; delete process.env.SUPABASE_URL;
    const response = { setHeader() {}, status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
    await marketHandler(({ a, b, start }) => store.read(a, b, start))({ method: "GET", query: { a: sides[1], b: sides[0], start: kickoff } }, response);
    assert.equal(response.code, 200);
    assert.deepEqual(selectionRun(response.body.match, sides.map((name) => ({ name })), "draw"), [{ t, back: 2.62 }, { t: t + 10000, back: 2.73 }]);
  } finally {
    if (prior === undefined) delete process.env.DATA_WRAP_KEY; else process.env.DATA_WRAP_KEY = prior;
    if (priorBase === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = priorBase;
    db.close();
  }
});
