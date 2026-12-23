import test from "node:test";
import assert from "node:assert/strict";
import { loadFixture, sum } from "./helpers.mjs";
import { runPlan } from "@cricket/engine/plan.js";
import { playerReport } from "@cricket/engine/props.js";
import { howOutProfile } from "@cricket/engine/how-out.js";
import { teamForm, teamRecord } from "@cricket/engine/form.js";
import { MATCH_MARKETS, dayReport, dayValues, marketReport, oversScore, selectMatches, teamFowReport, teamOversReport, teamTotalReport, topBatters } from "@cricket/engine/markets.js";

const BROOK_F6 = [0, 2, 1, 0, 0, 3, 1, 0, 2, 0];

test("player report: hit rate over 0.5 sixes, split by format (T20 never feeds ODI)", async () => {
  const { store, idx } = await loadFixture();
  const brook = idx("HC Brook");
  const t20 = await playerReport(store, brook, { stat: "sixes", line: 0.5, fmt: 0, filters: { full: true } });
  assert.equal(t20.n, 10);
  assert.equal(t20.summary.over, 5);
  assert.equal(t20.summary.fairOver, 2);
  const odi = await playerReport(store, brook, { stat: "sixes", line: 0.5, fmt: 1, filters: {} });
  assert.equal(odi.n, 4);
  assert.equal(odi.summary.over, 4); // ODI: one six every game
  assert.equal(odi.summary.fairOver, 1);
  // the short rain-hit T20 still counts for player props when `full` is off
  const all = await playerReport(store, brook, { stat: "sixes", line: 0.5, fmt: 0, filters: {} });
  assert.equal(all.n, 11);
});

test("player report how-out: kinds from bat.k; chart entries carry k; scraped k=-1 is not recorded", async () => {
  const { store, idx } = await loadFixture();
  const r = await playerReport(store, idx("HC Brook"), { stat: "runs", fmt: 0, filters: { full: true } });
  assert.equal(r.howOut.n, r.n);
  assert.equal(r.howOut.unknown, 0);
  assert.ok(r.howOut.buckets.every((b) => b.key !== "not recorded"));
  assert.ok(r.chart.entries.some((e) => e.value != null && e.k != null));
  const scraped = howOutProfile([{ k: -1 }, { k: -1 }]);
  assert.equal(scraped.unknown, 2);
});

test("filters: away, batting first, position and last N", async () => {
  const { store, idx, exp } = await loadFixture();
  const brook = idx("HC Brook");
  const run = (filters) => playerReport(store, brook, { stat: "sixes", line: 0.5, fmt: 0, filters: { full: true, ...filters } });
  const away = await run({ venueType: "away" });
  const awayIdx = exp.t20.map((m, i) => (m.away ? i : -1)).filter((i) => i >= 0);
  assert.equal(away.n, awayIdx.length);
  assert.equal(away.summary.over, awayIdx.filter((i) => BROOK_F6[i] > 0).length);
  const first = await run({ innings: "first" });
  const firstIdx = exp.t20.map((m, i) => (m.alpha_first ? i : -1)).filter((i) => i >= 0);
  assert.equal(first.n, firstIdx.length);
  const opener = await run({ pos: [1, 1] });
  assert.equal(opener.n, exp.t20.filter((m) => m.brook_pos === 1).length);
  const last3 = await run({ lastN: 3 });
  assert.equal(last3.n, 3);
  assert.deepEqual(last3.last.map((r) => r.value).reverse(), BROOK_F6.slice(-3));
});

test("splits by venue type partition the sample", async () => {
  const { store, idx } = await loadFixture();
  const r = await playerReport(store, idx("HC Brook"), { stat: "runs", line: 24.5, fmt: 0, filters: {}, splits: ["venue_type", "innings", "position"] });
  assert.equal(sum(r.splits.venue_type.map((x) => x.n)), r.n);
  assert.equal(sum(r.splits.innings.map((x) => x.n)), r.n);
  assert.equal(sum(r.splits.position.map((x) => x.n)), r.n);
});

test("team markets use only valid matches and the team batting first", async () => {
  const { store, exp } = await loadFixture();
  const alpha = store.teams.findIndex((t) => t.n === "Alpha");
  const ms = selectMatches(store, { fmt: 0, team: alpha });
  assert.equal(ms.length, 10, "the 5-over game is void and must be left out");
  const sixes = marketReport(store, ms, "match_sixes", 4.5);
  assert.deepEqual(sixes.values.sort((a, b) => a - b), exp.t20.map((m) => m.sixes).sort((a, b) => a - b));
  assert.equal(sixes.summary.over, exp.t20.filter((m) => m.sixes > 4.5).length);
  const first = selectMatches(store, { fmt: 0, team: alpha, teamFirst: true });
  assert.equal(first.length, exp.t20.filter((m) => m.alpha_first).length);
  const tot = marketReport(store, first, "team_runs");
  assert.deepEqual(tot.values.sort((a, b) => a - b), exp.t20.filter((m) => m.alpha_first).map((m) => m.alpha_runs).sort((a, b) => a - b));
  const fifties = marketReport(store, ms, "match_50s");
  assert.equal(sum(fifties.values), sum(exp.t20.map((m) => m.n50)));
  const thirties = marketReport(store, ms, "match_30s");
  assert.equal(sum(thirties.values), sum(exp.t20.map((m) => m.n30)));
  assert.deepEqual(marketReport(store, ms, "top_score").values, exp.t20.map((m) => m.top));
  assert.ok(Object.keys(MATCH_MARKETS).includes("highest_over"));
});

test("a team's 2nd innings is not its match total (hand-computed)", () => {
  const row = (team, runs) => { const a = Array(16).fill(0); a[0] = team; a[1] = runs; return a; };
  const store = { M: { inn: [[row(0, 360), row(1, 200), row(0, 250), row(1, 100)], [row(0, 400), row(1, 150)]] } };
  assert.deepEqual(teamTotalReport(store, [0, 1], 0, "team_total_runs").values, [610, 400], "both of team 0's innings, then the one-innings match");
  assert.deepEqual(teamTotalReport(store, [0, 1], 0, "team_total_runs", null, 1).values, [360, 400]);
  assert.deepEqual(teamTotalReport(store, [0, 1], 0, "team_total_runs", null, 2).values, [250], "the match where they only batted once is left out, not scored as 0");
  assert.equal(teamTotalReport(store, [0], 0, "team_total_runs", 500.5).summary.over, 1, "610 over 500.5");
  assert.equal(teamTotalReport(store, [0], 0, "team_total_runs", 500.5, 2).summary.over, 0, "250 is under 500.5");
});

test("session runs after n overs: the tape, all-out before n, rain incomplete (hand-computed)", () => {
  const inn = (runs, wkts) => { const a = Array(19).fill(0); a[1] = runs; a[2] = wkts; return a; };
  assert.equal(oversScore([10, 22, 31, 40, 48, 55], inn(150, 4), 6), 55);
  assert.equal(oversScore([10, 22, 31, 40, 48, 55], inn(150, 4), 1), 10, "first over is the first checkpoint");
  assert.equal(oversScore([10, 22, 31, 40, 48, 55], inn(80, 10), 10), 80, "all out before 10 overs: the innings total stands");
  assert.equal(oversScore([10, 22, 31, 40], inn(40, 3), 10), null, "rain after 4 overs is unknown, not zero");
  assert.equal(oversScore([10, 22], inn(45, 10), 10), 45, "all out after 2 overs with a tape: innings total for the 10-over market");
  assert.equal(oversScore([], inn(402, 10), 1), null, "empty tape: never the full innings as 1st over");
  assert.equal(oversScore(undefined, inn(402, 10), 1), null, "missing tape: same");
  const store = { M: { inn: [[inn(150, 4)]], ov: [[[10, 22, 31, 40, 48, 55]]] } };
  store.M.inn[0][0][0] = 0;
  assert.deepEqual(teamOversReport(store, [0], 0, 6).values, [55]);
  assert.equal(teamOversReport(store, [0], 0, 10).n, 0, "never reached 10 and not all out: left out");
});

test("match fancy: boundaries, first-innings score and a team's own innings", async () => {
  const { store, exp } = await loadFixture();
  const alpha = store.teams.findIndex((t) => t.n === "Alpha");
  const ms = selectMatches(store, { fmt: 0, team: alpha });
  const byId = exp.t20;
  assert.deepEqual(marketReport(store, ms, "match_boundaries").values, byId.map((m) => m.fours + m.sixes));
  assert.deepEqual(marketReport(store, ms, "first_innings_runs").values, byId.map((m) => (m.alpha_first ? m.alpha_runs : m.beta_runs)));
  const own = teamTotalReport(store, ms, alpha, "team_total_runs", 30.5);
  assert.deepEqual(own.values, byId.map((m) => m.alpha_runs), "the team's runs whether it batted first or second");
  assert.equal(own.summary.over, byId.filter((m) => m.alpha_runs > 30.5).length);
  const sixes = teamTotalReport(store, ms, alpha, "team_total_sixes").values, all = marketReport(store, ms, "match_sixes").values;
  assert.ok(sixes.every((v, i) => v <= all[i]), "a team's sixes never exceed the match's");
});

test("the new card markets have their own history values (not undefined getters)", async () => {
  const { store } = await loadFixture();
  const ms = selectMatches(store, { fmt: 0 });
  assert.deepEqual(marketReport(store, ms, "max_balls").values, [99, 99, 98, 98, 98, 106, 98, 98, 98, 98]);
  assert.deepEqual(marketReport(store, ms, "match_overs").values, Array(10).fill(40));
  assert.deepEqual(marketReport(store, ms, "match_maidens").values, [32, 32, 28, 30, 31, 33, 28, 27, 31, 30]);
  assert.deepEqual(marketReport(store, ms, "max_pship").values, [30, 35, 52, 40, 33, 30, 61, 70, 44, 30]);
  assert.deepEqual(marketReport(store, ms, "match_bowl_100s").values, Array(10).fill(0));
  assert.deepEqual(marketReport(store, ms, "match_bat_50balls").values, Array(10).fill(2));
});

test("fow1 is a side's own first-innings fall, and a wicketless innings counts its total", () => {
  const row = (team, runs, wkts) => { const a = Array(24).fill(0); a[0] = team; a[1] = runs; a[2] = wkts; return a; };
  const store = { M: { inn: [[row(0, 120, 0), row(1, 80, 2)], [row(0, 50, 3), row(1, 0, 0)]], fow: [[[], [14, 80]], [[7], []]] } };
  assert.deepEqual(teamFowReport(store, [0, 1], 0).values, [120, 7]);
  assert.deepEqual(teamFowReport(store, [0, 1], 1).values, [14, 0]);
  // a side that has not batted is left out; missing falls while wickets fell are not read as 0
  assert.equal(teamFowReport({ M: { inn: [[row(0, 100, 4)]], fow: [[]] } }, [0], 1).n, 0);
  assert.equal(teamFowReport({ M: { inn: [[row(0, 100, 4)]], fow: [[]] } }, [0], 0).n, 0);
});

test("team form: last results in one format, oldest first", async () => {
  const { store } = await loadFixture();
  const alpha = store.teams.findIndex((t) => t.n === "Alpha"), beta = store.teams.findIndex((t) => t.n === "Beta");
  const a = teamForm(store, alpha, 0, 5), b = teamForm(store, beta, 0, 5);
  assert.equal(a.length, 5);
  assert.deepEqual(a.map((x) => x.result), ["W", "W", "W", "W", "W"], "the fixture's Alpha wins every game");
  assert.deepEqual(b.map((x) => x.result), ["L", "L", "L", "L", "L"]);
  assert.deepEqual(a.map((x) => x.date), [...a.map((x) => x.date)].sort(), "oldest to newest");
  assert.ok(a.every((x) => x.opp === beta) && b.every((x) => x.opp === alpha));
  assert.ok(a.every((x) => /^\d+\/\d+/.test(x.own) && /^\d+\/\d+/.test(x.theirs)), "scores come from the innings");
  assert.equal(teamForm(store, alpha, 0, 3).length, 3, "closed headline is last 3");
  assert.deepEqual(teamForm(store, alpha, 3, 5), [], "no Hundred matches, and formats are never mixed");
});

test("team record: wins split by batting first and chasing, totals only from full games, one format", () => {
  // team 1: bat first 180 won, bat first 120 lost, chased 150 won, a rain-short 60 batting first won (no total), a no result, and one ODI that must not count
  const inn = (t, r) => [t, r, 5];
  const store = { n: 6, M: { f: [0, 0, 0, 0, 0, 1], a: [1, 1, 2, 1, 1, 1], b: [2, 2, 1, 2, 2, 2], w: [1, 2, 1, 1, -1, 1], r: [0, 0, 0, 0, 2, 0], fi: [1, 1, 2, 1, 1, 1], q: [1, 1, 1, 0, 0, 1], pv: [0, 0, 0, 0, 0, 0],
    d: ["2026-01-01", "2026-01-02", "2026-01-03", "2026-01-04", "2026-01-05", "2026-01-06"], e: [0, 0, 0, 0, 0, 0],
    inn: [[inn(1, 180), inn(2, 160)], [inn(1, 120), inn(2, 121)], [inn(2, 150), inn(1, 151)], [inn(1, 60), inn(2, 50)], [], [inn(1, 300), inn(2, 200)]] } };
  const r = teamRecord(store, 1, 0, 20);
  assert.deepEqual([r.n, r.won, r.lost, r.other, r.winPct], [5, 3, 1, 1, 75]);
  assert.deepEqual(r.first, { n: 3, won: 2, winPct: 66.7 });
  assert.deepEqual(r.chase, { n: 1, won: 1, winPct: 100 });
  assert.deepEqual(r.firsts.map((x) => x.runs), [180, 120]);
  assert.deepEqual([r.firstAvg, r.concededAvg], [150, 150]);
  const none = teamRecord(store, 1, 3, 20);
  assert.deepEqual([none.n, none.winPct, none.firstAvg, none.first.winPct], [0, null, null, null]);
});

test("top batter counts sole vs tied", async () => {
  const { store, exp } = await loadFixture();
  const ms = selectMatches(store, { fmt: 0 });
  const t = topBatters(store, ms, { scope: "match" });
  const brook = t.rows.find((r) => r.name === "HC Brook");
  assert.equal(brook.sole, exp.t20.filter((m) => m.top_name === "brook").length);
});

test("partnership: who gets out first, opening pair", async () => {
  const { store, rz, exp } = await loadFixture();
  const res = await runPlan(store, rz, { kind: "partnership", player: "Brook", player2: "Duckett", opening: true, filters: { format: "T20" } });
  assert.ok(res.ok, res.error);
  const s = res.summary;
  assert.equal(s.n, 11); // ten full games plus the short one: partnerships do not need the game to be valid
  const brookFirst = exp.t20.filter((m) => m.first_out === "brook").length + 1; // + the short game (Brook first)
  const duckFirst = exp.t20.filter((m) => m.first_out === "duckett").length;
  const [x, y] = s.nameA === "HC Brook" ? [s.aOut, s.bOut] : [s.bOut, s.aOut];
  assert.deepEqual([x, y], [brookFirst, duckFirst]);
  assert.equal(s.ended, 11);
  const px = s.nameA === "HC Brook" ? s.fairFirstOutA : s.fairFirstOutB;
  assert.equal(px, Math.round((100 * 11) / brookFirst) / 100);
  assert.ok(res.headline.includes("11 stands"));
  // formats are reported separately and never pooled
  const fm = Object.fromEntries(res.splits.format.map((f) => [f.label, f.n]));
  assert.deepEqual(fm, { T20: 11, ODI: 4 });
});

test("partnership picks the pair's busiest format and explains when there is nothing", async () => {
  const { store, rz } = await loadFixture();
  const auto = await runPlan(store, rz, { kind: "partnership", player: "Brook", player2: "Duckett", opening: true, filters: {} });
  assert.ok(auto.ok && auto.notes.some((n) => n.includes("No format given")));
  assert.equal(auto.summary.n, 11);
  const none = await runPlan(store, rz, { kind: "partnership", player: "Brook", player2: "Kohli", opening: true, filters: { format: "T20" } });
  assert.ok(none.ok);
  assert.equal(none.summary.n, 0);
  assert.ok(none.notes.some((n) => n.includes("never batted for the same team")));
});

test("freshness is reported on every answer", async () => {
  const { store, rz } = await loadFixture();
  const res = await runPlan(store, rz, { kind: "player_prop", player: "Brook", stat: "sixes", line: 0.5, side: "over", filters: { format: "T20" } });
  assert.match(res.freshness, /Newest match in the base data: 2025-04-05/);
  assert.match(res.freshness, /No provisional matches included/);
  assert.equal(res.sample.n, res.summary.n);
  assert.ok(res.filters.some(([k]) => k === "Format"));
});

test("venueIndices finds a ground under every spelling the data holds, and nothing for a different or missing one", async () => {
  const { venueIndices } = await import("@cricket/engine/markets.js");
  const store = { venues: ["Sharjah Cricket Association Stadium", "Sharjah Cricket Stadium", "Sharjah Cricket Stadium, Sharjah", "Dubai International Cricket Stadium", "Sharjah Oval"] };
  assert.deepEqual(venueIndices(store, "Sharjah Cricket Stadium, Sharjah"), [0, 1, 2]);
  assert.deepEqual(venueIndices(store, "Dubai International Cricket Stadium, Dubai"), [3]);
  assert.deepEqual(venueIndices(store, "Nowhere Ground"), []);
  const gc = { venues: ["Metricon Stadium, Carrara", "Heritage Bank Stadium, Carrara", "People First Stadium, Carrara", "Sharjah Oval"] };
  assert.deepEqual(venueIndices(gc, "Carrara Oval, Gold Coast, Queensland"), [0, 1, 2]);
  const uk = { venues: ["The Oval", "Lord's", "Edgbaston", "Shere Bangla National Stadium, Mirpur", "St Lawrence Ground, Canterbury"] };
  for (const [name, i] of [["Kennington Oval, London", 0], ["Lord's Cricket Ground, London", 1], ["Edgbaston Cricket Ground, Birmingham", 2], ["Sher-e-Bangla National Stadium, Mirpur, Dhaka", 3], ["St Lawrence Ground Canterbury, Kent", 4]]) assert.deepEqual(venueIndices(uk, name), [i], name);
  assert.deepEqual(venueIndices(store, ""), []);
  assert.deepEqual(venueIndices(store, undefined), []);
  // renamed grounds, each checked on the web: the schedule's name finds the history's
  const renamed = { venues: ["Sheikh Zayed Stadium, Abu Dhabi", "Wanderers Stadium, Johannesburg", "WACA, Perth", "Old Hararians, Harare", "University Oval, Dunedin", "JB Marks Oval, Potchefstroom", "Senwes Park, Potchefstroom", "Bandra Kurla Complex, Mumbai"] };
  for (const [name, hit] of [["Zayed Cricket Stadium, Abu Dhabi", [0]], ["The Wanderers Stadium, Johannesburg", [1]], ["Western Australia Cricket Association Ground, Perth", [2]], ["Old Hararians Sports Club, Harare", [3]], ["University of Otago Oval, Dunedin", [4]], ["Sedgars Park, Potchefstroom", [5, 6]], ["Sharad Pawar Cricket Academy BKC", [7]]]) assert.deepEqual(venueIndices(renamed, name), hit, name);
});

test("Match Fancy includes a withheld T20 that qualified, not women's matches, and not a totals-only scrape", () => {
  // Zimbabwe men (0) last Base T20 is 6 Sep; Afghanistan men never appear in Base; the Oct Sharjah T20s are scraped.
  const ZIM_M = 0, ZIM_W = 1, AFG_M = 2, IND_W = 3, SA_M = 4;
  const inn = (f4) => [[0, 140, 6, 120, f4, 5, 0, 0, 0, 0, 0, 0, 12, 20, 40]];
  const M = {
    f:  [0, 0, 0, 0],
    g:  [0, 1, 0, 0],
    pv: [0, 0, 1, 1],
    q:  [1, 1, 1, -1],
    d:  ["2026-09-06", "2026-10-20", "2026-10-27", "2026-10-29"],
    a:  [ZIM_M, ZIM_W, AFG_M, AFG_M],
    b:  [SA_M, IND_W, ZIM_M, ZIM_M],
    i:  [1, 1, 1, 1], e: [0, 0, 0, 0], v: [0, 0, 1, 1], fi: [0, 0, 0, -1],
    inn: [inn(12), inn(20), inn(18), []],
    ho: [16, 18, 20, 0], mc: [30, 32, 40, 0],
  };
  const store = { n: 4, M, teams: [{ n: "Zimbabwe", g: 0 }, { n: "Zimbabwe", g: 1 }, { n: "Afghanistan", g: 0 }, { n: "India", g: 1 }, { n: "South Africa", g: 0 }], venues: ["Windhoek", "Sharjah"] };
  const zimMen = selectMatches(store, { fmt: 0, gender: 0, team: ZIM_M, lastN: 20 });
  assert.deepEqual(zimMen, [0, 2], "6 Sep Base + 27 Oct withheld; not the 20 Oct women's game and not the totals-only 29 Oct scrape");
  const afgMen = selectMatches(store, { fmt: 0, gender: 0, team: AFG_M, lastN: 20 });
  assert.deepEqual(afgMen, [2]);
  const sample = [...new Set([...zimMen, ...afgMen])].sort((a, b) => a - b);
  assert.deepEqual(marketReport(store, sample, "match_fours").values, [12, 18]);
  assert.equal(store.M.d[sample[sample.length - 1]], "2026-10-27");
});

test("a day market is that day's runs, both innings, and a match with no row for the day is not a zero", async () => {
  const { store } = await loadFixture();
  store.M.dd = [[[1, 280, 6, 400, 0], [2, 310, 8, 420, 0]], [[1, 350, 10, 480, 0]], []];
  assert.deepEqual(dayValues(store, [0, 1, 2], 1), [280, 350]);
  assert.deepEqual(dayValues(store, [0, 1, 2], 2), [310]);  // match 1 has no day 3, match 2 no day 2: left out, never 0
  const r = dayReport(store, [0, 1], 2);
  assert.equal(r.key, "day_2_runs");
  assert.equal(r.label, "Day 2 runs");
  assert.equal(r.n, 1);
  assert.deepEqual(r.values, [310]);
  assert.equal(marketReport(store, [0, 1], "day_3_runs").n, 0);
  assert.equal(marketReport(store, [0, 1], "day_1_runs").n, 2);
});

test("a session market is that session's runs and never the whole day's", async () => {
  const { store } = await loadFixture();
  store.M.dd = [[[1, 280, 6, 400, 0], [1, 95, 2, 150, 1], [1, 110, 1, 160, 2], [1, 75, 3, 90, 3], [2, 310, 8, 420, 0], [2, 120, 4, 160, 1]],
    [[1, 350, 10, 480, 0], [1, 130, 5, 180, 1]]];
  const first = marketReport(store, [0, 1], "day_1_s1_runs");
  assert.equal(first.key, "day_1_s1_runs");
  assert.equal(first.label, "Day 1 · 1st session");
  assert.deepEqual(first.values, [95, 130]);          // the day row is not summed in
  assert.deepEqual(marketReport(store, [0, 1], "day_1_s2_runs").values, [110]);
  assert.deepEqual(dayValues(store, [0, 1], 1), [280, 350]);  // whole day = its own row only
  assert.equal(marketReport(store, [0, 1], "day_3_s1_runs").n, 0);
});
