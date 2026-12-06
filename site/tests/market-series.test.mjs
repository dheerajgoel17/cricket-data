import test from "node:test";
import assert from "node:assert/strict";
import { shapeSeries, sideSeries, favIndex, thin } from "@cricket/engine/market-series.js";
import handler, { queryFor } from "../api/market.js";

const row = (at, o = {}) => ({ at, fav_abbr: "NAM", fav_name: "Namibia", back: null, lay: null, session_a: null, session_b: null, session_overs: null, lambi_a: null, lambi_b: null, lambi_overs: null, runs: 10, wkts: 0, overs: 2.1, cur_inn: 1, ...o });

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
