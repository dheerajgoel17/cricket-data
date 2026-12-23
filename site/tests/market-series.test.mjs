import test from "node:test";
import assert from "node:assert/strict";
import { shapeSeries, sideSeries, favIndex, favRun, offeredNow, selectionRun, sessionShown, thin, withNow } from "@cricket/engine/market-series.js";
import handler, { queryFor } from "../api/market.js";

const row = (at, o = {}) => ({ at, home: "Italy", away: "Namibia", fav_abbr: "NAM", fav_name: "Namibia", back: null, lay: null, session_a: null, session_b: null, session_overs: null, lambi_a: null, lambi_b: null, lambi_overs: null, runs: 10, wkts: 0, overs: 2.1, cur_inn: 1, ...o });

test("match odds are a point per change, oldest first, and a repeat adds nothing", () => {
  const s = shapeSeries([row("2026-12-06T09:02:00Z", { back: 1.46, lay: 1.48 }), row("2026-12-06T09:00:00Z", { back: 1.48, lay: 1.5 }), row("2026-12-06T09:03:00Z", { back: 1.46, lay: 1.48 })]);
  assert.deepEqual(s.match.map((p) => [p.back, p.lay]), [[1.48, 1.5], [1.46, 1.48]]);
  assert.equal(s.fav.abbr, "NAM");
  assert.equal(s.asOf, "2026-12-06T09:03:00.000Z");
});

test("each session and run line is its own group by overs, with the two figures as the source gives them", () => {
  const s = shapeSeries([
    row("2026-12-06T09:00:00Z", { session_a: "52", session_b: "53", session_overs: "6", lambi_a: "341", lambi_b: "343", lambi_overs: "50" }),
    row("2026-12-06T09:01:00Z", { session_a: "53", session_b: "54", session_overs: "6", lambi_a: "341", lambi_b: "343", lambi_overs: "50" }),
    row("2026-12-06T09:01:00Z", { session_a: "88", session_b: "89", session_overs: "10" }),
  ]);
  assert.deepEqual(s.session.map((g) => [g.overs, g.points.length]), [["6", 2], ["10", 1]]);
  assert.deepEqual(s.lambi.map((g) => [g.overs, g.points.length, g.points[0].a, g.points[0].b]), [["50", 1, 341, 343]], "an unchanged run line is not repeated");
  assert.deepEqual(shapeSeries([]), { asOf: null, fav: null, match: [], session: [], lambi: [] });
});

test("thinning keeps the first and last point and never more than the cap", () => {
  const list = Array.from({ length: 1000 }, (_, i) => i);
  const out = thin(list, 240);
  assert.equal(out.length, 240);
  assert.deepEqual([out[0], out.at(-1)], [0, 999]);
  assert.equal(thin([1, 2, 3], 240).length, 3);
});

test("the route asks for the pair of sides within 12 hours of the start, and nothing without them", () => {
  const q = queryFor({ a: "Italy", b: "Namibia", start: "2026-12-06T07:00:00Z" });
  assert.match(q, /^market_log\?select=/);
  assert.match(q, /pair=eq\.italy%7Cnamibia/);
  assert.match(q, /kickoff=gte\.2026-12-05T19%3A00%3A00\.000Z/);
  assert.equal(queryFor({ a: "Italy", b: "", start: "2026-12-06T07:00:00Z" }), null);
  assert.equal(queryFor({ a: "Italy", b: "Namibia", start: "soon" }), null);
});

const res = () => { const r = { headers: {}, setHeader(k, v) { r.headers[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; };

test("the route serves the series, an empty one when the database is not set, and a 400 for a bad request", async () => {
  const saved = { ...process.env }, real = globalThis.fetch;
  try {
    delete process.env.DATA_WRAP_KEY;
    process.env.SUPABASE_URL = "https://db.test"; process.env.SUPABASE_ANON_KEY = "anon";
    globalThis.fetch = async (url) => { assert.match(String(url), /^https:\/\/db\.test\/rest\/v1\/market_log\?/); return { ok: true, json: async () => [row("2026-12-06T09:00:00Z", { back: 1.48, lay: 1.5 })] }; };
    const ok = res();
    await handler({ method: "GET", query: { a: "Italy", b: "Namibia", start: "2026-12-06T07:00:00Z" } }, ok);
    assert.equal(ok.code, 200);
    assert.equal(ok.body.match.length, 1);
    assert.match(ok.headers["Cache-Control"], /s-maxage=15/);
    delete process.env.SUPABASE_URL;
    const none = res();
    await handler({ method: "GET", query: { a: "Italy", b: "Namibia", start: "2026-12-06T07:00:00Z" } }, none);
    assert.deepEqual([none.code, none.body.match], [200, []]);
    const bad = res();
    await handler({ method: "GET", query: { a: "Italy" } }, bad);
    assert.equal(bad.code, 400);
    process.env.SUPABASE_URL = "https://db.test";
    globalThis.fetch = async () => ({ ok: false, status: 500 });
    const down = res();
    await handler({ method: "GET", query: { a: "Italy", b: "Namibia", start: "2026-12-06T07:00:00Z" } }, down);
    assert.equal(down.code, 502);
  } finally { globalThis.fetch = real; process.env = saved; }
});

const teams = [{ name: "Italy", abbr: "ITA" }, { name: "Namibia", abbr: "NAM" }];

test("the favourite label is told to a side by abbr or name, and only when it is clear", () => {
  assert.deepEqual([favIndex("NAM", teams), favIndex("italy", teams), favIndex("Namibia", teams), favIndex("", teams)], [1, 0, 1, -1]);
  assert.equal(favIndex("IN", [{ name: "India", abbr: "IND" }, { name: "Indonesia", abbr: "INA" }]), -1, "a prefix that fits both sides is not a match");
  assert.equal(favIndex("IND", [{ name: "India", abbr: "IND" }, { name: "Indonesia", abbr: "INA" }]), 0);
});

test("the other side's back is the favourite's lay turned over, and its lay is the favourite's back turned over", () => {
  // fav back 1.48 / lay 1.50 -> other back 1.50 / 0.50 = 3.00, other lay 1.48 / 0.48 = 3.0833 -> 3.08
  const s = sideSeries([{ t: 1, back: 1.48, lay: 1.5, fav: "NAM" }, { t: 2, back: 1.2, lay: 1.25, fav: "NAM" }], teams);
  assert.deepEqual(s.b, [{ t: 1, back: 1.48, lay: 1.5 }, { t: 2, back: 1.2, lay: 1.25 }]);
  assert.deepEqual(s.a, [{ t: 1, back: 3, lay: 3.08 }, { t: 2, back: 5, lay: 6 }]);
});

test("a favourite that changes sides is followed, and an unclear favourite gives nothing", () => {
  const s = sideSeries([{ t: 1, back: 1.9, lay: 1.92, fav: "ITA" }, { t: 2, back: 1.8, lay: 1.82, fav: "NAM" }], teams);
  assert.deepEqual([s.a.length, s.b.length], [2, 2]);
  assert.deepEqual(s.a[0], { t: 1, back: 1.9, lay: 1.92 });
  assert.deepEqual(s.b[1], { t: 2, back: 1.8, lay: 1.82 });
  assert.equal(sideSeries([{ t: 1, back: 1.9, lay: 1.92, fav: "???" }], teams), null);
  assert.equal(sideSeries([], teams), null);
});

// the live match carries names only, and the source labels South Africa "SA": the graph once drew its price as Bangladesh's
const named = [{ name: "South Africa" }, { name: "Bangladesh" }];

test("a Test board never works out the other side", () => {
  assert.equal(sideSeries([{ t: 1, back: 1.8, lay: 1.82, fav: "NAM" }], teams, "Test"), null);
  assert.equal(sideSeries([{ t: 1, back: 1.8, lay: 1.82, fav: "NAM" }], teams, "FC"), null);
});

test("favRun keeps only the current favourite's stretch", () => {
  const run = favRun([
    { t: 1, back: 2.5, fav: "ITA" },
    { t: 2, back: 1.9, fav: "NAM" },
    { t: 3, back: 1.8, fav: "NAM" },
  ], teams);
  assert.equal(run.name, "NAM");
  assert.deepEqual(run.points.map((p) => [p.t, p.back]), [[2, 1.9], [3, 1.8]]);
});

test("selectionRun returns only stretches when that selection was the favourite", () => {
  const pts = [
    { t: 1, back: 2.6, fav: "Draw" },
    { t: 2, back: 1.8, fav: "NAM" },
    { t: 3, back: 18, fav: "ITA" },
    { t: 4, back: 20, fav: "ITA" },
    { t: 5, back: 1.75, fav: "NAM" },
  ];
  assert.deepEqual(selectionRun(pts, teams, 0).map((p) => [p.t, p.back]), [[3, 18], [4, 20]]);
  assert.deepEqual(selectionRun(pts, teams, 1).map((p) => [p.t, p.back]), [[2, 1.8], [5, 1.75]]);
  assert.deepEqual(selectionRun(pts, teams, "draw").map((p) => [p.t, p.back]), [[1, 2.6]]);
  assert.deepEqual(selectionRun([{ t: 1, back: 1.5, fav: "???" }], teams, 0), []);
});

test("a short label never hands one side's price to the other", () => {
  const sa = { home: "South Africa", away: "Bangladesh" };
  const s = shapeSeries([row("2026-12-07T12:00:00Z", { ...sa, fav_abbr: "BAN", fav_name: "Bangladesh", back: 1.9, lay: 1.92 }), row("2026-12-07T18:01:00Z", { ...sa, fav_abbr: "SA", fav_name: "South Africa", back: 1.53, lay: 1.54 })]);
  const both = sideSeries(s.match, named);
  assert.deepEqual(both.a.at(-1), { t: Date.parse("2026-12-07T18:01:00Z"), back: 1.53, lay: 1.54 });
  assert.deepEqual(both.b.at(-1), { t: Date.parse("2026-12-07T18:01:00Z"), back: 2.85, lay: 2.89 });
  assert.equal(favIndex("SA", named), 0);
  assert.equal(sideSeries([{ t: 1, back: 1.9, lay: 1.92, fav: "BAN" }, { t: 2, back: 1.5, lay: 1.52, fav: "???" }], named).b.length, 1, "an unreadable label is left out");
});

const sessions = (inn, ...overs) => overs.map((o) => row(`2026-12-07T1${inn}:${String(o).padStart(2, "0")}:00Z`, { session_a: "50", session_b: "51", session_overs: String(o), cur_inn: inn, overs: o - 4 }));
const order = (s) => s.session.map((g) => `${g.inn}:${g.overs}`);

test("the session on now leads, the ones to come follow, and a finished one goes last", () => {
  const first = [...sessions(1, 10, 15, 20)];
  assert.deepEqual(order(shapeSeries([...first, row("2026-12-07T11:30:00Z", { cur_inn: 1, overs: 10 })])), ["1:15", "1:20", "1:10"]);
  assert.deepEqual(order(shapeSeries([...first, ...sessions(2, 10, 15), row("2026-12-07T12:30:00Z", { cur_inn: 2, overs: 10.2 })])), ["2:15", "1:10", "1:15", "1:20", "2:10"]);
});

test("a live match's own prices end the graphs, and a newly offered session leads", () => {
  const data = shapeSeries([row("2026-12-07T18:00:00Z", { home: "South Africa", away: "Bangladesh", fav_name: "South Africa", back: 1.62, lay: 1.63, session_a: "150", session_b: "151", session_overs: "30", cur_inn: 2, overs: 28 })]);
  const match = { status: "live", teams: named, innings: [{ n: 2, runs: 150, wkts: 4, overs: 32 }], markets: { fav: { abbr: "SA", name: "South Africa" }, match: { back: 1.6, lay: 1.61 }, session: { a: "165", b: "166" }, session_overs: "35" } };
  const out = withNow(data, match, Date.parse("2026-12-07T18:02:00Z"));
  assert.deepEqual([out.match.at(-1).back, out.match.at(-1).t], [1.6, Date.parse("2026-12-07T18:02:00Z")]);
  assert.deepEqual(order(out), ["2:35", "2:30"]);
  assert.equal(withNow(data, { ...match, status: "final" }, 0), data);
  assert.deepEqual(withNow(data, { ...match, markets: { ...match.markets, session: { a: "0", b: "0" } } }, 0).session[0].points.length, 1, "0 is not on offer");
});

test("a short form that could be either side is never guessed", () => {
  const pair = [{ name: "Samoa" }, { name: "South Africa" }];
  assert.equal(favIndex("SA", pair), -1);
  assert.equal(favIndex("South Africa", pair), 1);
  assert.equal(favIndex("UAE", [{ name: "United Arab Emirates" }, { name: "Canada" }]), 0);
  assert.equal(favIndex("Boland", [{ name: "Rocks" }, { name: "Dolphins" }]), 0, "an alias of the same side");
});

test("a session line the page saw on offer stays ten minutes after it goes off, with no new history read", () => {
  const t = Date.parse("2026-12-11T07:00:00Z"), min = 60e3;
  const on = { session: { a: "52", b: "53" }, session_overs: "6" }, off = { session: { a: "0", b: "0" }, session_overs: "6" };
  const groups = [{ overs: "6", points: [{ t: t - 30 * min }] }]; // the history as read when the page opened
  let seen = offeredNow(null, on, t - 2 * min);
  seen = offeredNow(seen, off, t);
  assert.deepEqual([seen.t, seen.on], [t, false]);
  seen = offeredNow(seen, off, t + 4 * min);
  assert.equal(seen.t, t, "staying off does not renew it");
  assert.ok(sessionShown(off, groups, t + 9 * min, undefined, seen).session);
  assert.equal(sessionShown(off, groups, t + 11 * min, undefined, seen).session, null);
  assert.equal(sessionShown(off, groups, t, undefined, offeredNow(null, off, t)).session, null, "never seen on offer: the history decides");
  assert.equal(offeredNow(seen, { session: { a: "0", b: "0" }, session_overs: "10" }, t + min), seen, "another over window is not this one");
});

test("oddsMove: the favourite's price from the first logged to now, following a favourite that changed sides", async () => {
  const { briefSeries, oddsMove } = await import("@cricket/engine/market-series.js");
  const teams = [{ name: "India" }, { name: "Sri Lanka" }], pt = (t, back, lay, fav) => ({ t, back, lay, fav });
  const match = (back, lay, name, fmt = "T20") => ({ status: "live", fmt, teams, innings: [], markets: { match: { back, lay }, fav: { name } } });
  const series = (...m) => ({ asOf: null, fav: null, match: m, session: [{}], lambi: [{}] });
  assert.deepEqual(oddsMove(series(pt(1, 1.8, 1.82, "India")), match(1.5, 1.52, "India")), { name: "India", from: 1.8, to: 1.5 });
  // India laid at 1.5 is Sri Lanka backed at 1.5 / 0.5 = 3
  assert.deepEqual(oddsMove(series(pt(1, 1.48, 1.5, "India")), match(1.6, 1.62, "Sri Lanka")), { name: "Sri Lanka", from: 3, to: 1.6 });
  assert.equal(oddsMove(series(pt(1, 1.5, 1.52, "India")), match(1.5, 1.52, "India")), null); // has not moved
  assert.equal(oddsMove(null, match(1.5, 1.52, "India")), null); // nothing logged before now
  assert.equal(oddsMove(series(pt(1, 1.48, 1.5, "India")), match(1.6, 1.62, "Sri Lanka", "Test")), null); // a draw is possible: Sri Lanka's first price is not known
  assert.deepEqual(briefSeries(series(pt(1, 2, 3), pt(2, 2, 3), pt(3, 4, 5))), { asOf: null, fav: null, match: [pt(1, 2, 3), pt(3, 4, 5)], session: [], lambi: [] });
});
