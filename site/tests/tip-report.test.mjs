import assert from "node:assert/strict";
import test from "node:test";
import { buildReport, currentKey, reportKeys, reportWindow, weekKeyOf } from "@cricket/engine/tip-report.js";

const T0 = Date.parse("2026-12-14T06:00:00Z"); // Monday afternoon in India
let n = 0;
/** A settled 2.00 back, one unit: a win is +1, a loss is -1. */
const pick = (tipster, result, hours, extra = {}) => ({
  id: `${tipster}-${n++}`, tipster_key: tipster, tipster_name: tipster[0].toUpperCase() + tipster.slice(1),
  posted_at: new Date(T0 + hours * 3_600_000).toISOString(), settled_at: new Date(T0 + (hours + 2) * 3_600_000).toISOString(),
  match_key: "IND vs AUS", kind: "prop", player_name: "Kohli", stat: "runs", side: "over", line: 24.5, odds: 2,
  status: result === "W" ? "won" : result === "L" ? "lost" : "push", pnl_u: result === "W" ? 1 : result === "L" ? -1 : 0, ...extra,
});
const seq = (tipster, results, start = 0) => [...results].map((r, i) => pick(tipster, r, start + i * 3));

test("windows are India weeks (Monday to Sunday) and calendar months", () => {
  const w = reportWindow("week", "2026-12-14");
  assert.equal(w.from, "2026-12-13T18:30:00.000Z");
  assert.equal(w.to, "2026-12-20T18:30:00.000Z");
  assert.equal(w.label, "14–20 Dec 2026");
  assert.equal(w.title, "Tipster report: week 51, 14–20 Dec 2026");
  assert.equal(w.prevKey, "2026-12-07");
  assert.equal(w.nextKey, "2026-12-21");
  assert.equal(reportWindow("week", "2026-12-15"), null); // a Tuesday
  const m = reportWindow("month", "2026-11");
  assert.equal(m.from, "2026-10-31T18:30:00.000Z");
  assert.equal(m.to, "2026-11-30T18:30:00.000Z");
  assert.equal(m.label, "November 2026");
  assert.equal(m.prevKey, "2026-10");
  assert.equal(m.nextKey, "2026-12");
  assert.equal(reportWindow("month", "2026-13"), null);
  // a week that spans two months names both
  assert.equal(reportWindow("week", "2026-11-30").label, "30 Nov–6 Dec 2026");
});

test("the week and month an instant belongs to are the India ones", () => {
  assert.equal(weekKeyOf(Date.parse("2026-12-20T18:00:00Z")), "2026-12-14"); // Sunday 23:30 IST
  assert.equal(weekKeyOf(Date.parse("2026-12-20T18:30:00Z")), "2026-12-21"); // Monday 00:00 IST
  assert.equal(currentKey("month", Date.parse("2026-11-30T19:00:00Z")), "2026-12");
  assert.deepEqual(reportKeys("week", "2026-12-01T00:00:00Z", Date.parse("2026-12-20T00:00:00Z")), ["2026-12-14", "2026-12-07", "2026-11-30"]);
});

const tips = [
  ...seq("alpha", "LLLWWWW"),             // 4-3, +1.00, opened 0-3, ends on four wins
  ...seq("beta", "LLLWWWWLW", 1),         // 5-4, +1.00, opened 0-3, ends on a win
  ...seq("gamma", "WWWLLL", 2),           // 3-3, 0.00, ends on three losses
  ...seq("delta", "WL", 3),               // too few picks
  pick("alpha", "W", 1, { status: "open", pnl_u: null }),
  pick("alpha", "W", -30),                // before the window: ignored
];
const prev = seq("alpha", "WW", -200);

test("totals, ranking and the form of each tipster (hand-counted)", () => {
  const r = buildReport({ kind: "week", key: "2026-12-14", tips, prev, now: Date.parse("2026-12-19T00:00:00Z") });
  assert.equal(r.live, true);
  assert.deepEqual([r.totals.won, r.totals.lost, r.totals.push, r.totals.settled], [13, 11, 0, 24]);
  assert.equal(r.totals.units, 2);
  assert.equal(r.totals.strike, 13 / 24);
  assert.equal(r.openCount, 1);
  assert.equal(r.openPicks.length, 1);
  assert.equal(r.openPicks[0].status, "open");
  assert.equal(r.openPicks[0].units, null);
  assert.equal(r.openPicks[0].match, "IND vs AUS");
  assert.deepEqual(r.tipsters.map((s) => s.key), ["beta", "alpha", "gamma", "delta"]); // beta and alpha tie on units; beta settled more
  const [beta, alpha, gamma, delta] = r.tipsters;
  assert.equal(alpha.units, 1);
  assert.equal(alpha.strike, 4 / 7);
  assert.equal(alpha.form.key, "streak");
  assert.equal(alpha.end.n, 4);
  assert.equal(alpha.vsPrev, -1); // +1.00 this week against +2.00 before
  assert.equal(beta.form.key, "slow-start");
  assert.equal(beta.open.n, 3);
  assert.match(beta.story, /Lost the first 3, then went 5-1 to turn it around/);
  assert.equal(gamma.form.key, "cold");
  assert.equal(gamma.end.n, 3);
  assert.equal(delta.form.key, "thin");
  assert.equal(r.leader, "beta");
  assert.equal(r.laggard, "gamma"); // delta has too few picks to be named
  assert.equal(r.hottest, "alpha");
  assert.equal(r.coldest, "gamma");
  assert.equal(r.picks.length, 24);
  assert.equal(r.picks[0].title, "Kohli over 24.5 runs");
  assert.equal(r.timeline.length, 7);
  assert.equal(r.timeline.reduce((n, d) => n + d.picks, 0), 24);
  assert.equal(r.timeline.at(-1).future, true); // the Sunday row is ahead of the supplied Friday clock
  assert.ok(r.keyPoints.some((k) => /Beta led at \+1\.00u from 9 picks/.test(k)));
  assert.ok(r.paragraphs[0].startsWith("So far this week, 4 tipsters had 24 picks settled: 13-11, a 54.2% strike rate, for +2.00u"));
});

test("report picks retain a public post note and each window has its own article content", () => {
  const withNote = pick("alpha", "W", 0, { text: "Kohli over 24.5 runs. He is opening today" });
  const week = buildReport({ kind: "week", key: "2026-12-14", tips: [withNote], now: Date.parse("2026-12-21T00:00:00Z") });
  const month = buildReport({ kind: "month", key: "2026-12", tips: [withNote], now: Date.parse("2027-01-01T00:00:00Z") });
  assert.match(week.picks[0].note, /He is opening today/);
  assert.equal(week.label, "14–20 Dec 2026");
  assert.equal(month.label, "December 2026");
  assert.notEqual(week.standfirst, month.standfirst);
});

test("article selections cover more tipsters and label result grades separately from closed positions", () => {
  const rows = [
    pick("alpha", "W", 0, { result_value: 31, pnl_u: 1.2 }),
    pick("beta", "L", 3, { result_value: null, pnl_u: -2.5, match_key: "ENG vs NZ" }),
    pick("gamma", "W", 6, { result_value: 40, pnl_u: 3, match_key: "SA vs AUS" }),
    pick("delta", "L", 9, { result_value: 11, pnl_u: -1, match_key: "PAK vs SL" }),
  ];
  const r = buildReport({ kind: "week", key: "2026-12-14", tips: rows, now: Date.parse("2026-12-21T00:00:00Z") });
  assert.equal(r.totals.units, 0.7);
  assert.equal(r.picks.find((p) => p.tipsterKey === "beta").grading, "position");
  assert.equal(r.picks.find((p) => p.tipsterKey === "alpha").grading, "result");
  assert.deepEqual(new Set(r.featured.map((p) => p.tipsterKey)), new Set(["alpha", "beta", "gamma", "delta"]));
  assert.equal(r.featured.length, 4);
});

test("a push is not a win or a loss and breaks no run", () => {
  const r = buildReport({ kind: "week", key: "2026-12-14", tips: seq("alpha", "WWPWL"), now: Date.parse("2026-12-21T00:00:00Z") });
  const a = r.tipsters[0];
  assert.deepEqual([a.won, a.lost, a.push, a.settled], [3, 1, 1, 5]);
  assert.equal(a.bestWin, 3);
  assert.equal(a.strike, 3 / 4);
  assert.equal(a.units, 2);
  assert.equal(r.live, false);
});

test("lay picks stake their liability in the return on units", () => {
  const lay = pick("alpha", "L", 0, { action: "lay", units: 4, odds: 1.5, pnl_u: -4 });
  const back = pick("alpha", "W", 3);
  const r = buildReport({ kind: "week", key: "2026-12-14", tips: [lay, back], now: Date.parse("2026-12-21T00:00:00Z") });
  assert.equal(r.totals.staked, 5);
  assert.equal(r.totals.units, -3);
  assert.equal(r.totals.roi, -3 / 5);
});

test("an empty window says so; a month adds the week-by-week table", () => {
  const live = buildReport({ kind: "week", key: "2026-12-14", tips: [], now: Date.parse("2026-12-15T00:00:00Z") });
  assert.match(live.paragraphs[0], /No tips have been settled yet this week/);
  assert.equal(live.tipsters.length, 0);
  const month = buildReport({ kind: "month", key: "2026-12", tips: seq("alpha", "WLW"), now: Date.parse("2027-01-02T00:00:00Z") });
  assert.equal(month.weekly[0].weeks.length, 5); // seven-day blocks from the 1st: 1-7, 8-14, 15-21, 22-28, 29-31
  assert.equal(month.weekly[0].weeks.reduce((n, x) => n + x.picks, 0), 3);
  assert.equal(month.tipsters[0].profitableWeeks, 1);
  assert.equal(buildReport({ kind: "week", key: "nope" }), null);
});
