import test from "node:test";
import assert from "node:assert/strict";
import {
  relinkByName, ballKind, ballsToOvers, dropOutOfOrderBalls, expectsNextBall, sanitizeFalls, bookFixtures, cardFetchList, clockStartedMs, formatBall, formatOf, legalBalls, buildMatch, ensureOverNumbers, gapShown, mergeBoardLive, mergeOversTape, mergeSchedule, matchSquads, mergeMatchSquads, notInXI, onNow, ongoingOverBalls, playerFixtureAt, playingXI, cardPageUrl, detailsPageUrl, fixtureInBooks, hasCard, isResultLine, isSessionLine, isTossComplete, fancyStanding, fancyState, fixturePlayerTeam, lineNotIn, linePlayerTeam, lineStanding, lineVerdict, liveBlurb, liveBoard, liveCard, liveForFixture, liveMarket, livePlayer, liveState, liveStat, lineBelongs,
  matchWindow, namesMatch, nextTestDayLine, nextTestDayStart, oversToBalls, parseDetailsPage, parseFixtureCsv, parseIvForm, parseIvH2h, parseMatchPage, parseOvers, parsePackedSide, parseSchedule, parseCardPage, parseCardRows, parseScore, pricedLive, scoreLabel, fixtureSideScore, fixtureScoreTitle, sessionBadge, sessionLabel, sessionMeta, settleLines, strikeRate, teamKey, teamScore, TEST_WINDOW_MS, unlistedRows, wantsCard, notBeforeStart, maxPlayMs, closeOverdue, isPastMaxLength, liveOnHome,
} from "@cricket/engine/live.js";
import { sameFixture } from "@cricket/engine/lines.js";
import { sourceMatchKey, sameSourceMatchId } from "@cricket/engine/util.js";

import { identityIndex } from "@cricket/engine/identity.js";
import { sourceKey } from "./source-shapes.mjs";

function pageHtml(payload) {
  return `<script id="app-root-state">${JSON.stringify(payload).replace(/"/g, "&q;")}</script>`;
}

// the keys the source writes now (`getFixture|{"type":…}`, `getSV3?key=…`, `getSC4?key=…`), from the stored captures
const FIXTURE = sourceKey("schedule", "/fixture/getFixture");
const LIVE = sourceKey("match", "/v3/getSV3");
const CARD = sourceKey("scorecard", "/v3/getSC4");
const MAP = "https://src.test/mapping/getHomeMapData";

/** NZ v India T20I, second innings. The schedule page (cached ~5 min) still shows India at 7/0 (0.2). */
const nzInd = {
  team1: "New Zealand", team2: "India", t1SName: "NZ", t2SName: "IND", t1f: "R", t2f: "O", bf: "R",
  s1: "198-3", o1: "20.0", s2: "7-0", o2: "0.2", t: Date.parse("2026-10-27T07:00:00Z"), status: 1, winningTeam: -1, w: -1,
  statusText: "Live", fo: "T20I", mf: "12JE", link: "/cricket-live-score/ind-vs-nz-3rd-t20i-12JE",
};

/** Match page a minute later: India 42/0 (1.4), Sooryavanshi on strike, Milne bowling. */
const nzIndLive = pageHtml({ [LIVE]: {
  team1_f_n: "India", team2_f_n: "New Zealand", team1short: "IND", team2short: "NZ", rt: "India", inning: 2, status: 1,
  score1: "42-0", over1: "1.4", score2: "198-3", over2: "20.0",
  comment1: "IND need <b style='font-family: $font-DM; color: #cecece;'>157 runs </b> in <b>110 balls </b>",
  player_full_name1: "Vaibhav Sooryavanshi", run1: "13", ball1: "(5)", four1: "1", six1: "1", sr1: "260.00",
  player_full_name2: "Abhishek Sharma", run2: "23", ball2: "(6)", four2: "3", six2: "2", sr2: "383.33", os1: 1, os2: 0,
  bowler_full_name: "Adam Milne", bwr: "0-22", bover: "0.4", beco: "33.00",
  partnerruns: 42, partnerballs: 10, crr: "25.20", rrr: "8.56",
  lastovers: [{ overinfo: ["4", "1", "0", "6", "1", "0"] }, { overinfo: ["6", "6", "4", "nb"] }],
} });

/** Scorecard page: NZ 198/3 (120 balls) and India 42/0 (10 balls). Wickets fell Seifert, Phillips, Allen: the card lists them in batting order. */
const nzIndCard = pageHtml({
  [CARD]: [{
    c: "R", d: "198/3(120", e: "4.5.2.0.0",
    b: ["SEI.2.6.0.0.5.6.1.KUM", "ALN.40.25.4.3.104.57.5.ARS", "MIT.89.52.8.4", "PHI.17.14.1.0.64.30.1.ARS", "JAC.39.23.3.3"],
    a: ["KUM.38.24.0.1", "ARS.45.24.0.2"],
  }, {
    c: "O", d: "42/0(10", e: "0.0.4.2.0",
    b: ["SOO.13.5.1.1", "ABH.23.6.3.2"],
    a: ["DUF.20.6.0.0", "MIL.22.4.0.0"],
  }],
  [MAP]: {
    p: [
      { f_key: "SEI", n: "Tim Seifert" }, { f_key: "ALN", n: "Finn Allen" }, { f_key: "MIT", n: "Daryl Mitchell" }, { f_key: "PHI", n: "Glenn Phillips" },
      { f_key: "JAC", n: "Bevon Jacobs" }, { f_key: "SOO", n: "Vaibhav Sooryavanshi" }, { f_key: "ABH", n: "Abhishek Sharma" },
      { f_key: "KUM", n: "Bhuvneshwar Kumar" }, { f_key: "ARS", n: "Arshdeep Singh" }, { f_key: "DUF", n: "Jacob Duffy" }, { f_key: "MIL", n: "Adam Milne" },
    ],
    t: [{ f_key: "R", n: "New Zealand" }, { f_key: "O", n: "India" }],
  },
});

const chase = () => buildMatch(parseSchedule(pageHtml({ [FIXTURE]: [nzInd] }))[0], parseMatchPage(nzIndLive), parseCardPage(nzIndCard));

test("parseScore reads the current innings from a score string", () => {
  assert.deepEqual(parseScore("145/4 (16.2 ov)"), { display: "145/4 (16.2 ov)", runs: 145, wkts: 4, overs: 16.2 });
  assert.equal(parseScore("317 & 187/9 (65 ov, target 313)").runs, 187);
  assert.equal(parseScore("317 & 187/9 (65 ov, target 313)").wkts, 9);
  assert.equal(parseScore("").runs, null);
});

test("oversToBalls uses cricket tenths (16.2 = 98 balls)", () => {
  assert.equal(oversToBalls(16.2), 98);
  assert.equal(oversToBalls("8.0"), 48);
  assert.equal(oversToBalls("6.2"), 38);
  assert.equal(ballsToOvers(21), 3.3);
  assert.equal(ballsToOvers(36), 6);
  assert.equal(strikeRate(20, 12), 166.67);
  assert.equal(strikeRate(24, 16), 150);
});

test("namesMatch pairs initials with full book names", () => {
  assert.equal(namesMatch("HC Brook", "Harry Brook"), true);
  assert.equal(namesMatch("JC Buttler", "Jos Buttler"), true);
  assert.equal(namesMatch("SA Engelbrecht", "Sybrand Engelbrecht"), true);
  assert.equal(namesMatch("JM Bairstow", "Joe Root"), false);
  assert.equal(namesMatch("Vikramjit Singh", "Vikramjit Singh"), true);
  assert.equal(namesMatch("AC Jayangani", "Chamari Athapaththu"), true);
  assert.equal(namesMatch("C Athapaththu", "AC Jayangani"), true);
  assert.equal(namesMatch("R Athapaththu", "AC Jayangani"), false);
});

test("teamKey folds Under-19 labels", () => {
  assert.equal(teamKey("Oman Under-19s"), teamKey("Oman U19"));
  assert.equal(teamKey("India Women"), teamKey("India (W)"));
  assert.equal(teamKey("New Zealand Women"), teamKey("New Zealand (Wom)"));
});

test("liveBlurb shows the source's status line, not a bare Live", () => {
  assert.equal(liveBlurb({ summary: "Live", note: "" }), "");
  assert.equal(liveBlurb({ summary: "NZ A need 126 runs in 90 balls" }), "NZ A need 126 runs in 90 balls");
  assert.equal(liveBlurb({ summary: "Live", note: "Match delayed by bad light" }), "Match delayed by bad light");
  assert.equal(liveBlurb({ summary: "Stumps - Day 3" }), "Stumps - Day 3");
  assert.equal(liveBlurb({ summary: "Close of play" }), "Close of play");
});

test("isSessionLine / isResultLine: stumps is a day break, won-by is the end", () => {
  assert.equal(isSessionLine("Stumps - Day 3"), true);
  assert.equal(isSessionLine("Close of play"), true);
  assert.equal(isSessionLine("Lunch"), true);
  assert.equal(isSessionLine("Tea"), true);
  assert.equal(isSessionLine("Rain Delay"), true);
  assert.equal(isSessionLine("Match paused due to bad weather"), true);
  assert.equal(isSessionLine("Match delayed by bad light"), true);
  assert.equal(isSessionLine("Team Break"), true);
  assert.equal(isResultLine("South Africa won by 5 wickets"), true);
  assert.equal(isResultLine("Match Drawn"), true);
  assert.equal(isResultLine("Northside Won (DLS Method)"), true);
  assert.equal(isResultLine("Southside Won in Super Over"), true);
  assert.equal(isResultLine("Northside won on boundary count"), true);
  assert.equal(isResultLine("Northside won the toss and opt to bat"), false);
  assert.equal(isResultLine("Southside need 20 runs to win"), false);
  assert.equal(isResultLine("Stumps - Day 3"), false);
  assert.equal(isResultLine("Close of play"), false);
  assert.equal(isResultLine("Rain Delay"), false);
  assert.equal(matchWindow("Test"), TEST_WINDOW_MS);
  assert.ok(matchWindow("T20") < TEST_WINDOW_MS);
});

test("sessionLabel: the source's badge, not a Live pulse", () => {
  assert.equal(sessionLabel("Stumps - Day 4"), "Stumps");
  assert.equal(sessionLabel("Close of play"), "Stumps");
  assert.equal(sessionLabel("Lunch"), "Lunch");
  assert.equal(sessionLabel("Innings Break"), "Innings break");
  assert.equal(sessionLabel("Rain Delay"), "Rain delay");
  assert.equal(sessionLabel("Toss delayed due to rain"), "Rain delay");
  assert.equal(sessionLabel("Toss Delay"), "Toss delay");
  assert.equal(sessionLabel("Delayed toss"), "Toss delay");
  assert.equal(sessionLabel("Match paused due to bad weather"), "Weather");
  assert.equal(sessionLabel("Match delayed by bad light"), "Bad light");
  assert.equal(sessionLabel("Team Break"), "Team break");
  assert.equal(sessionLabel("Match Paused"), "Paused");
  assert.equal(sessionLabel("IND need 12 runs"), "");
  assert.equal(isTossComplete("Sydney Thunder Women won the toss and elected to bowl"), true);
  assert.equal(isTossComplete("OMA opt to Bowl"), true);
  assert.equal(isTossComplete("Toss Delay"), false);
  assert.equal(isTossComplete("Live"), false);
});

test("sessionBadge keeps the Test day; next dig is day-1 kick-off + N days", () => {
  assert.deepEqual(sessionMeta("Stumps - Day 3"), { label: "Stumps", day: 3 });
  assert.deepEqual(sessionMeta("Close of play"), { label: "Stumps", day: null });
  assert.deepEqual(sessionMeta("Lunch"), { label: "Lunch", day: null });
  assert.equal(sessionBadge("Stumps - Day 3"), "Stumps · Day 3");
  assert.equal(sessionBadge("Close of play"), "Stumps");
  assert.equal(sessionBadge("Lunch"), "Lunch");
  assert.equal(sessionBadge("IND need 12"), "");
  // Day 1 kicked off 2026-11-09 05:00Z; after Day 3 stumps, Day 4 is +3d = 2026-11-12 05:00Z
  const start = "2026-11-09T05:00:00Z";
  assert.equal(nextTestDayStart(start, 3)?.toISOString(), "2026-11-12T05:00:00.000Z");
  assert.equal(nextTestDayStart(start, null), null);
  assert.equal(nextTestDayLine(start, "Stumps - Day 3", Date.parse("2026-11-11T18:00:00Z")), "Day 4 begins in 11h");
  assert.equal(nextTestDayLine(start, "Stumps - Day 3", Date.parse("2026-11-12T04:40:00Z")), "Day 4 begins in 20:00");
  assert.equal(nextTestDayLine(start, "Close of play", Date.parse("2026-11-11T18:00:00Z")), "", "no day number: no countdown");
  assert.equal(nextTestDayLine(start, "Stumps - Day 3", Date.parse("2026-11-12T06:00:00Z")), "", "past the next dig clock");
});

test("scoreLabel keeps both Test innings; a one-innings total is runs/wkts", () => {
  assert.equal(scoreLabel({ display: "119/2 (17.3 ov)", runs: 119, wkts: 2, overs: 17.3 }), "119/2");
  assert.equal(scoreLabel({ display: "152 & 112/10 (35.5 ov)", runs: 112, wkts: 10, overs: 35.5 }), "152 & 112/10");
  assert.equal(scoreLabel({ display: "" }), "");
});

test("fixtureScoreTitle leads with each side's total, including a side yet to bat and a Test's two innings", () => {
  const fixture = { a: "India", b: "Australia" };
  const match = (a, b) => ({ teams: [{ name: "India", ...a }, { name: "Australia", ...b }] });
  assert.equal(fixtureScoreTitle(fixture, match({ display: "120/3 (17.3 ov)", runs: 120, wkts: 3 }, { display: "45/1 (6.0 ov)", runs: 45, wkts: 1 })), "India 120/3 v Australia 45/1");
  assert.equal(fixtureScoreTitle(fixture, match({ display: "120/3 (17.3 ov)", runs: 120, wkts: 3 }, { display: "" })), "India 120/3 v Australia");
  assert.equal(fixtureScoreTitle(fixture, match({ display: "434/9 & 52/1 (21.0 ov)" }, { display: "446/10 (117.2 ov)" })), "India 434/9 & 52/1 v Australia 446/10");
  assert.equal(fixtureScoreTitle(fixture, match({ display: "" }, { display: "" })), "");
  assert.equal(fixtureScoreTitle(fixture, null), "");
  assert.equal(fixtureScoreTitle({ a: "", b: "Australia" }, match({ display: "120/3" }, { display: "" })), "");
});

test("fixtureSideScore / fixtureScoreTitle also read a saved card when the live record has no team totals", () => {
  const fixture = { a: "India", b: "Sri Lanka" };
  const card = [
    { team: "India", runs: 250, wkts: 8, batters: [{ name: "A" }], bowlers: [] },
    { team: "Sri Lanka", runs: 120, wkts: 10, batters: [], bowlers: [{ name: "B" }] },
  ];
  const archived = { teams: [{ name: "India", display: "" }, { name: "Sri Lanka", display: "" }], card };
  assert.equal(fixtureSideScore(archived, "India")?.display, "250/8");
  assert.equal(fixtureSideScore(archived, "Sri Lanka")?.display, "120/10");
  assert.equal(fixtureScoreTitle(fixture, archived), "India 250/8 v Sri Lanka 120/10");
  // a live record's own totals win over the card
  const live = { teams: [{ name: "India", display: "119/2 (17.3 ov)", runs: 119, wkts: 2 }], card };
  assert.equal(fixtureSideScore(live, "India")?.display, "119/2 (17.3 ov)");
});

test("formatOf maps the source's format labels to the site's formats", () => {
  for (const [label, fmt] of [["T20I", "T20"], ["T20", "T20"], ["ODI", "ODI"], ["List A", "ODI"], ["Youth ODI", "ODI"], ["One Day", "ODI"], ["Test", "Test"], ["First Class", "Test"], ["Multi Day", "Test"], ["The Hundred", "Hundred"], ["T10", "T10"], ["10 overs", "T10"], ["60 overs", "O60"], ["", ""]]) {
    assert.equal(formatOf(label), fmt, label);
  }
});

test("parseSchedule reads 119-2 / 17.3 as 119/2 (17.3 ov) (hand-computed)", () => {
  const html = pageHtml({ [FIXTURE]: [{
    team1: "Netherlands", team2: "Oman", t1SName: "NED", t2SName: "OMA",
    s1: "119-2", o1: "17.3", s2: "", o2: "", t: Date.parse("2026-10-27T05:30:00Z"),
    status: 1, statusText: "OMA opt to Bowl", bf: "12", t1f: "12", t2f: "15", fo: "ODI",
    mf: "14VC", link: "/cricket-live-score/ned-vs-oma-14VC",
  }] });
  const [m] = parseSchedule(html, "https://src.test");
  assert.equal(m.status, "live");
  assert.equal(m.fmt, "ODI");
  assert.equal(m.id, "14VC");
  assert.equal(m.url, "https://src.test/cricket-live-score/ned-vs-oma-14VC");
  assert.equal(m.summary, "OMA opt to Bowl");
  assert.equal(m.teams[0].display, "119/2 (17.3 ov)");
  assert.equal(m.teams[0].runs, 119);
  assert.equal(m.teams[0].wkts, 2);
  assert.equal(m.teams[0].overs, 17.3);
  assert.equal(m.teams[0].batting, true);
  assert.equal(m.teams[1].display, "");
  assert.equal(m.teams[1].batting, false);
});

test("parseSchedule: second innings bats the side that did not bat first; toss-time 0/0 is not a score; a result is final", () => {
  const [m] = parseSchedule(pageHtml({ [FIXTURE]: [nzInd] }));
  assert.equal(m.fmt, "T20");
  assert.equal(m.teams[0].batting, false); // New Zealand batted first (bf) and are done
  assert.equal(m.teams[1].batting, true);
  assert.equal(m.teams[1].display, "7/0 (0.2 ov)");
  const [toss] = parseSchedule(pageHtml({ [FIXTURE]: [{ team1: "New Zealand", team2: "India", s1: "0/0", o1: "0.0", t: Date.parse("2026-10-27T07:00:00Z"), status: 1 }] }));
  assert.equal(toss.status, "upcoming");
  assert.equal(toss.teams[0].display, "");
  assert.equal(toss.teams[0].batting, false);
  const [won] = parseSchedule(pageHtml({ [FIXTURE]: [{ ...nzInd, winningTeam: 1, w: 1, s2: "199-4", o2: "18.2" }] }));
  assert.equal(won.status, "final");
});

test("parseSchedule: the schedule's own bare Live is live before the first score; a toss-time row with no word is not", () => {
  const row = { team1: "Sydney Sixers Women", team2: "Melbourne Stars Women", t: Date.parse("2026-11-26T08:10:00Z"), status: 1, fo: "T20", mf: "12Y2" };
  const bare = parseSchedule(pageHtml({ [FIXTURE]: [{ ...row, statusText: "Live" }] }))[0];
  assert.equal(bare.status, "live");
  assert.equal(liveOnHome(bare), false, "a bare Live with no score or toss word waits for evidence");
  assert.equal(parseSchedule(pageHtml({ [FIXTURE]: [row] }))[0].status, "upcoming");
});

test("parseSchedule: toss delay / rain delay / toss-complete are live before the first ball", () => {
  const base = { team1: "Sydney Thunder Women", team2: "Sydney Sixers Women", t: Date.parse("2026-11-28T08:10:00Z"), fo: "T20", mf: "12Y5" };
  const [tossDelay] = parseSchedule(pageHtml({ [FIXTURE]: [{ ...base, status: 0, statusText: "Toss Delay" }] }));
  assert.equal(tossDelay.status, "live");
  assert.equal(tossDelay.session, "Toss delay");
  assert.equal(tossDelay.teams[0].display, "");
  const [rain] = parseSchedule(pageHtml({ [FIXTURE]: [{ ...base, status: 0, statusText: "Rain Delay" }] }));
  assert.equal(rain.status, "live");
  assert.equal(rain.session, "Rain delay");
  const [tossDone] = parseSchedule(pageHtml({ [FIXTURE]: [{ ...base, status: 1, statusText: "Sydney Thunder Women won the toss and elected to bowl" }] }));
  assert.equal(tossDone.status, "live");
  assert.equal(tossDone.session, "");
  assert.equal(tossDone.summary, "Sydney Thunder Women won the toss and elected to bowl");
  assert.equal(liveOnHome(tossDone), true, "a completed toss is enough for Home before the first ball");
  const page = parseMatchPage(pageHtml({ [LIVE]: {
    team1_f_n: "Sydney Thunder Women", team2_f_n: "Sydney Sixers Women", status: 0, comment1: "Toss Delay",
  } }));
  assert.equal(page.status, "live");
  assert.equal(page.session, "Toss delay");
  const built = buildMatch(tossDelay, page, null);
  assert.equal(built.status, "live");
  assert.equal(built.session, "Toss delay");
});

test("wantsCard: live rows, priced upcoming within SHEET_AHEAD (21 d) for squads/form; not finished ones outside keep", () => {
  const now = Date.parse("2026-10-27T07:00:00Z");
  const row = (status, start) => ({ status, start });
  assert.equal(wantsCard(row("live", "2026-10-27T05:00:00Z"), now), true);
  assert.equal(wantsCard(row("upcoming", "2026-10-27T07:10:00Z"), now), true); // schedule page is ~5 min behind
  assert.equal(wantsCard(row("upcoming", "2026-10-27T08:20:00Z"), now), true); // 80 min out
  assert.equal(wantsCard(row("upcoming", "2026-10-27T12:00:00Z"), now), true); // 5 h out
  assert.equal(wantsCard(row("upcoming", "2026-10-27T06:30:00Z"), now), true);
  assert.equal(wantsCard(row("upcoming", "2026-10-27T14:00:00Z"), now), true); // 7 h out: still inside SHEET_AHEAD for named squad
  assert.equal(wantsCard(row("upcoming", "2026-11-10T07:00:00Z"), now), true); // ~14 d out
  assert.equal(wantsCard(row("upcoming", "2026-11-20T07:00:00Z"), now), false); // ~24 d out: outside SHEET_AHEAD_MS
  assert.equal(wantsCard(row("upcoming", "2026-10-26T07:00:00Z"), now), false); // long gone, never scored
  assert.equal(wantsCard(row("final", "2026-10-27T05:00:00Z"), now), true, "a finished match keeps its scorecard for 24 hours");
  assert.equal(wantsCard(row("final", "2026-10-25T05:00:00Z"), now), false);
});

test("pricedLive keeps only matches the books price (player props or fancy), not unpriced games", () => {
  const books = bookFixtures({
    events: [{ match: "New Zealand vs India", start_utc: "2026-10-27T07:00:00Z" }],
    fancy: [{ match: "Netherlands vs Oman", start_utc: "2026-10-27T09:00:00Z" }],
  });
  assert.equal(books.length, 2);
  const rows = parseSchedule(pageHtml({ [FIXTURE]: [
    nzInd,
    { team1: "Netherlands", team2: "Oman", t: Date.parse("2026-10-27T09:00:00Z"), s1: "10-0", o1: "2.0", status: 1 },
    { team1: "Oman U19", team2: "Afghanistan U19", t: Date.parse("2026-10-27T05:30:00Z"), s2: "421-5", o2: "50.0", status: 1 },
  ] }));
  assert.equal(pricedLive(rows, books).length, 2);
  assert.equal(pricedLive(rows, []).length, 0);
  assert.equal(fixtureInBooks(books, { a: "Netherlands", b: "Oman", start: "2026-10-27T09:00:00Z" }), true);
  assert.equal(fixtureInBooks(books, { a: "Oman U19", b: "Afghanistan U19", start: "2026-10-27T05:30:00Z" }), false);
});

test("parseMatchPage current batters and bowler (hand-computed)", () => {
  const html = pageHtml({ [LIVE]: {
    team1_f_n: "Netherlands", team2_f_n: "Oman", team1: "NED", team2: "OMA", team1short: "NED", team2short: "OMA",
    score1: "119-2", over1: "17.3", score2: "", over2: "", rt: "Netherlands", status: 1, inning: 1,
    comment1: "NED <b style='color: #ccc;'>need 12 runs </b> in <b>30 balls </b>",
    player_full_name1: "Bas de Leede", run1: "3", ball1: "(9)", four1: "0", six1: "0",
    player_full_name2: "Cedric de Lange", run2: "37", ball2: "(34)", four2: "5", six2: "0",
    bowler_full_name: "Aryan Bisht", bwr: "2-8", bover: "3.3",
    lwname1: "Noah Croes", lwrun1: "5", lwball1: "(16)",
    os1: 0, os2: 1, partnerruns: 40, partnerballs: 43, crr: "6.80", rrr: "--", beco: "2.42",
    sr1: "33.33", sr2: "108.82",
    lastovers: [{ over: "Over 17", overinfo: ["1", "0", "4", "W", "0", "1"], total: 6 }, { over: "Over 18", overinfo: ["0", "1", "1"], total: 2 }],
  } });
  const m = parseMatchPage(html);
  assert.equal(m.teams[0].runs, 119);
  assert.equal(m.summary, "NED need 12 runs in 30 balls", "markup in the status line is stripped");
  assert.equal(m.innings[0].n, 1);
  assert.equal(liveStat(livePlayer(m, "Cedric de Lange"), "runs"), 37);
  assert.equal(liveStat(livePlayer(m, "Cedric de Lange"), "fours"), 5);
  assert.equal(liveStat(livePlayer(m, "Bas de Leede"), "balls"), 9);
  assert.equal(liveStat(livePlayer(m, "Aryan Bisht"), "wickets"), 2);
  assert.equal(liveStat(livePlayer(m, "Aryan Bisht"), "runs_conceded"), 8);
  assert.equal(liveStat(livePlayer(m, "Aryan Bisht"), "balls_bowled"), 21); // 3.3 ov
  assert.equal(liveMarket(m, "match_runs"), 119);
  assert.equal(livePlayer(m, "Cedric de Lange").strike, true);
  assert.equal(livePlayer(m, "Bas de Leede").strike, false);
  const board = liveBoard(m);
  assert.deepEqual(board.batters.map((p) => p.name), ["Cedric de Lange", "Bas de Leede"]); // striker first
  assert.equal(board.batters[0].sr, 108.82);
  assert.equal(board.lastWicket.name, "Noah Croes");
  assert.equal(board.bowler.name, "Aryan Bisht");
  assert.equal(board.bowler.econ, 2.42);
  assert.equal(board.partnership.runs, 40);
  assert.equal(board.crr, 6.8);
  assert.equal(board.rrr, null);
  assert.deepEqual(board.thisOver, ["0", "1", "1"]);
  assert.deepEqual(board.overs, [{ n: 17, balls: ["1", "0", "4", "W", "0", "1"] }, { n: 18, balls: ["0", "1", "1"] }], "deliveries stay grouped by over with over numbers");
});

test("a scorecard row gives the ball of the fall first and the score second; a retirement and a blank are no fall figures", () => {
  // South Africa Women, 29 December 2026, 179/6 after 120 balls: the 4th wicket fell after 68 balls (11.2 overs) with the score on 94
  const names = { PK: "Wolvaardt", V6: "Brits", Q6: "Luus", Q8: "Kapp", VV: "Tunnicliffe", CD: "Dercksen", ZZ: "Retired", YY: "Blank" };
  const rows = [{ c: "S", d: "179/6(120", a: [], b: ["PK.2.6.0.0.9.5.1.AOT", "V6.11.13.1.0.39.47.1.F9K", "Q6.26.14.2.1.31.41.1.GCY", "Q8.71.39.6.3.97.139.2.M90.F9K",
    "VV.19.16.2.0.68.94.2.F9K.GCY", "CD.20.20.0.2.116.171.2.M90.PN", "ZZ.31.12.0.3.100.150.11"] }];
  const [inn] = parseCardRows(rows, { names, teams: { S: "South Africa Women" } }).card;
  assert.deepEqual(inn.fow.map((w) => [w.wkts, w.runs, w.balls, w.name]), [[1, 5, 9, "Wolvaardt"], [2, 41, 31, "Luus"], [3, 47, 39, "Brits"], [4, 94, 68, "Tunnicliffe"], [5, 139, 97, "Kapp"], [6, 171, 116, "Dercksen"]]);
  const [blank] = parseCardRows([{ c: "S", d: "40/1(30", a: [], b: ["YY.4.3.0.0..20.2.B"] }], { names, teams: { S: "South Africa Women" } }).card;
  assert.deepEqual(blank.fow.map((w) => [w.runs, w.balls]), [[20, null]]);
});

test("dropOutOfOrderBalls: a fall with an earlier ball than the wicket before it loses its over, along with that wicket", () => {
  const fow = [{ wkts: 1, runs: 15, balls: 22 }, { wkts: 2, runs: 32, balls: 52 }, { wkts: 3, runs: 51, balls: 67 }, { wkts: 4, runs: 58, balls: 73 }, { wkts: 5, runs: 76, balls: 67 }, { wkts: 6, runs: 81, balls: 73 }];
  dropOutOfOrderBalls(fow);
  assert.deepEqual(fow.map((w) => w.balls), [22, 52, 67, null, null, 73], "4 and 5 disagree: both go; 6 (73) is after 3 (67), so it stays");
  assert.deepEqual(dropOutOfOrderBalls([{ runs: 8, balls: 2 }, { runs: 22, balls: 20 }]).map((w) => w.balls), [2, 20], "a sound list is left alone");
  assert.deepEqual(dropOutOfOrderBalls([{ runs: 8, balls: null }, { runs: 22, balls: 20 }]).map((w) => w.balls), [null, 20], "an unknown ball never counts as out of order");
  assert.deepEqual(dropOutOfOrderBalls([{ runs: 8, balls: 100 }, { runs: 22, balls: null }, { runs: 30, balls: 90 }]).map((w) => w.balls), [null, null, null], "a gap does not hide a later wicket that is before an earlier one");
  assert.deepEqual(dropOutOfOrderBalls([{ runs: 8, balls: 10 }, { runs: 22, balls: 60 }, { runs: 30, balls: 50 }, { runs: 40, balls: 55 }]).map((w) => w.balls), [10, null, null, 55], "the later 55 is after the kept 10, so it stays");
});

test("sanitizeFalls: a card kept from earlier polls is made sound too (a wicket past the total goes, overs stay in order)", () => {
  const inn = { team: "WP", runs: 168, wkts: 10, overs: 46.4, fow: [
    { wkts: 1, runs: 83, balls: null, name: "a" }, { wkts: 3, runs: 98, balls: 196, name: "c" }, { wkts: 4, runs: 104, balls: 205, name: "d" },
    { wkts: 7, runs: 140, balls: 71, name: "g" }, { wkts: 8, runs: 147, balls: 282, name: "h" }, { wkts: 9, runs: 153, balls: 307, name: "i" }, { wkts: 11, runs: 960, balls: null, name: "k" }] };
  const out = sanitizeFalls(inn);
  assert.deepEqual(out.fow.map((w) => [w.name, w.wkts, w.balls]), [["a", 1, null], ["c", 2, null], ["d", 3, null], ["g", 4, null], ["h", 5, 282], ["i", 6, 307]], "960 > 168 is not a wicket; 71 is before 196 and 205: all three lose their over");
  assert.equal(inn.fow.length, 7, "the input is not changed");
  const sound = { runs: 100, overs: 20, fow: [{ wkts: 1, runs: 8, balls: 2 }, { wkts: 2, runs: 50, balls: 40 }] };
  assert.equal(sanitizeFalls(sound), sound, "a sound innings is returned as it is");
  assert.equal(sanitizeFalls({ runs: 1, fow: [] }).fow.length, 0);
});

test("ballKind classifies every kind of delivery for colour coding", () => {
  const k = (raw) => { const { kind, runs, legal } = ballKind(raw); return [kind, runs, legal]; };
  // runs off the bat
  assert.deepEqual(k("0"), ["dot", 0, true]);
  assert.equal(ballKind("0").label, "•");
  assert.deepEqual(k("1"), ["runs", 1, true]);
  assert.deepEqual(k("2"), ["runs", 2, true]);
  assert.deepEqual(k("3"), ["runs", 3, true]);
  assert.deepEqual(k("5"), ["runs", 5, true]);
  assert.deepEqual(k("4"), ["four", 4, true]);
  assert.deepEqual(k("6"), ["six", 6, true]);
  // wickets, with or without runs and on an illegal delivery
  assert.deepEqual(k("W"), ["wicket", 0, true]);
  assert.deepEqual(k("wicket"), ["wicket", 0, true]);
  assert.deepEqual(k("1W"), ["wicket", 1, true], "run out going for the second");
  assert.deepEqual(k("NB+W"), ["wicket", 0, false], "run out off a no-ball: a wicket, not a legal ball");
  assert.deepEqual(k("WD+W"), ["wicket", 0, false], "stumped off a wide");
  // wides and no-balls (the chip counts the penalty run) do not use up a ball
  assert.deepEqual(k("WD"), ["wide", 1, false]);
  assert.deepEqual(k("wd"), ["wide", 1, false]);
  assert.deepEqual(k("5WD"), ["wide", 5, false], "a wide that ran to the boundary");
  assert.deepEqual(k("NB"), ["noball", 1, false]);
  assert.deepEqual(k("1NB"), ["noball", 1, false]);
  assert.deepEqual(k("5NB"), ["noball", 5, false], "no-ball + a boundary off the bat");
  assert.deepEqual(k("7NB"), ["noball", 7, false], "no-ball + a six");
  // byes and leg byes are legal deliveries
  assert.deepEqual(k("B"), ["bye", 1, true]);
  assert.deepEqual(k("4B"), ["bye", 4, true]);
  assert.deepEqual(k("1LB"), ["legbye", 1, true]);
  assert.deepEqual(k("4lb"), ["legbye", 4, true]);
  // penalty runs, retirements and dead balls are not deliveries
  assert.deepEqual(k("5PEN"), ["penalty", 5, false]);
  assert.deepEqual(k("pen"), ["penalty", 5, false]);
  assert.deepEqual(k("retired hurt"), ["retired", 0, false]);
  assert.deepEqual(k("dead ball"), ["dead", 0, false]);
  // unknown tokens stay visible, empty ones vanish
  assert.equal(ballKind("??").kind, "other");
  assert.equal(ballKind("").kind, "none");
  assert.equal(ballKind(null).kind, "none");
  // spoken words for screen readers
  assert.equal(ballKind("0").spoken, "dot ball");
  assert.equal(ballKind("1").spoken, "1 run");
  assert.equal(ballKind("2").spoken, "2 runs");
  assert.equal(ballKind("5NB").spoken, "no ball and 4 runs");
  assert.equal(ballKind("5WD").spoken, "5 wides");
  assert.equal(ballKind("1W").spoken, "wicket and 1 run");
  assert.equal(ballKind("NB+W").spoken, "wicket on a no ball");
  assert.equal(ballKind("2LB").spoken, "2 leg byes");
});

test("legalBalls counts what is bowled in an over: wides, no-balls and penalty runs do not", () => {
  assert.equal(legalBalls(["1", "0", "WD", "4", "NB", "W"]), 4);
  assert.equal(legalBalls(["1", "0", "4", "2", "0", "6"]), 6);
  assert.equal(legalBalls(["WD", "5PEN"]), 0);
  assert.equal(legalBalls(["NB+W", "1LB"]), 1);
  assert.equal(legalBalls(null), 0);
});

test("formatBall normalises extras; ongoingOverBalls is the over in progress", () => {
  assert.equal(formatBall("nb"), "NB");
  assert.equal(formatBall("2nb"), "2NB");
  assert.equal(formatBall("wd"), "WD");
  assert.equal(formatBall("1wd"), "1WD");
  assert.equal(formatBall("1lb"), "1LB");
  assert.equal(formatBall("2b"), "2B");
  assert.equal(formatBall("wicket"), "W");
  assert.equal(formatBall("4"), "4");
  assert.equal(formatBall("retired hurt"), "RET");
  assert.equal(formatBall("dead ball"), "DB");
  assert.deepEqual(
    ongoingOverBalls({ thisOver: ["0", "1", "nb"], overs: [{ n: 1, balls: ["4", "4", "4", "4", "4", "4"] }, { n: 2, balls: ["0", "1", "nb"] }] }),
    ["0", "1", "NB"],
    "thisOver wins over a flattened last-N",
  );
  assert.deepEqual(
    ongoingOverBalls({ overs: [{ n: 5, balls: ["1", "0", "0", "0", "1", "4"] }, { n: 6, balls: ["0", "wd", "2"] }] }),
    ["0", "WD", "2"],
    "falls back to the last over group",
  );
});

test("expectsNextBall: innings break / all out hide the slot; drinks and lunch still await", () => {
  const mid = { overs: [{ n: 17, balls: ["0", "0", "1", "2", "W"] }], teams: [{ name: "SA-W", batting: true, wkts: 5 }], players: [
    { name: "O Siyo", team: "SA-W", runs: 14, balls: 31, strike: true },
    { name: "D Sharma", team: "IND-W", wickets: 2, conceded: 46, ballsBowled: 105, current: true },
  ] };
  assert.equal(expectsNextBall(mid), true);
  assert.equal(expectsNextBall({ ...mid, session: "Drinks", summary: "Drinks" }), true, "drinks still awaits the next ball");
  assert.equal(expectsNextBall({ ...mid, session: "Lunch", summary: "Lunch" }), true, "lunch still awaits");
  assert.equal(expectsNextBall({ ...mid, session: "Innings break", summary: "Innings break" }), false);
  assert.equal(expectsNextBall({ ...mid, summary: "South Africa Women all out 241" }), false);
  assert.equal(expectsNextBall({ ...mid, teams: [{ name: "SA-W", batting: true, wkts: 10 }] }), false);
  assert.equal(expectsNextBall({ ...mid, overs: [{ n: 17, balls: ["0", "1", "2", "0", "4", "6"] }] }), false, "over complete");
});

test("parseOvers reads Over N labels; ensureOverNumbers fills gaps from batting overs", () => {
  assert.deepEqual(
    parseOvers([{ over: "Over 8", overinfo: ["1", "0", "4"] }, { over: "Over 9", overinfo: ["6", "W"] }], 8.2),
    [{ n: 8, balls: ["1", "0", "4"] }, { n: 9, balls: ["6", "W"] }],
  );
  assert.deepEqual(
    ensureOverNumbers([{ balls: ["1", "0"] }, { balls: ["4", "6", "W"] }], 17.3),
    [{ n: 17, balls: ["1", "0"] }, { n: 18, balls: ["4", "6", "W"] }],
    "older /api/live bodies without n still get sequential numbers ending at the current over",
  );
  assert.deepEqual(
    mergeOversTape([{ n: 7, balls: ["0", "1"] }], [{ n: 7, balls: ["0", "1", "4"] }, { n: 8, balls: ["1"] }]),
    [{ n: 7, balls: ["0", "1", "4"] }, { n: 8, balls: ["1"] }],
  );
});

test("liveBoard renumbers overs when the live body omitted n", () => {
  const board = liveBoard({
    status: "live",
    teams: [{ name: "A", runs: 40, wkts: 1, overs: 5.2, batting: true }, { name: "B" }],
    players: [{ name: "X", team: "A", runs: 10, balls: 8, strike: true }],
    overs: [{ balls: ["1", "0", "0", "0", "1", "4"] }, { balls: ["0", "2"] }],
  });
  assert.deepEqual(board.overs, [{ n: 5, balls: ["1", "0", "0", "0", "1", "4"] }, { n: 6, balls: ["0", "2"] }]);
});

test("cardPageUrl appends /match-scorecard", () => {
  assert.equal(cardPageUrl("https://src.test/cricket-live-score/ned-vs-oma-14VC"), "https://src.test/cricket-live-score/ned-vs-oma-14VC/match-scorecard");
  assert.equal(cardPageUrl("https://src.test/x/match-scorecard"), "https://src.test/x/match-scorecard");
});

test("detailsPageUrl appends /match-details", () => {
  assert.equal(detailsPageUrl("https://src.test/cricket-live-score/mlr-vs-prs-12ZV"), "https://src.test/cricket-live-score/mlr-vs-prs-12ZV/match-details");
  assert.equal(detailsPageUrl("https://src.test/x/match-details"), "https://src.test/x/match-details");
});

const DETAILS = "https://src.test/api/v3/getIV4?key=12ZV";
const DETAILS_MAP = "https://src.test/mapping/getHomeMapDatamatchinfo";

test("parseIvForm / parseIvH2h: source tf and hth (MLR W1L4 → LLLLW)", () => {
  assert.deepEqual(parseIvForm("W1L4-W1L3W1"), [
    ["L", "L", "L", "L", "W"],
    ["W", "L", "L", "L", "W"],
  ]);
  assert.deepEqual(parseIvForm(""), []);
  const h2h = parseIvH2h("4L:3-4N:7", ["4L", "4N"], { "4L": "Melbourne Renegades", "4N": "Perth Scorchers" });
  assert.deepEqual(h2h, [
    { key: "4L", team: "Melbourne Renegades", wins: 3 },
    { key: "4N", team: "Perth Scorchers", wins: 7 },
  ]);
});

test("parseDetailsPage: named squad from tb, playing XI from tp, both sides split on /", () => {
  const html = pageHtml({
    [DETAILS]: {
      t: "4L-4N",
      tb: "AZ3.42.1.1.0.0.0.0.1-15G.54.1.1.0.0.0.0.1/62.83.1.1.0.0.0.0.1-XZ.141.3.1.0.0.0.0.3",
      tp: "/",
      tf: "W1L4-W1L3W1",
      hth: "4L:3-4N:7",
      b: "Star Sports",
      wU: { crT: "28°C", wC: "Clear", wS: "10 km/h", rP: "10%" },
      vsp: { t: "Big Bash League" },
    },
    [DETAILS_MAP]: {
      p: [{ f_key: "AZ3", n: "Josh Brown" }, { f_key: "15G", n: "Jake Fraser-McGurk" }, { f_key: "62", n: "Mitchell Marsh" }, { f_key: "XZ", n: "Ashton Turner" }],
      t: [{ f_key: "4L", n: "Melbourne Renegades" }, { f_key: "4N", n: "Perth Scorchers" }],
    },
  });
  const d = parseDetailsPage(html);
  assert.equal(d.named.length, 2);
  assert.equal(d.named[0].kind, "named");
  assert.equal(d.named[0].team, "Melbourne Renegades");
  assert.deepEqual(d.named[0].players.map((p) => p.name), ["Josh Brown", "Jake Fraser-McGurk"]);
  assert.equal(d.named[0].players[0].role, "bat");
  assert.equal(d.named[1].team, "Perth Scorchers");
  assert.equal(d.named[1].players[1].role, "ar");
  assert.deepEqual(d.xi, []);
  assert.deepEqual(d.form[0].results, ["L", "L", "L", "L", "W"]);
  assert.equal(d.h2h[1].wins, 7);
  assert.equal(d.broadcast, "Star Sports");
  assert.equal(d.weather.temp, "28°C");
  assert.equal(d.series, "Big Bash League");
  const withXi = parseDetailsPage(pageHtml({
    [DETAILS]: { t: "4L-4N", tb: "", tp: "AZ3..1.1.0.0.0.0.1-15G..1.1.0.0.0.0.1/62..1.1.0.0.0.0.1" },
    [DETAILS_MAP]: {
      p: [{ f_key: "AZ3", n: "Josh Brown" }, { f_key: "15G", n: "Jake Fraser-McGurk" }, { f_key: "62", n: "Mitchell Marsh" }],
      t: [{ f_key: "4L", n: "Melbourne Renegades" }, { f_key: "4N", n: "Perth Scorchers" }],
    },
  }));
  assert.equal(withXi.xi.length, 2);
  assert.equal(withXi.xi[0].kind, "confirmed");
  assert.equal(withXi.xi[0].players.length, 2);
  assert.deepEqual(parsePackedSide("AZ3.42.1.1", { AZ3: "Josh Brown" }), [{ id: "AZ3", name: "Josh Brown", role: "bat" }]);
});

test("mergeMatchSquads: confirmed XI beats named; named fills a side the card lacks", () => {
  const named = [{ team: "Melbourne Renegades", key: "melbournerenegades", players: [{ id: "1", name: "A" }], complete: false, kind: "named" },
    { team: "Perth Scorchers", key: "perthscorchers", players: [{ id: "2", name: "B" }], complete: false, kind: "named" }];
  const xi = [{ team: "Melbourne Renegades", key: "melbournerenegades", players: [{ id: "1", name: "A" }, { id: "3", name: "C" }], complete: false, kind: "confirmed" }];
  const merged = mergeMatchSquads([], { named, xi });
  assert.equal(merged.find((s) => s.key === "melbournerenegades").kind, "confirmed");
  assert.equal(merged.find((s) => s.key === "melbournerenegades").players.length, 2);
  assert.equal(merged.find((s) => s.key === "perthscorchers").kind, "named");
  const fromCard = mergeMatchSquads(
    [{ team: "Sri Lanka", key: "srilanka", players: [{ id: "P0", name: "Kusal Mendis" }], complete: true, kind: "confirmed" }],
    { named, xi: [] },
  );
  assert.equal(fromCard.find((s) => s.key === "srilanka").kind, "confirmed");
  assert.ok(fromCard.some((s) => s.kind === "named"));
});

test("buildMatch attaches named squads from match-details when the card has none", () => {
  const details = parseDetailsPage(pageHtml({
    [DETAILS]: { t: "U-T", tb: "P0..1.1.0/P1..2.1.0", tp: "/", tf: "W2-L1W1", hth: "U:5-T:2", b: "Network" },
    [DETAILS_MAP]: {
      p: [{ f_key: "P0", n: "Babar Azam" }, { f_key: "P1", n: "Kusal Mendis" }],
      t: [{ f_key: "U", n: "Pakistan" }, { f_key: "T", n: "Sri Lanka" }],
    },
  }));
  const m = buildMatch({ id: "x", status: "upcoming", start: "", teams: [{ name: "Pakistan", abbr: "PAK" }, { name: "Sri Lanka", abbr: "SL" }] }, null, null, null, details);
  assert.equal(m.squads.length, 2);
  assert.equal(m.squads[0].kind, "named");
  assert.equal(m.squads[0].players[0].name, "Babar Azam");
  assert.equal(m.squads[1].players[0].role, "bowl");
  assert.deepEqual(m.sheetForm[0].results, ["W", "W"]);
  assert.equal(m.sheetH2h[0].wins, 5);
  assert.equal(m.broadcast, "Network");
});
test("parseCardPage batting, extras, FOW, yet-to-bat, bowling (hand-computed)", () => {
  const html = pageHtml({
    [CARD]: [{
      a: ["E5.34.24.0.1"],
      b: ["FL.52.37.6.2.70.107.2.AXL.A9/", "FP5.12.11.2.0.27.38.1.E5/", "TIL"],
      c: "V", d: "171/10(115", e: "2.5.0.1.0",
    }],
    [MAP]: {
      p: [
        { f_key: "FL", n: "Shai Hope" }, { f_key: "AXL", n: "Naman Dhir" }, { f_key: "A9", n: "Axar Patel" },
        { f_key: "FP5", n: "Evin Lewis" }, { f_key: "E5", n: "Jasprit Bumrah" }, { f_key: "TIL", n: "Tilak Varma" },
      ],
      t: [{ f_key: "V", n: "West Indies" }, { f_key: "O", n: "India" }],
    },
  });
  const m = parseCardPage(html);
  const inn = liveCard(m)[0];
  assert.equal(inn.team, "West Indies");
  assert.equal(inn.runs, 171);
  assert.equal(inn.wkts, 10);
  assert.equal(inn.overs, 19.1); // 115 balls
  assert.equal(inn.batters[0].name, "Shai Hope");
  assert.equal(inn.batters[0].runs, 52);
  assert.equal(inn.batters[0].sr, 140.54); // 52 off 37
  assert.equal(inn.batters[0].dismissal, "c Axar Patel b Naman Dhir");
  assert.equal(inn.batters[1].dismissal, "b Jasprit Bumrah");
  assert.equal(inn.yetToBat[0], "Tilak Varma");
  assert.equal(inn.extras.total, 8); // 2+5+0+1+0
  assert.equal(inn.extras.byes, 2);
  assert.equal(inn.extras.legByes, 5);
  assert.equal(m.innings[0].extras, 8);
  assert.equal(liveMarket(m, "match_extras"), 8);
  assert.equal(m.innings[0].maxWickets, 1);
  assert.equal(m.innings[0].runouts, 0);
  assert.deepEqual(inn.fow.map((w) => [w.wkts, w.runs, w.name]), [[1, 38, "Evin Lewis"], [2, 107, "Shai Hope"]], "wickets are numbered in the order they fell, not batting order");
  assert.equal(inn.bowlers[0].name, "Jasprit Bumrah");
  assert.equal(inn.bowlers[0].overs, 4); // 24 balls
  assert.equal(inn.bowlers[0].maidens, 0);
  assert.equal(inn.bowlers[0].econ, 8.5); // 34 off 4.0
  assert.equal(hasCard(m), true);
});

test("a Test side's first-innings not-out is not the live pair once they bat again", () => {
  // PAK 434/9 then 52/1: Saqib Khan finished the first dig not out; the match page can still name him
  // as batter 2 while Mohammad Taha is the actual partner. The board must show the current dig only.
  const m = {
    status: "live",
    fmt: "Test",
    teams: [
      { name: "Pakistan", abbr: "PAK", batting: true, runs: 52, wkts: 1, overs: 21.0, display: "434/9 & 52/1 (21.0 ov)" },
      { name: "Sri Lanka", abbr: "SL", batting: false, runs: 446, wkts: 10, overs: 117.2, display: "446/10 (117.2 ov)" },
    ],
    players: [
      { name: "Saqib Khan", team: "Pakistan", runs: 5, balls: 12, out: false }, // 1st inns survivor
      { name: "Azan Awais", team: "Pakistan", runs: 22, balls: 65, out: false, strike: true },
      { name: "Mohammad Tayyab Arif", team: "Pakistan", runs: 11, balls: 8, out: true },
      { name: "Mohammad Taha", team: "Pakistan", runs: 19, balls: 53, out: false },
      { name: "Saqib Khan", team: "Pakistan", runs: 0, balls: 5, out: false }, // match-page append, wrong
      { name: "Milan Rathnayake", team: "Sri Lanka", wickets: 0, conceded: 13, ballsBowled: 35, current: true },
    ],
    card: [
      {
        team: "Pakistan", n: 1,
        batters: [
          { name: "Saqib Khan", runs: 5, balls: 12, out: false },
        ],
        fow: [],
      },
      {
        team: "Sri Lanka", n: 2,
        batters: [{ name: "Pathum Nissanka", runs: 50, balls: 80, out: true }],
        fow: [],
      },
      {
        team: "Pakistan", n: 3,
        batters: [
          { name: "Azan Awais", runs: 22, balls: 65, out: false },
          { name: "Mohammad Tayyab Arif", runs: 11, balls: 8, out: true },
          { name: "Mohammad Taha", runs: 19, balls: 53, out: false },
        ],
        fow: [{ name: "Mohammad Tayyab Arif", runs: 14, balls: 15, wkts: 1 }],
        yetToBat: ["Babar Azam", "Saqib Khan"],
      },
    ],
  };
  const board = liveBoard(m);
  assert.deepEqual(board.batters.map((p) => p.name), ["Azan Awais", "Mohammad Taha"]);
  assert.equal(board.batters[0].strike, true);
  assert.equal(board.lastWicket.name, "Mohammad Tayyab Arif");
  assert.equal(board.bowler.name, "Milan Rathnayake");
});

test("India's chase has started: the board, scores and card follow the second innings, not New Zealand's finished one", () => {
  const m = chase();
  assert.equal(m.status, "live");
  assert.equal(teamScore(m, "India").display, "42/0 (1.4 ov)", "the match page is fresher than the schedule's 7/0");
  assert.equal(teamScore(m, "India").batting, true);
  assert.equal(teamScore(m, "New Zealand").display, "198/3 (20.0 ov)");
  assert.equal(liveBlurb(m), "IND need 157 runs in 110 balls");

  const board = liveBoard(m);
  assert.deepEqual(board.batters.map((p) => p.name), ["Vaibhav Sooryavanshi", "Abhishek Sharma"], "Mitchell and Jacobs finished not out in the first innings");
  assert.equal(board.batters[0].strike, true);
  assert.equal(board.batters[0].sr, 260);
  assert.equal(board.lastWicket, null); // India have lost none
  assert.equal(board.bowler.name, "Adam Milne");
  assert.equal(board.bowler.conceded, 22);
  assert.equal(board.bowler.econ, 33);
  assert.deepEqual(board.partnership, { runs: 42, balls: 10 });
  assert.equal(board.crr, 25.2);
  assert.equal(board.rrr, 8.56);
  assert.deepEqual(board.thisOver, ["6", "6", "4", "NB"]);

  assert.deepEqual(liveCard(m).map((i) => [i.team, i.runs, i.wkts]), [["New Zealand", 198, 3], ["India", 42, 0]]);
  assert.equal(livePlayer(m, "Vaibhav Sooryavanshi").strike, true);
  assert.equal(livePlayer(m, "Vaibhav Sooryavanshi").id, "SOO", "flags are copied onto the card row");
  assert.equal(liveStat(livePlayer(m, "Daryl Mitchell"), "runs"), 89, "first-innings players stay available for props");
});

test("a chase's negative partnership is not the stand: 0 wickets is the innings, a wicket is the innings minus the last fall", () => {
  // Adelaide 13/0 off 1.1 (7 balls). The source's partnerruns/partnerballs is a signed chase margin, not the pair.
  const html = pageHtml({ [LIVE]: {
    team1_f_n: "Adelaide Strikers Women", team2_f_n: "Brisbane Heat Women", team1short: "ADS-W", team2short: "BH-W",
    score1: "13-0", over1: "1.1", score2: "184-4", over2: "20.0", inning: 2, status: 1,
    player_full_name1: "Laura Wolvaardt", run1: "13", ball1: "(6)",
    player_full_name2: "Maia Bouchier", run2: "0", ball2: "(1)",
    bowler_full_name: "Charli Knott", bwr: "0-2", bover: "0.1",
    partnerruns: -143, partnerballs: -103,
  } });
  assert.deepEqual(liveBoard(parseMatchPage(html)).partnership, { runs: 13, balls: 7 });
  // 40/1 off 5.0 (30 balls), last man out at 22 off 16: the new stand is 18 off 14
  const board = liveBoard({
    teams: [{ name: "Adelaide Strikers Women", batting: true, runs: 40, wkts: 1, overs: 5 }],
    players: [{ name: "Laura Wolvaardt", team: "Adelaide Strikers Women", runs: 18, balls: 14, out: false }],
    card: [{ team: "Adelaide Strikers Women", fow: [{ name: "Madeline Penna", runs: 22, balls: 16, wkts: 1 }] }],
    partnership: { runs: -10, balls: -4 },
  });
  assert.deepEqual(board.partnership, { runs: 18, balls: 14 });
});

test("chase totals across both innings (hand-computed)", () => {
  const m = chase();
  assert.equal(liveMarket(m, "match_runs"), 240); // 198 + 42
  assert.equal(liveMarket(m, "first_innings_runs"), 198);
  assert.equal(liveMarket(m, "team_total_runs", "India"), 42);
  assert.equal(liveMarket(m, "team_total_runs", "India", 1), 42);
  assert.equal(liveMarket(m, "team_total_runs", "India", 2), null, "India have not batted a second innings");
  assert.equal(liveMarket(m, "team_total_runs", "New Zealand", 1), 198);
  assert.equal(liveMarket(m, "match_wickets"), 3);
  assert.equal(liveMarket(m, "match_sixes"), 13); // NZ 0+3+4+0+3, India 1+2
  assert.equal(liveMarket(m, "match_fours"), 20); // NZ 0+4+8+1+3, India 1+3
  assert.equal(liveMarket(m, "match_boundaries"), 33);
  assert.equal(liveMarket(m, "top_score"), 89);
  assert.equal(liveMarket(m, "match_50s"), 1); // Mitchell 89
  assert.equal(liveMarket(m, "match_30s"), 2); // Allen 40, Jacobs 39
  assert.equal(liveMarket(m, "match_extras"), 11 + 6); // NZ 4+5+2, India 4+2
  assert.equal(liveMarket(m, "max_wickets"), 2); // Arshdeep
  assert.equal(liveMarket(m, "overs_6", "New Zealand"), null, "NZ have gone past 6 overs: the live total is not the session score");
  assert.equal(liveMarket(m, "overs_6", "India"), 42, "India 1.4 ov, still inside the 6-over session");
  assert.equal(liveMarket(m, "first_over"), null, "the first innings is past over 1");
  assert.equal(fancyState(m, { key: "overs_6", team: "New Zealand" }), "final");
  assert.equal(fancyState(m, { key: "overs_6", team: "India" }), "live");
});

test("a Test team's 2nd innings so-far is that side's own second turn, not the match's 4th innings number", () => {
  const m = { innings: [
    { n: 1, team: "West Indies", runs: 400, fours: 40, sixes: 5, wkts: 10 },
    { n: 2, team: "Bangladesh", runs: 360, fours: 30, sixes: 4, wkts: 10 },
    { n: 3, team: "West Indies", runs: 200, fours: 20, sixes: 2, wkts: 10 },
    { n: 4, team: "Bangladesh", runs: 80, fours: 8, sixes: 1, wkts: 3 },
  ], players: [] };
  assert.equal(liveMarket(m, "team_total_runs", "Bangladesh"), 440); // 360 + 80
  assert.equal(liveMarket(m, "team_total_runs", "Bangladesh", 1), 360);
  assert.equal(liveMarket(m, "team_total_runs", "Bangladesh", 2), 80);
  assert.equal(liveMarket(m, "team_total_runs", "West Indies", 2), 200);
});

test("fancyStanding: the same so-far / Cleared / Missed a player prop gets, from the innings totals (hand-computed)", () => {
  const m = chase();
  assert.equal(m.fmt, "T20");
  assert.deepEqual(fancyStanding(m, { key: "team_total_runs", team: "India", line: 40.5 }), { v: 42, state: "live", verdict: "cleared" }, "India 42 already past 40.5 while they bat");
  assert.deepEqual(fancyStanding(m, { key: "team_total_runs", team: "India", line: 50.5 }), { v: 42, state: "live", verdict: null }, "42 of 50.5 is still to play for");
  assert.deepEqual(fancyStanding(m, { key: "team_total_runs", team: "New Zealand", line: 200.5 }), { v: 198, state: "final", verdict: "missed" }, "NZ 198 all they will make, under 200.5");
  assert.deepEqual(fancyStanding(m, { key: "team_total_runs", team: "New Zealand", line: 180.5 }), { v: 198, state: "final", verdict: "cleared" });
  assert.deepEqual(fancyStanding(m, { key: "first_innings_runs", line: 180.5 }), { v: 198, state: "final", verdict: "cleared" }, "the first innings is over once India have begun");
  assert.deepEqual(fancyStanding(m, { key: "match_runs", line: 250.5 }), { v: 240, state: "live", verdict: null }, "a whole-match total stays live until the match ends");
  assert.equal(fancyStanding(m, { key: "team_total_runs", team: "India", inn: 2, line: 40.5 }), null, "India have not batted a second innings");

  const testM = { status: "live", fmt: "Test", innings: [
    { n: 1, team: "West Indies", runs: 400, wkts: 10 },
    { n: 2, team: "Bangladesh", runs: 360, wkts: 10 },
    { n: 3, team: "West Indies", runs: 200, wkts: 10 },
    { n: 4, team: "Bangladesh", runs: 80, wkts: 3 },
  ] };
  assert.deepEqual(fancyStanding(testM, { key: "team_total_runs", team: "Bangladesh", inn: 2, line: 135.5 }), { v: 80, state: "live", verdict: null }, "BAN's own 2nd inns, still batting, 80 of 135.5");
  assert.deepEqual(fancyStanding(testM, { key: "team_total_runs", team: "Bangladesh", inn: 2, line: 70.5 }), { v: 80, state: "live", verdict: "cleared" });
  assert.deepEqual(fancyStanding(testM, { key: "team_total_runs", team: "Bangladesh", inn: 1, line: 350.5 }), { v: 360, state: "final", verdict: "cleared" }, "BAN's 1st inns is over once they have a 2nd");
  assert.equal(fancyState(testM, { key: "team_total_runs", team: "Bangladesh" }), "live", "a Test match total stays live until the match ends");

  const chasing = { status: "live", fmt: "Test", innings: [
    { n: 1, team: "Bangladesh", runs: 272, wkts: 10 },
    { n: 2, team: "West Indies", runs: 244, wkts: 10 },
    { n: 3, team: "Bangladesh", runs: 142, wkts: 10 },
    { n: 4, team: "West Indies", runs: 51, wkts: 1 },
  ] };
  assert.deepEqual(fancyStanding(chasing, { key: "team_total_runs", team: "Bangladesh", inn: 2, line: 135.5 }), { v: 142, state: "final", verdict: "cleared" }, "BAN 142 in their 2nd inns, WI now chasing: over 135.5 is done");
});

test("a fancy side run line tagged bat_first voids once that side is bowling first; premium (untagged) stays live for both", () => {
  const m = chase();
  const voided = { v: null, state: "void", verdict: null };
  assert.deepEqual(fancyStanding(m, { key: "overs_6", team: "India", line: 40.5, bat_first: true }), voided, "India chasing: fancy 6-over run line is void");
  assert.deepEqual(fancyStanding(m, { key: "overs_10", team: "India", line: 70.5, batFirst: true }), voided);
  assert.deepEqual(fancyStanding(m, { key: "team_total_runs", team: "India", line: 40.5, bat_first: true }), voided, "fancy lambi also voids if they did not bat first");
  assert.deepEqual(fancyStanding(m, { key: "overs_6", team: "India", line: 40.5 }), { v: 42, state: "live", verdict: "cleared" }, "premium / untagged: India's chase so-far still counts");
  assert.deepEqual(fancyStanding(m, { key: "team_total_fours", team: "India", line: 10.5 }), { v: 4, state: "live", verdict: null }, "premium fours have no batting-order condition");
  assert.equal(fancyStanding(m, { key: "overs_6", team: "New Zealand", line: 40.5, bat_first: true }), null, "NZ batted first and are past 6 overs: session so-far is gone, not void");
  assert.deepEqual(fancyStanding(m, { key: "team_total_runs", team: "New Zealand", line: 180.5, bat_first: true }), { v: 198, state: "final", verdict: "cleared" }, "NZ batted first: fancy lambi still scores");
  assert.equal(fancyStanding({ status: "live", innings: [] }, { key: "overs_6", team: "India", line: 40.5, bat_first: true }), null, "before an innings starts, do not void yet");
});

test("a Test team's 2nd innings so-far is that side's own second turn, not the match's 4th innings number", () => {
  const m = { innings: [
    { n: 1, team: "West Indies", runs: 400, fours: 40, sixes: 5, wkts: 10 },
    { n: 2, team: "Bangladesh", runs: 360, fours: 30, sixes: 4, wkts: 10 },
    { n: 3, team: "West Indies", runs: 200, fours: 20, sixes: 2, wkts: 10 },
    { n: 4, team: "Bangladesh", runs: 80, fours: 8, sixes: 1, wkts: 3 },
  ], players: [] };
  assert.equal(liveMarket(m, "team_total_runs", "Bangladesh"), 440); // 360 + 80
  assert.equal(liveMarket(m, "team_total_runs", "Bangladesh", 1), 360);
  assert.equal(liveMarket(m, "team_total_runs", "Bangladesh", 2), 80);
  assert.equal(liveMarket(m, "team_total_runs", "West Indies", 2), 200);
});

test("fancyStanding: the same so-far / Cleared / Missed a player prop gets, from the innings totals (hand-computed)", () => {
  const m = chase();
  assert.equal(m.fmt, "T20");
  assert.deepEqual(fancyStanding(m, { key: "team_total_runs", team: "India", line: 40.5 }), { v: 42, state: "live", verdict: "cleared" }, "India 42 already past 40.5 while they bat");
  assert.deepEqual(fancyStanding(m, { key: "team_total_runs", team: "India", line: 50.5 }), { v: 42, state: "live", verdict: null }, "42 of 50.5 is still to play for");
  assert.deepEqual(fancyStanding(m, { key: "team_total_runs", team: "New Zealand", line: 200.5 }), { v: 198, state: "final", verdict: "missed" }, "NZ 198 all they will make, under 200.5");
  assert.deepEqual(fancyStanding(m, { key: "team_total_runs", team: "New Zealand", line: 180.5 }), { v: 198, state: "final", verdict: "cleared" });
  assert.deepEqual(fancyStanding(m, { key: "first_innings_runs", line: 180.5 }), { v: 198, state: "final", verdict: "cleared" }, "the first innings is over once India have begun");
  assert.deepEqual(fancyStanding(m, { key: "match_runs", line: 250.5 }), { v: 240, state: "live", verdict: null }, "a whole-match total stays live until the match ends");
  assert.equal(fancyStanding(m, { key: "team_total_runs", team: "India", inn: 2, line: 40.5 }), null, "India have not batted a second innings");

  const testM = { status: "live", fmt: "Test", innings: [
    { n: 1, team: "West Indies", runs: 400, wkts: 10 },
    { n: 2, team: "Bangladesh", runs: 360, wkts: 10 },
    { n: 3, team: "West Indies", runs: 200, wkts: 10 },
    { n: 4, team: "Bangladesh", runs: 80, wkts: 3 },
  ] };
  assert.deepEqual(fancyStanding(testM, { key: "team_total_runs", team: "Bangladesh", inn: 2, line: 135.5 }), { v: 80, state: "live", verdict: null }, "BAN's own 2nd inns, still batting, 80 of 135.5");
  assert.deepEqual(fancyStanding(testM, { key: "team_total_runs", team: "Bangladesh", inn: 2, line: 70.5 }), { v: 80, state: "live", verdict: "cleared" });
  assert.deepEqual(fancyStanding(testM, { key: "team_total_runs", team: "Bangladesh", inn: 1, line: 350.5 }), { v: 360, state: "final", verdict: "cleared" }, "BAN's 1st inns is over once they have a 2nd");
  assert.equal(fancyState(testM, { key: "team_total_runs", team: "Bangladesh" }), "live", "a Test match total stays live until the match ends");

  const chasing = { status: "live", fmt: "Test", innings: [
    { n: 1, team: "Bangladesh", runs: 272, wkts: 10 },
    { n: 2, team: "West Indies", runs: 244, wkts: 10 },
    { n: 3, team: "Bangladesh", runs: 142, wkts: 10 },
    { n: 4, team: "West Indies", runs: 51, wkts: 1 },
  ] };
  assert.deepEqual(fancyStanding(chasing, { key: "team_total_runs", team: "Bangladesh", inn: 2, line: 135.5 }), { v: 142, state: "final", verdict: "cleared" }, "BAN 142 in their 2nd inns, WI now chasing: over 135.5 is done");
});

test("last wicket is the latest fall, not the last dismissed batter in batting order", () => {
  const m = chase();
  const nzBatting = { ...m, teams: m.teams.map((t) => ({ ...t, batting: t.name === "New Zealand" })) };
  const board = liveBoard(nzBatting);
  assert.deepEqual(board.batters.map((p) => p.name), ["Daryl Mitchell", "Bevon Jacobs"]);
  assert.equal(board.lastWicket.name, "Finn Allen"); // 3-104, after Seifert 1-5 and Phillips 2-64
});

test("onNow is true for a not-out batter at the crease or the current bowler, not for anyone else", () => {
  const m = chase();
  const nzBatting = { ...m, teams: m.teams.map((t) => ({ ...t, batting: t.name === "New Zealand" })) };
  assert.equal(onNow(nzBatting, "Daryl Mitchell"), true);
  assert.equal(onNow(nzBatting, "Bevon Jacobs"), true);
  assert.equal(onNow(nzBatting, "Finn Allen"), false); // already out
  // only one current bowler: clear any earlier current flag so the board picks this one
  const players = (nzBatting.players || []).map((p) => (p.wickets != null || p.conceded != null ? { ...p, current: false } : p));
  players.push({ name: "Jasprit Bumrah", team: "India", wickets: 1, conceded: 20, current: true });
  assert.equal(onNow({ ...nzBatting, players }, "Jasprit Bumrah"), true);
  assert.equal(onNow(null, "Daryl Mitchell"), false);
});

test("without the match page the card still keeps the board on the batting side", () => {
  const row = parseSchedule(pageHtml({ [FIXTURE]: [nzInd] }))[0];
  const m = buildMatch(row, null, parseCardPage(nzIndCard));
  assert.equal(teamScore(m, "India").display, "7/0 (0.2 ov)", "schedule score when the match page is down");
  assert.deepEqual(liveBoard(m).batters.map((p) => p.name), ["Vaibhav Sooryavanshi", "Abhishek Sharma"]);
});

test("without the scorecard the match page alone still gives the pair, rates and the current innings", () => {
  const row = parseSchedule(pageHtml({ [FIXTURE]: [nzInd] }))[0];
  const m = buildMatch(row, parseMatchPage(nzIndLive), null);
  assert.equal(hasCard(m), false);
  assert.deepEqual(m.innings.map((i) => [i.n, i.team, i.runs]), [[2, "India", 42]]);
  assert.deepEqual(liveBoard(m).batters.map((p) => p.name), ["Vaibhav Sooryavanshi", "Abhishek Sharma"]);
  assert.equal(liveBoard(m).crr, 25.2);
});

test("with neither page the schedule row stands as it is", () => {
  const row = parseSchedule(pageHtml({ [FIXTURE]: [nzInd] }))[0];
  const m = buildMatch(row, null, null);
  assert.equal(m.status, "live");
  assert.equal(teamScore(m, "India").display, "7/0 (0.2 ov)");
  assert.equal(liveBoard(m), null);
});

test("a priced match that has not started stays upcoming even with both pages", () => {
  const row = parseSchedule(pageHtml({ [FIXTURE]: [{ team1: "Afghanistan", team2: "Zimbabwe", t: Date.parse("2026-10-27T14:30:00Z"), status: 0, mf: "13TM" }] }))[0];
  const m = buildMatch(row, parseMatchPage(pageHtml({ [LIVE]: { team1_f_n: "Afghanistan", team2_f_n: "Zimbabwe", score1: "0-0", over1: "0.0", rt: "Afghanistan" } })), null);
  assert.equal(m.status, "upcoming");
  assert.equal(teamScore(m, "Afghanistan").display, "");
});

test("liveForFixture matches team names within the start window", () => {
  const rows = parseSchedule(pageHtml({ [FIXTURE]: [
    { team1: "Netherlands", team2: "Oman", s1: "145-4", o1: "32.2", t: Date.parse("2026-10-27T09:00:00Z"), status: 1, mf: "14VC" },
    { team1: "Afghanistan", team2: "Zimbabwe", t: Date.parse("2026-10-27T14:30:00Z"), status: 0, mf: "13TM" },
  ] }));
  const doc = { matches: rows };
  const hit = liveForFixture(doc, { a: "Netherlands", b: "Oman", start: "2026-10-27T09:00:00Z" });
  assert.equal(hit?.id, "14VC");
  assert.equal(teamScore(hit, "Netherlands").display, "145/4 (32.2 ov)");
  const miss = liveForFixture(doc, { a: "Zimbabwe", b: "Afghanistan", start: "2026-10-27T14:30:00Z" });
  assert.equal(miss?.status, "upcoming");
  assert.equal(liveForFixture(doc, { a: "Spain", b: "Italy", start: "2026-10-27T09:00:00Z" }), null);
});

test("mergeBoardLive fills priced gaps; Source A totals win", () => {
  const board = {
    generated_at_utc: "2026-11-15T12:00:00Z",
    matches: [{
      id: "board-in-india-v-england", status: "live", fmt: "T20", start: "2026-11-15T10:00:00Z", source: "board",
      teams: [{ name: "India", runs: 145, wkts: 3, display: "145/3" }, { name: "England", display: "" }],
    }],
  };
  const empty = mergeBoardLive({ matches: [] }, board);
  assert.equal(empty.matches.length, 1);
  assert.equal(empty.boardAsOf, "2026-11-15T12:00:00Z");
  assert.equal(liveForFixture(empty, { a: "India", b: "England", start: "2026-11-15T10:00:00Z", fmt: "T20" })?.teams[0].runs, 145);
  const sourceWins = mergeBoardLive({
    matches: [{
      id: "src", status: "live", fmt: "T20", start: "2026-11-15T10:00:00Z",
      teams: [{ name: "India", runs: 150, wkts: 2, display: "150/2" }, { name: "England", display: "" }],
    }],
  }, board);
  assert.equal(sourceWins.matches.length, 1);
  assert.equal(sourceWins.matches[0].id, "src");
});

test("multi-format bilateral tour (T20 / ODI / Test): live and books stay on their own format", () => {
  // Real tours mix only these three (e.g. IND in NZ: ODIs then Tests). Hundred / T10 / O60 are other tournaments, not tour legs.
  // Starts ~4.8 days apart: inside a naïve Test 6-day window, outside the 14 h limited-overs window.
  const a = "New Zealand", b = "India";
  const liveOf = (fmt, start, id) => ({
    id, status: "live", fmt, start,
    teams: [{ name: a, display: "167/8 (37.0 ov)", runs: 167, wkts: 8 }, { name: b, display: "", runs: null, wkts: null }],
  });
  const fxOf = (fmt, start) => ({ a, b, start, fmt });
  const pairs = [
    ["T20", "ODI"], ["ODI", "T20"],
    ["T20", "Test"], ["Test", "T20"],
    ["ODI", "Test"], ["Test", "ODI"], // prod: 2026-11-15 ODI Bay Oval + 2026-11-19 Test Basin Reserve, same 167/8 painted
  ];
  const liveStart = "2026-11-15T02:00:00.000Z";
  const laterStart = "2026-11-19T22:00:00.000Z";
  for (const [liveFmt, laterFmt] of pairs) {
    const live = liveOf(liveFmt, liveStart, `live-${liveFmt}`);
    const liveFx = fxOf(liveFmt, liveStart);
    const laterFx = fxOf(laterFmt, laterStart);
    assert.equal(liveForFixture({ matches: [live] }, liveFx)?.id, live.id, `${liveFmt} finds itself`);
    assert.equal(liveForFixture({ matches: [live] }, laterFx), null, `live ${liveFmt} must not paint later ${laterFmt}`);
    const books = bookFixtures({ events: [{ match: `${a} vs ${b}`, start_utc: liveStart, fmt: liveFmt }] });
    assert.equal(fixtureInBooks(books, liveFx), true, `${liveFmt} books match ${liveFmt} fixture`);
    assert.equal(fixtureInBooks(books, laterFx), false, `${liveFmt} books must not mark later ${laterFmt}`);
    assert.equal(pricedLive([live, { ...live, id: `later-${laterFmt}`, status: "upcoming", fmt: laterFmt, start: laterStart }], books).map((m) => m.id).join(), live.id,
      `pricedLive keeps only the ${liveFmt}`);
  }
  // Same format: Test day-restamp still matches; consecutive ODIs days apart do not via live fallback
  const testLive = liveOf("Test", "2026-11-15T02:00:00.000Z", "test-d1");
  assert.equal(liveForFixture({ matches: [testLive] }, fxOf("Test", "2026-11-18T02:00:00.000Z"))?.id, "test-d1", "Test day-4 start still finds day-1 live");
  const odiLive = liveOf("ODI", liveStart, "odi-1");
  assert.equal(liveForFixture({ matches: [odiLive] }, fxOf("ODI", laterStart)), null, "next ODI of the series must not inherit today's live score");
  const testCard = { id: "t", status: "live", fmt: "Test", start: laterStart, teams: [{ name: a }, { name: b }], players: [], card: [] };
  const odiLine = { pid: "p1", player: "X", team: a, stat: "runs", line: 20.5, fmt: "ODI", match: `${a} vs ${b}`, start_utc: liveStart, books: [{ source: "x", over: 1.9, under: 1.9 }] };
  assert.equal(settleLines(testCard, [odiLine]).length, 0, "ODI book line does not settle on the Test");
});

test("a so-far number says when it can no longer move: dismissed, or innings / spell over (hand-computed)", () => {
  const m = chase();
  const state = (name, stat) => liveState(m, livePlayer(m, name, stat), stat);
  assert.equal(liveStat(livePlayer(m, "Glenn Phillips", "runs"), "runs"), 17);
  assert.equal(state("Glenn Phillips", "runs"), "out"); // c & b Axar Patel: 17 stays 17
  assert.equal(state("Glenn Phillips", "balls"), "out");
  assert.equal(state("Daryl Mitchell", "runs"), "final"); // not out, but New Zealand's 20 overs are done
  assert.equal(state("Vaibhav Sooryavanshi", "runs"), "live"); // India are batting
  assert.equal(state("Arshdeep Singh", "wickets"), "final"); // bowled at New Zealand, whose innings is over
  assert.equal(state("Adam Milne", "wickets"), "live"); // bowling to India, who are still batting; 0.4 ov of 4.0
  assert.equal(state("Adam Milne", "runs"), "live", "other stats never claim a finish");
  const quota = { ...m, players: [{ name: "Jacob Duffy", team: "New Zealand", wickets: 2, conceded: 31, ballsBowled: 24 }] };
  assert.equal(liveState(quota, quota.players[0], "wickets"), "final"); // four overs bowled in a T20
  assert.equal(liveState({ ...quota, fmt: "Test" }, quota.players[0], "wickets"), "live");
  assert.equal(liveState({ ...m, status: "final" }, livePlayer(m, "Adam Milne", "wickets"), "wickets"), "final");
  assert.equal(liveState({ ...m, fmt: "Test" }, livePlayer(m, "Glenn Phillips", "runs"), "runs"), "live", "a Test batter can bat again");
});

test("an all-rounder's batting and bowling rows are told apart by the stat", () => {
  const m = { players: [
    { name: "Axar Patel", team: "India", runs: 5, balls: 3, out: false, catches: 1, stumpings: 0 },
    { name: "Axar Patel", team: "India", wickets: 1, conceded: 36, ballsBowled: 24, catches: 1, stumpings: 0 },
  ] };
  assert.equal(livePlayer(m, "Axar Patel"), null, "no stat, two rows: ambiguous");
  assert.equal(liveStat(livePlayer(m, "Axar Patel", "runs"), "runs"), 5);
  assert.equal(liveStat(livePlayer(m, "Axar Patel", "wickets"), "wickets"), 1);
  assert.equal(liveStat(livePlayer(m, "Axar Patel", "balls_bowled"), "balls_bowled"), 24);
  assert.equal(liveStat(livePlayer(m, "Axar Patel", "points"), "points"), 35, "5 runs + 20×1 wicket + 10×1 catch");
});

test("points still merges a bat row and a bowl row when one id is the source's and the other is the printed name", () => {
  const m = { players: [
    { id: "Axar Patel", name: "Axar Patel", team: "India", runs: 5, balls: 3, out: false, catches: 1, stumpings: 0 },
    { id: "8415", name: "Axar Patel", team: "India", wickets: 3, conceded: 20, ballsBowled: 24, catches: 1, stumpings: 0 },
  ] };
  assert.equal(liveStat(livePlayer(m, "Axar Patel", "wickets"), "wickets"), 3);
  assert.equal(liveStat(livePlayer(m, "Axar Patel", "points"), "points"), 75, "5 + 20×3 + 10 catch; mixed ids still one person");
  assert.equal(liveStat(livePlayer(m, "Axar Patel", "points", "", "8415"), "points"), 75, "source id hits the bowl row only; the same-name bat row is still merged");
});

test("the batting side is the page's first team, whatever the other fields say (a first innings, 9 down, the other side named in rt)", () => {
  const html = pageHtml({ [LIVE]: {
    team1_f_n: "Pakistan", team2_f_n: "Sri Lanka", team1short: "PAK", team2short: "SL", rt: "Sri Lanka", inning: 1, status: 1,
    score1: "93-9", over1: "23.4", score2: "", over2: "", comment1: "SL opt to Bowl",
    player_full_name1: "Shaheen Afridi", run1: "0", ball1: "(4)", four1: "0", six1: "0", os1: 1, os2: 0,
    player_full_name2: "Naseem Shah", run2: "1", ball2: "(3)", four2: "0", six2: "0",
    bowler_full_name: "Dilshan Madushanka", bwr: "3-20", bover: "5.0", partnerruns: 1, partnerballs: 3,
  } });
  const m = parseMatchPage(html);
  assert.deepEqual(m.teams.map((t) => [t.name, t.batting]), [["Pakistan", true], ["Sri Lanka", false]]);
  assert.deepEqual(m.innings.map((i) => [i.team, i.runs, i.wkts]), [["Pakistan", 93, 9]]);
  assert.equal(livePlayer(m, "Shaheen Afridi").team, "Pakistan");
  assert.equal(livePlayer(m, "Dilshan Madushanka").team, "Sri Lanka");
  assert.deepEqual(liveBoard(m).batters.map((p) => p.name), ["Shaheen Afridi", "Naseem Shah"]);
});

const XI = ["Kusal Mendis", "Pathum Nissanka", "Kamindu Mendis", "Charith Asalanka", "Janith Liyanage", "Dunith Wellalage", "Wanindu Hasaranga", "Dushmantha Chameera", "Maheesh Theekshana", "Eshan Malinga", "Asitha Fernando"];
const xiCard = (names) => parseCardPage(pageHtml({
  [CARD]: [{ c: "T", d: "", e: "0.0.0.0.0", b: names.map((_, i) => `P${i}`), a: [] }],
  [MAP]: { p: names.map((n, i) => ({ f_key: `P${i}`, n })), t: [{ f_key: "T", n: "Sri Lanka" }, { f_key: "U", n: "Pakistan" }] },
}));
const xiMatch = (names) => buildMatch({ id: "x", status: "upcoming", start: "", teams: [{ name: "Pakistan", abbr: "PAK" }, { name: "Sri Lanka", abbr: "SL" }] }, null, xiCard(names));

test("before the first ball the card is the batting XI, all yet to bat, and the match keeps it", () => {
  const card = xiCard(XI);
  assert.deepEqual(card.card.map((i) => [i.team, i.batters.length, i.yetToBat.length]), [["Sri Lanka", 0, 11]]);
  assert.equal(hasCard(xiMatch(XI)), false, "no batting or bowling yet, so no scorecard to show");
  const sq = matchSquads(xiMatch(XI));
  assert.equal(sq.length, 1);
  assert.equal(sq[0].team, "Sri Lanka");
  assert.equal(sq[0].complete, true);
  assert.equal(sq[0].kind, "confirmed");
  assert.deepEqual(sq[0].players.map((p) => p.name), XI);
  assert.equal(xiMatch(XI).squads?.[0]?.players.length, 11, "buildMatch carries squads for the Preview tab");
});

test("a player is called out of the XI only when his side's eleven are all listed and he is not one of them", () => {
  const m = xiMatch(XI);
  assert.equal(playingXI(m).get("srilanka").complete, true);
  assert.equal(notInXI(m, "Kusal Mendis", "Sri Lanka"), false);
  assert.equal(notInXI(m, "Dasun Shanaka", "Sri Lanka"), true);
  assert.equal(notInXI(m, "WPUJC Vandersay", "Sri Lanka"), true);
  assert.equal(notInXI(m, "PBB Nissanka", "Sri Lanka"), false, "initials match the full name");
  assert.equal(notInXI(m, "Babar Azam", "Pakistan"), false, "the side that has not batted is not known yet");
  assert.equal(notInXI(xiMatch(XI.slice(0, 10)), "Dasun Shanaka", "Sri Lanka"), false, "ten names is not a full XI");
  assert.equal(notInXI(null, "Dasun Shanaka", "Sri Lanka"), false);
});

test("once a side has batted its XI is the batters and the yet to bat together", () => {
  const card = parseCardPage(pageHtml({
    [CARD]: [{ c: "T", d: "20/1(10", e: "0.0.0.0.0", b: ["P0.12.8.2.0.20.8.1.Q0", "P1.5.2.0.0", ...XI.slice(2).map((_, i) => `P${i + 2}`)], a: [] }],
    [MAP]: { p: [...XI.map((n, i) => ({ f_key: `P${i}`, n })), { f_key: "Q0", n: "Shaheen Afridi" }], t: [{ f_key: "T", n: "Sri Lanka" }, { f_key: "U", n: "Pakistan" }] },
  }));
  const m = buildMatch({ id: "x", status: "live", start: "", teams: [{ name: "Pakistan", abbr: "PAK" }, { name: "Sri Lanka", abbr: "SL" }] }, null, card);
  assert.equal(playingXI(m).get("srilanka").names.length, 11);
  assert.equal(notInXI(m, "Kusal Mendis", "Sri Lanka"), false);
  assert.equal(notInXI(m, "Dasun Shanaka", "Sri Lanka"), true);
});

test("BBL designated batter and confirmed participation override stale XI and team tags", () => {
  const a = "Melbourne Renegades", b = "Perth Scorchers";
  const marsh = { id: "marsh", name: "Mitchell Marsh", team: b, runs: 12, balls: 8 };
  const turner = { id: "turner", name: "Ashton Turner", team: b, runs: 2, balls: 4 };
  const eleven = XI.map((name, i) => ({ name, id: "X" + i }));
  const match = {
    series: "Big Bash League 2026-27", start: "2026-12-12T09:50Z", status: "live", fmt: "T20",
    teams: [{ name: a }, { name: b }], card: [{ team: a, xi: eleven }, { team: b, xi: eleven }],
    players: [marsh, turner],
    lines: [{ pid: "p-turner", stat: "runs", line: 60.5, notInXI: true, value: null }],
  };
  const line = { pid: "p-turner", player: "AJ Turner", book_name: "Ashton Turner", team: a, line: 60.5, stat: "runs" };
  assert.equal(linePlayerTeam(match, line), b);
  assert.equal(playerFixtureAt({ matches: [match] }, "2026-12-12T09:10Z", "T20", line)?.team, b, "the deep link still works if the quote closed");
  assert.equal(playerFixtureAt({ matches: [match] }, "2026-12-13T09:10Z", "T20", line), null);
  assert.equal(playerFixtureAt({ matches: [match, { ...match, start: "2026-12-12T10:50Z" }] }, "2026-12-12T09:10Z", "T20", line), null);
  assert.equal(lineNotIn(match, line), false, "stale server flag and wrong book side cannot rule out a batter");
  assert.equal(lineStanding(match, line)?.v, 2);
  assert.equal(notInXI(match, "MR Marsh", b, "marsh", "Mitchell Marsh"), false);
  assert.equal(notInXI({ ...match, players: [] }, "Mitchell Marsh", b, "marsh"), false, "11 names cannot exclude the designated batter");
  assert.equal(fixturePlayerTeam({ ...match, players: [], squads: [{ kind: "named", team: b, players: [marsh] }] }, "Mitchell Marsh"), "");
  assert.equal(fixturePlayerTeam({ ...match, players: [], squads: [{ kind: "confirmed", team: b, players: [marsh] }] }, "Mitchell Marsh"), b);
  assert.equal(fixturePlayerTeam({ ...match, players: [turner, { ...turner, id: "other", team: a }] }, "Ashton Turner"), "");
  assert.equal(fixturePlayerTeam({ ...match, players: [turner, { ...turner, id: "other", team: a }] }, "Ashton Turner", "turner"), b);
  const twelve = { ...match, card: [{ team: b, xi: [...eleven, { id: "marsh", name: "Mitchell Marsh" }] }] };
  assert.equal(notInXI(twelve, "Unlisted Player", b), true);
  assert.equal(notInXI({ ...match, series: "Women's Big Bash League", players: [] }, "Unlisted Player", b), true);
  assert.equal(notInXI({ ...match, start: "2025-12-12T09:50Z", players: [] }, "Unlisted Player", b), true);
});

test("a finished match is final: status 2, the winner as a team key, and the result line is its status", () => {
  const [m] = parseSchedule(pageHtml({ [FIXTURE]: [{ ...nzInd, status: 2, w: "O", winningTeam: "O", s2: "199-4", o2: "13.2", statusText: "", result: "IND Won by 6 wickets" }] }));
  assert.equal(m.status, "final");
  assert.equal(liveBlurb(m), "IND Won by 6 wickets");
  assert.equal(teamScore(m, "India").display, "199/4 (13.2 ov)");
  assert.equal(wantsCard(m, Date.parse("2026-10-27T10:30:00Z")), true, "its scorecard is still read, for the props on it");
  const [live] = parseSchedule(pageHtml({ [FIXTURE]: [{ ...nzInd, status: 1, w: -1, winningTeam: -1 }] }));
  assert.equal(live.status, "live", "-1 means nobody has won yet");
  const [innBreak] = parseSchedule(pageHtml({ [FIXTURE]: [{ ...nzInd, statusText: "Innings Break" }] }));
  assert.equal(liveBlurb(innBreak), "Innings Break");
});

test("overs come as 20.0 or (20.0): the score never shows doubled brackets", () => {
  const [m] = parseSchedule(pageHtml({ [FIXTURE]: [{ ...nzInd, o1: "(20.0)", o2: "(13.2)" }] }));
  assert.equal(m.teams[0].display, "198/3 (20.0 ov)");
  assert.equal(m.teams[1].display, "7/0 (13.2 ov)");
  const live = parseMatchPage(pageHtml({ [LIVE]: { team1_f_n: "Afghanistan", team2_f_n: "India", score1: "112-10", over1: "(35.5)", score2: "", over2: "" } }));
  assert.equal(live.teams[0].display, "112/10 (35.5 ov)");
  assert.equal(live.teams[0].overs, 35.5);
});

test("the striker is os1 / os2; st is a series-type code and says nothing about the pair", () => {
  const page = (extra) => pageHtml({ [LIVE]: { team1_f_n: "SBP", team2_f_n: "MIT", score1: "66-1", over1: "18.0", player_full_name1: "Faham ul Haq", run1: "17", ball1: "(33)", player_full_name2: "Hasan Raza", run2: "35", ball2: "(55)", ...extra } });
  const pair = (m) => m.players.filter((p) => p.runs != null).map((p) => [p.name, p.strike]);
  assert.deepEqual(pair(parseMatchPage(page({ st: "27", os1: 1, os2: 0 }))), [["Faham ul Haq", true], ["Hasan Raza", false]]);
  assert.deepEqual(pair(parseMatchPage(page({ st: "1", os1: 0, os2: 1 }))), [["Faham ul Haq", false], ["Hasan Raza", true]], "st = 1 no longer means the first batter");
  assert.deepEqual(pair(parseMatchPage(page({ st: "1" }))), [["Faham ul Haq", false], ["Hasan Raza", false]], "no marker, no striker");
});

test("a batter the card has out is not added again from a match page a beat behind", () => {
  const card = parseCardPage(pageHtml({
    [CARD]: [{ c: "U", d: "110/10(153", e: "0.0.0.0.0", b: ["A.29.33.2.0.80.90.1.Z", "B.0.5.0.0.110.153.1.Z"], a: [] }],
    [MAP]: { p: [{ f_key: "A", n: "Babar Azam" }, { f_key: "B", n: "Shaheen Afridi" }, { f_key: "Z", n: "Asitha Fernando" }], t: [{ f_key: "U", n: "Pakistan" }, { f_key: "T", n: "Sri Lanka" }] },
  }));
  const live = parseMatchPage(pageHtml({ [LIVE]: { team1_f_n: "Pakistan", team2_f_n: "Sri Lanka", score1: "109-9", over1: "25.2", player_full_name1: "Shaheen Afridi", run1: "0", ball1: "(4)", os1: 1, os2: 0 } }));
  const m = buildMatch({ id: "x", status: "live", start: "", teams: [{ name: "Pakistan", abbr: "PAK" }, { name: "Sri Lanka", abbr: "SL" }] }, live, card);
  assert.deepEqual(m.players.filter((p) => p.name === "Shaheen Afridi").map((p) => p.out), [true]);
});

test("a Test gives each side its innings together: a schedule row's s1 / s3, and the card when the pages show one", () => {
  const [m] = parseSchedule(pageHtml({ [FIXTURE]: [{ team1: "Afghanistan", team2: "India", s1: "152-10", o1: "58.4", s2: "564-8", o2: "127.0", s3: "112-10", o3: "35.5", s4: "", o4: "", status: 1, fo: "Test", mf: "10ZC", t: Date.parse("2026-10-27T04:00:00Z") }] }));
  assert.equal(m.teams[0].display, "152 & 112/10 (35.5 ov)");
  assert.equal(m.teams[0].runs, 112);
  assert.equal(m.teams[1].display, "564/8 (127.0 ov)");
  const card = parseCardPage(pageHtml({
    [CARD]: [{ c: "O", d: "564/8(762", e: "0.0.0.0.0", b: ["A.100.150.10.2"], a: [] }, { c: "Y", d: "152/10(352", e: "0.0.0.0.0", b: ["B.20.30.2.0"], a: [] }, { c: "Y", d: "112/10(215", e: "0.0.0.0.0", b: ["B.9.20.1.0"], a: [] }],
    [MAP]: { p: [{ f_key: "A", n: "Shubman Gill" }, { f_key: "B", n: "Rahmat Shah" }], t: [{ f_key: "O", n: "India" }, { f_key: "Y", n: "Afghanistan" }] },
  }));
  const live = parseMatchPage(pageHtml({ [LIVE]: { team1_f_n: "Afghanistan", team2_f_n: "India", score1: "112-10", over1: "(35.5)", score2: "", over2: "" } }));
  const row = { id: "x", status: "live", start: "", teams: [{ name: "Afghanistan", abbr: "AFG" }, { name: "India", abbr: "IND" }] };
  const built = buildMatch(row, live, card);
  assert.equal(teamScore(built, "Afghanistan").display, "152 & 112/10 (35.8 ov)".replace("35.8", "35.5"));
  assert.equal(teamScore(built, "India").display, "564/8 (127.0 ov)");
  assert.equal(teamScore(built, "Afghanistan").runs, 112);
});

test("the XI keeps the source's own ids, and a player with a linked id is matched by it exactly", () => {
  const m = xiMatch(XI);
  assert.deepEqual(playingXI(m).get("srilanka").ids, new Set(XI.map((_, i) => `P${i}`)));
  assert.equal(notInXI(m, "PWH de Silva", "Sri Lanka", "P6"), false, "Hasaranga is in the XI under his common name; the data knows him as PWH de Silva");
  assert.equal(notInXI(m, "PWH de Silva", "Sri Lanka", "ZZZ"), true, "linked, and his id is not among the eleven");
});

test("without a linked id a name alone never says 'not in': a shared surname could be him (BKG Mendis is Kusal Mendis)", () => {
  const m = xiMatch(XI); // two Mendises among the eleven: Kusal and Kamindu
  assert.equal(playingXI(m).get("srilanka").complete, true);
  assert.equal(notInXI(m, "BKG Mendis", "Sri Lanka"), false, "he is left unmarked");
  assert.equal(notInXI(m, "PHKD Mendis", "Sri Lanka"), false);
  assert.equal(notInXI(m, "Dasun Shanaka", "Sri Lanka"), true, "nobody of that surname in the eleven: marked");
});

test("an over line is cleared the moment the count passes it; a miss is only known once the count can't move", () => {
  assert.equal(lineVerdict(1, 0.5), "cleared"); // already hit his six
  assert.equal(lineVerdict(23, 22.5, "live"), "cleared");
  assert.equal(lineVerdict(0, 0.5, "live"), null, "still to play for");
  assert.equal(lineVerdict(17, 22.5, "live"), null);
  assert.equal(lineVerdict(17, 22.5, "out"), "missed", "dismissed on 17");
  assert.equal(lineVerdict(0, 0.5, "final"), "missed");
  assert.equal(lineVerdict(2, 2, "final"), "push", "a whole-number line met exactly");
  assert.equal(lineVerdict(2, 2, "live"), null);
  assert.equal(lineVerdict(null, 0.5, "out"), null);
});

test("a player is found by the name the books use: BKG Mendis is Kusal Mendis, and a first initial alone cannot tell the two Mendises apart", () => {
  const m = { players: [
    { name: "Kusal Mendis", team: "Sri Lanka", runs: 31, balls: 20, fours: 3, sixes: 2, out: false },
    { name: "Kamindu Mendis", team: "Sri Lanka", runs: 5, balls: 7, fours: 0, sixes: 0, out: true },
  ] };
  assert.equal(livePlayer(m, "BKG Mendis", "sixes"), null, "two K Mendises: the initials rule alone cannot choose");
  assert.equal(liveStat(livePlayer(m, "BKG Mendis", "sixes", "Kusal Mendis"), "sixes"), 2, "the books' name settles it");
  assert.equal(liveStat(livePlayer(m, "PHKD Mendis", "runs", "Kamindu Mendis"), "runs"), 5);
  assert.equal(lineVerdict(liveStat(livePlayer(m, "BKG Mendis", "sixes", "Kusal Mendis"), "sixes"), 0.5), "cleared", "he has hit his six");
  assert.equal(livePlayer(m, "Dasun Shanaka", "runs", "Dasun Shanaka"), null, "a name nobody has is no match");
});

// ---- a finished match the schedule page no longer lists: read from its own match page, found through our schedule file
const pkSl = pageHtml({ [LIVE]: {
  team1_f_n: "Sri Lanka", team2_f_n: "Pakistan", team1short: "SL", team2short: "PAK", inning: 2, status: 2, score1: "114-2", over1: "(18.1)", score2: "110-10", over2: "(25.3)",
  B: "Sri Lanka won by 8 wickets \u{1F3C6}", comment1: "", player_full_name1: "Kusal Mendis", run1: "62", ball1: "(60)", four1: "6", six1: "2", os1: 1,
} });
const SCHEDULE_CSV = [
  "start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url,result",
  '2026-10-27T08:00Z,pak-vs-sl-5th-odi,ODI Tri Series in Pakistan 2026,ODI,male,Pakistan,Sri Lanka,"Gaddafi Stadium, Lahore",Live,/cricket-live-score/pak-vs-sl-5th-odi,',
  '2026-10-27T14:30Z,afg-vs-zim-1st-t20i,Afghanistan vs Zimbabwe in UAE 2026,T20,male,Afghanistan,Zimbabwe,"Sharjah Cricket Stadium, Sharjah",Upcoming,/cricket-live-score/afg-vs-zim-1st-t20i,',
  '2026-10-27T07:00Z,ind-vs-nz-3rd-t20i,India tour of New Zealand 2026,T20,male,New Zealand,India,"Hnry Stadium, Wellington",Completed,/cricket-live-score/ind-vs-nz-3rd-t20i,"India won by 5 runs, ""DLS"""',
].join("\n");

test("parseFixtureCsv reads quoted commas and quotes, and survives an empty file", () => {
  const rows = parseFixtureCsv(SCHEDULE_CSV);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].venue, "Gaddafi Stadium, Lahore");
  assert.equal(rows[0].result, "");
  assert.equal(rows[2].result, 'India won by 5 runs, "DLS"');
  assert.deepEqual([rows[1].match_id, rows[1].status, rows[1].url], ["afg-vs-zim-1st-t20i", "Upcoming", "/cricket-live-score/afg-vs-zim-1st-t20i"]);
  assert.deepEqual(parseFixtureCsv(""), []);
  assert.deepEqual(parseFixtureCsv("a,b\r\n1,2\r\n"), [{ a: "1", b: "2" }]);
});

test("a match page that says status 2 is final, with its result line; the schedule's word 'live' no longer beats it", () => {
  const m = parseMatchPage(pkSl);
  assert.equal(m.status, "final");
  assert.equal(m.summary, "Sri Lanka won by 8 wickets", "the trophy is dropped");
  const row = { id: "x", status: "live", start: "2026-10-27T08:00:00.000Z", teams: [{ name: "Pakistan", abbr: "Pakistan" }, { name: "Sri Lanka", abbr: "Sri Lanka" }], innings: [], players: [] };
  const b = buildMatch(row, m, null);
  assert.equal(b.status, "final");
  assert.equal(b.summary, "Sri Lanka won by 8 wickets");
  assert.deepEqual(b.teams.map((t) => t.display), ["110/10 (25.3 ov)", "114/2 (18.1 ov)"]);
  // a live match page (status 1) and a match not yet started (status 0) are unchanged
  assert.equal(parseMatchPage(pageHtml({ [LIVE]: { team1_f_n: "A", team2_f_n: "B", status: 1, score1: "10-0", over1: "(1.0)" } })).status, "live");
  assert.equal(parseMatchPage(pageHtml({ [LIVE]: { team1_f_n: "A", team2_f_n: "B", status: 0, score1: "0-0" } })).status, "upcoming");
});

test("unlistedRows: a priced match that began and is not on the schedule page comes back from our schedule file", () => {
  const now = Date.parse("2026-10-27T14:00:00Z"), sched = parseFixtureCsv(SCHEDULE_CSV);
  const books = bookFixtures({ events: [{ match: "Pakistan vs Sri Lanka", start_utc: "2026-10-27T08:00:00Z" }, { match: "Afghanistan vs Zimbabwe", start_utc: "2026-10-27T14:30:00Z" },
    { match: "India vs New Zealand", start_utc: "2026-10-27T07:00:00Z" }, { match: "Namibia vs Ireland", start_utc: "2026-10-27T07:30:00Z" }, { match: "South Africa vs Australia", start_utc: "2026-10-24T08:30:00Z" }] });
  const listed = [{ id: "n", start: "2026-10-27T07:00:00.000Z", teams: [{ name: "New Zealand" }, { name: "India" }] }];
  const rows = unlistedRows(listed, books, sched, "https://src.test", now);
  assert.deepEqual(rows.map((r) => r.id), ["pak-vs-sl-5th-odi"], "NZ v India is listed; Afghanistan v Zimbabwe has not begun; no schedule row for Namibia; the old one has no schedule row");
  const [r] = rows;
  assert.deepEqual([r.status, r.fmt, r.start, r.url], ["live", "ODI", "2026-10-27T08:00:00.000Z", "https://src.test/cricket-live-score/pak-vs-sl-5th-odi"]);
  assert.deepEqual(r.teams.map((t) => t.name), ["Pakistan", "Sri Lanka"]);
  assert.ok(wantsCard(r, now), "its page is read");
  // a match our schedule file already calls Completed is final from the start, and the file's own result line is kept
  const done = unlistedRows([], books, sched, "", now).find((x) => x.id === "ind-vs-nz-3rd-t20i");
  assert.deepEqual([done.status, done.summary], ["final", 'India won by 5 runs, "DLS"']);
  assert.deepEqual(unlistedRows(listed, null, sched), []);
  assert.deepEqual(unlistedRows(listed, books, null, "", now).length, 0);
});

// 14 December 2026: six one-day games dropped off the source's schedule mid-match, our file marked them Completed with no result, and their stuck pages kept them
// "live" at the same score all afternoon
const DROPPED_ODI = [
  "start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url,result",
  "2026-12-14T03:30Z,dl-vs-goa-vhz,Vijay Hazare Trophy 2026,ODI,male,Delhi,Goa,Alur,Completed,/cricket-live-score/dl-vs-goa-vhz,",
  "2026-12-14T03:30Z,t20-dropped,Some T20 Cup 2026,T20,male,Alpha,Beta,Somewhere,Completed,/cricket-live-score/t20-dropped,",
].join("\n");

test("a one-day match the source dropped and our file calls Completed is over once its longest length has passed", () => {
  const sched = parseFixtureCsv(DROPPED_ODI);
  const books = bookFixtures({ events: [{ match: "Delhi vs Goa", start_utc: "2026-12-14T03:30:00Z" }, { match: "Alpha vs Beta", start_utc: "2026-12-14T03:30:00Z" }] });
  const at = (iso) => Object.fromEntries(unlistedRows([], books, sched, "", Date.parse(iso)).map((r) => [r.id, [r.status, !!r.overdue]]));
  assert.deepEqual(at("2026-12-14T08:00:00Z"), { "dl-vs-goa-vhz": ["live", false], "t20-dropped": ["live", false] }, "still within a day's play: the page decides");
  assert.deepEqual(at("2026-12-14T10:00:00Z"), { "dl-vs-goa-vhz": ["live", false], "t20-dropped": ["final", true] }, "a T20 is past six hours");
  assert.deepEqual(at("2026-12-14T14:00:00Z"), { "dl-vs-goa-vhz": ["final", true], "t20-dropped": ["final", true] }, "a 50-over game is past ten hours");
  assert.equal(maxPlayMs("FC"), 5 * 24 * 3600e3);
  assert.equal(maxPlayMs("Test"), 6 * 24 * 3600e3);
  // the card its stuck page builds is shown as over, without the mid-match line; a result line is kept
  assert.deepEqual(closeOverdue({ status: "live", session: "Innings break", summary: "Innings Break" }), { status: "final", session: "", summary: "" });
  assert.deepEqual(closeOverdue({ status: "live", session: "", summary: "Goa won by 4 wickets" }).summary, "Goa won by 4 wickets");
  const done = { status: "final", summary: "x" };
  assert.equal(closeOverdue(done), done);
});

test("isPastMaxLength: one clock cap for every format, from a feed, schedule or state row", () => {
  const now = Date.parse("2026-12-16T15:00:00Z"), ago = (h) => new Date(now - h * 3600e3).toISOString();
  assert.equal(isPastMaxLength({ start: ago(10.5), fmt: "ODI" }, now), true);
  assert.equal(isPastMaxLength({ start: ago(9.5), fmt: "ODI" }, now), false, "two hours past a full day are left for rain");
  assert.equal(isPastMaxLength({ start_utc: ago(6.5), format: "T20" }, now), true, "a schedule row");
  assert.equal(isPastMaxLength({ start_utc: ago(5.5), fmt: "Hundred" }, now), false, "a state row");
  assert.equal(isPastMaxLength({ start: ago(4 * 24), fmt: "Test" }, now), false);
  assert.equal(isPastMaxLength({ start: ago(5 * 24 + 1), fmt: "FC" }, now), true);
  assert.equal(isPastMaxLength({ start: ago(5 * 24 + 1), fmt: "Test" }, now), false, "a Test keeps its six days");
  assert.equal(isPastMaxLength({ start: "soon", fmt: "ODI" }, now), false, "no usable start: never closed by the clock");
});

// 15 December 2026: a four-day game of 10 December was still in play on the 15th. Our file still called it Live and a book still priced it, though the
// source had finished it; and right after a restart a finished one-day game came back live with no score before its page was read
const STALE_LIVE = [
  "start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url,result",
  "2026-12-10T08:00Z,saa-vs-enga,England Lions tour 2026,FC,male,South Africa A,England Lions,Somewhere,Live,/cricket-live-score/saa-vs-enga,",
  "2026-12-15T03:15Z,uae-vs-kuw,Some ODI Series 2026,ODI,male,UAE,Kuwait,Somewhere,Completed,/cricket-live-score/uae-vs-kuw,",
  "2026-12-15T08:00Z,live-odi,Some ODI Series 2026,ODI,male,Gamma,Delta,Somewhere,Live,/cricket-live-score/live-odi,",
].join("\n");

test("a match our file still calls Live is over past its longest length, and a guessed live row is marked", () => {
  const sched = parseFixtureCsv(STALE_LIVE);
  const books = bookFixtures({ events: [{ match: "South Africa A vs England Lions", start_utc: "2026-12-10T08:00:00Z" }, { match: "UAE vs Kuwait", start_utc: "2026-12-15T03:15:00Z" }, { match: "Gamma vs Delta", start_utc: "2026-12-15T08:00:00Z" }] });
  const at = (iso) => Object.fromEntries(unlistedRows([], books, sched, "", Date.parse(iso)).map((r) => [r.id, [r.status, !!r.overdue, !!r.guessed]]));
  assert.deepEqual(at("2026-12-15T12:00:00Z"), { "saa-vs-enga": ["final", true, false], "uae-vs-kuw": ["live", false, true], "live-odi": ["live", false, false] });
  assert.deepEqual(at("2026-12-14T12:00:00Z")["saa-vs-enga"], ["live", false, false], "on its fifth day it may still be on");
});

// 13 December 2026: a first-class match of 17 December was served as in play, from book listings of the same sides four and five days earlier
const LATER_FC = [
  "start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url,result",
  '2026-12-17T08:00Z,war-vs-wp-fc,CSA 4-Day 2026,FC,male,Warriors,Western Province,"St George\'s Park, Gqeberha",Upcoming,/cricket-live-score/war-vs-wp-fc,',
].join("\n");
const listing = (start) => ({ events: [{ match: "Western Province vs Warriors", start_utc: start }] });

test("a match we list for a later day is never live, however a book dated it", () => {
  const sched = parseFixtureCsv(LATER_FC), now = Date.parse("2026-12-13T10:30:00Z");
  for (const start of ["2026-12-12T08:00:00Z", "2026-12-13T08:00:00Z", "2026-12-17T08:00:00Z"]) assert.deepEqual(unlistedRows([], bookFixtures(listing(start)), sched, "", now), [], start);
  const fixture = { a: "Warriors", b: "Western Province", start: "2026-12-17T08:00Z", fmt: "FC" };
  assert.equal(fixtureInBooks(bookFixtures(listing("2026-12-13T08:00:00Z")), fixture), false, "the earlier game does not price this one");
  assert.equal(sameFixture({ match: "Western Province vs Warriors", start_utc: "2026-12-13T08:00:00Z" }, fixture), false, "nor show its lines on this page");
});

test("a Test or first-class match still finds its own lines on later days, and one a book dated a day early", () => {
  const sched = parseFixtureCsv(LATER_FC), fixture = { a: "Warriors", b: "Western Province", start: "2026-12-17T08:00Z", fmt: "FC" };
  for (const [start, now] of [["2026-12-20T08:00:00Z", "2026-12-20T10:00:00Z"], ["2026-12-16T08:00:00Z", "2026-12-17T10:00:00Z"]]) {
    const [row] = unlistedRows([], bookFixtures(listing(start)), sched, "", Date.parse(now));
    assert.deepEqual([row?.id, row?.status], ["war-vs-wp-fc", "live"], start);
    assert.ok(fixtureInBooks(bookFixtures(listing(start)), fixture), start);
    assert.ok(sameFixture({ match: "Western Province vs Warriors", start_utc: start }, fixture), start);
  }
  // a listing that says it is first-class keeps its place when our start is moved on to a later day
  assert.ok(sameFixture({ match: "Western Province vs Warriors", start_utc: "2026-12-14T08:00:00Z", fmt: "FC" }, fixture));
});

test("notBeforeStart: a scoreless card well ahead of its start reads upcoming; the toss and a restamped Test in play stay live", () => {
  const now = Date.parse("2026-12-13T10:30:00Z");
  const card = (start, display) => ({ status: "live", session: "Stumps", start, teams: [{ name: "A", ...(display ? { display } : {}) }, { name: "B" }] });
  const early = notBeforeStart(card("2026-12-17T08:00:00Z"), now);
  assert.deepEqual([early.status, early.session], ["upcoming", ""]);
  assert.equal(notBeforeStart(card("2026-12-13T11:00:00Z"), now).status, "live", "the toss");
  assert.equal(notBeforeStart(card("2026-12-14T04:00:00Z", "231-4"), now).status, "live", "a source may restamp a Test to its next day while it is on");
});

// --- the identity table: ids first, names only as the fallback ---
const NZ_IND = { players: [
  { id: "DBT", name: "Vaibhav Sooryavanshi", team: "India", runs: 45, balls: 19, fours: 4, sixes: 3, out: false },
  { id: "YL", name: "Avishka Fernando", team: "Sri Lanka", runs: 16, balls: 17, fours: 2, sixes: 0, out: false },
  { id: "1JR", name: "Asitha Fernando", team: "Sri Lanka", runs: null, balls: null, wickets: 1, conceded: 30, ballsBowled: 18, out: false },
] };
const IDN = identityIndex({ v: 1, s: { "470f446b": "DBT", "9550470d": "YL", "de3d549a": "1JR" }, b: { "5d1e7582": ["Kusal Mendis"] } });

test("the id finds a player whose name the data and the source spell differently (V Suryavanshi is Vaibhav Sooryavanshi, WIA Fernando is Avishka Fernando)", () => {
  assert.equal(livePlayer(NZ_IND, "V Suryavanshi", "runs"), null, "by name alone: Suryavanshi is not Sooryavanshi");
  assert.equal(livePlayer(NZ_IND, "WIA Fernando", "runs"), null, "by name alone: W is not A");
  const v = livePlayer(NZ_IND, "V Suryavanshi", "runs", "", IDN.sourceOf("470f446b"), IDN.isLinked);
  assert.deepEqual([liveStat(v, "runs"), liveStat(v, "balls"), liveStat(v, "fours"), liveStat(v, "sixes")], [45, 19, 4, 3]);
  assert.equal(liveStat(livePlayer(NZ_IND, "WIA Fernando", "runs", "", IDN.sourceOf("9550470d"), IDN.isLinked), "runs"), 16);
});

test("a linked player who has not batted is not mistaken for a namesake the table knows (AM Fernando is not Avishka Fernando)", () => {
  assert.equal(livePlayer(NZ_IND, "AM Fernando", "runs").name, "Avishka Fernando", "the name rule alone takes the first A Fernando it finds");
  assert.equal(livePlayer(NZ_IND, "AM Fernando", "runs", "", "1JR", IDN.isLinked), null, "he is 1JR and has no batting row; YL is somebody else");
  assert.equal(liveStat(livePlayer(NZ_IND, "AM Fernando", "wickets", "", "1JR", IDN.isLinked), "wickets"), 1);
});

test("two rows with his id (a Test, two innings) are ambiguous, as two rows with his name are", () => {
  const test = { players: [{ id: "N0", name: "Sahibzada Farhan", team: "Pakistan", runs: 12, out: true }, { id: "N0", name: "Sahibzada Farhan", team: "Pakistan", runs: 40, out: false }] };
  assert.equal(livePlayer(test, "Sahibzada Farhan", "runs", "", "N0"), null);
});

test("the books' names from the table settle two Mendises when the line carries no book name of its own", () => {
  const m = { players: [
    { name: "Kusal Mendis", team: "Sri Lanka", runs: 31, balls: 20, fours: 3, sixes: 2, out: false },
    { name: "Kamindu Mendis", team: "Sri Lanka", runs: 5, balls: 7, fours: 0, sixes: 0, out: true },
  ] };
  assert.equal(liveStat(livePlayer(m, "BKG Mendis", "sixes", IDN.bookNames("5d1e7582")), "sixes"), 2);
  assert.equal(livePlayer(m, "BKG Mendis", "sixes", IDN.bookNames("nobody")), null);
});

test("notInXI by the table's id: linked and absent is out; the same name spelled differently by the source is still in", () => {
  const m = xiMatch(XI); // ids P0.. in the order of XI; Hasaranga is P6
  assert.equal(notInXI(m, "PWH de Silva", "Sri Lanka", "P6", ""), false);
  assert.equal(notInXI(m, "PWH de Silva", "Sri Lanka", "N0", ""), true);
});

// --- lines settled on the server: where every priced line stands, found by id through the identity table ---
const PRICED = (pid, player, team, stat, line, extra = {}) => ({ pid, player, team, fmt: "T20", stat, line, match: "New Zealand vs India", start_utc: "2026-10-27T07:00:00Z", books: [{ source: "bet365", kind: "bookmaker", over: 1.9, under: 1.9 }], ...extra });
const CHASE_IDN = identityIndex({ v: 1, s: { s1: "SOO" } });

test("settleLines: every priced line of a live match gets its value, state and verdict (hand-computed from the card)", () => {
  const m = chase(), at = (lines, idn) => settleLines(m, lines, idn);
  const lines = [
    PRICED("a1", "Finn Allen", "New Zealand", "runs", 30.5), // 40 off 25, lbw: dismissed on 40, over 30.5 already cleared
    PRICED("a1", "Finn Allen", "New Zealand", "sixes", 3.5), // 3 sixes and out: the count cannot reach 4
    PRICED("m1", "Daryl Mitchell", "New Zealand", "runs", 89), // 89 not out when New Zealand's 20 overs ended: exactly the line
    PRICED("m1", "Daryl Mitchell", "New Zealand", "runs", 89.5), // one short
    PRICED("s1", "V Suryavanshi", "India", "runs", 25.5), // 13 off 5, India are batting: still to play for
    PRICED("s1", "V Suryavanshi", "India", "sixes", 0.5), // his one six clears 0.5 at once, whatever else happens
    PRICED("ar", "Arshdeep Singh", "India", "wickets", 1.5), // 2 wickets in a full 4-over spell
    PRICED("mi", "Adam Milne", "New Zealand", "wickets", 0.5), // 0 wickets after 0.4 overs of 4.0
  ];
  assert.deepEqual(at(lines, CHASE_IDN).map(({ pid, stat, line, value, state, verdict }) => [pid, stat, line, value, state, verdict]), [
    ["a1", "runs", 30.5, 40, "out", "cleared"],
    ["a1", "sixes", 3.5, 3, "out", "missed"],
    ["m1", "runs", 89, 89, "final", "push"],
    ["m1", "runs", 89.5, 89, "final", "missed"],
    ["s1", "runs", 25.5, 13, "live", null],
    ["s1", "sixes", 0.5, 1, "live", "cleared"],
    ["ar", "wickets", 1.5, 2, "final", "cleared"],
    ["mi", "wickets", 0.5, 0, "live", null],
  ]);
});

test("settleLines: the identity table finds the player the name rules cannot (V Suryavanshi is Vaibhav Sooryavanshi on the card)", () => {
  const m = chase(), lines = [PRICED("s1", "V Suryavanshi", "India", "runs", 25.5), PRICED("a1", "Finn Allen", "New Zealand", "runs", 30.5)];
  assert.deepEqual(settleLines(m, lines).map((x) => x.pid), ["a1"], "no table: only the player whose name agrees is placed");
  assert.deepEqual(settleLines(m, lines, CHASE_IDN).map((x) => [x.pid, x.value]), [["s1", 13], ["a1", 40]]);
  assert.deepEqual(settleLines(m, lines, identityIndex({ v: 1, s: { s1: "NOBODY" } })).map((x) => x.pid), ["a1"], "an id the card does not have is not guessed from the name");
});

test("settleLines: only this match's lines, not the series' next game or another pair of sides; a player with no row has no entry", () => {
  const m = chase();
  const lines = [
    PRICED("a1", "Finn Allen", "New Zealand", "runs", 12.5, { start_utc: "2026-10-30T07:00:00Z" }), // the next game between the same sides
    PRICED("a1", "Finn Allen", "New Zealand", "runs", 13.5, { match: "Pakistan vs Sri Lanka" }),
    PRICED("a1", "Finn Allen", "New Zealand", "runs", 14.5, { match: "India vs New Zealand", start_utc: "2026-10-27T10:30:00Z" }), // sides either way round, books 3.5 h off
    PRICED("sa", "Mitchell Santner", "New Zealand", "runs", 10.5), // not on the card yet
  ];
  assert.deepEqual(settleLines(m, lines).map((x) => [x.line, x.value]), [[14.5, 40]]);
  assert.deepEqual(settleLines(m, [], CHASE_IDN), []);
  assert.deepEqual(settleLines(m, undefined), []);
  assert.deepEqual(settleLines(null, lines), []);
});

test("settleLines: a player the named XI rules out has no value and is marked, and the books' name or the table's id keeps a namesake from being called out", () => {
  const m = xiMatch(XI);
  const lines = [
    PRICED("sh", "Dasun Shanaka", "Sri Lanka", "runs", 10.5, { match: "Pakistan vs Sri Lanka", start_utc: "" }),
    PRICED("bm", "BKG Mendis", "Sri Lanka", "runs", 20.5, { match: "Pakistan vs Sri Lanka", start_utc: "", book_name: "Kusal Mendis" }), // in the eleven under the books' name
    PRICED("hd", "PWH de Silva", "Sri Lanka", "runs", 15.5, { match: "Pakistan vs Sri Lanka", start_utc: "" }), // Hasaranga: P6
    PRICED("zz", "X Linked", "Sri Lanka", "runs", 5.5, { match: "Pakistan vs Sri Lanka", start_utc: "" }), // linked, and his id is not among the eleven
  ];
  const idn = identityIndex({ v: 1, s: { hd: "P6", zz: "ZZZ" } });
  assert.deepEqual(settleLines(m, lines, idn).map(({ pid, value, state, verdict, notInXI }) => [pid, value, state, verdict, notInXI]), [
    ["sh", null, "live", null, true],
    ["zz", null, "live", null, true],
  ]);
});

test("settleLines: in a finished match every number is final, found by the books' name, and a line met exactly is a push", () => {
  const row = { id: "x", status: "live", fmt: "ODI", start: "2026-10-27T08:00:00.000Z", teams: [{ name: "Pakistan", abbr: "PAK" }, { name: "Sri Lanka", abbr: "SL" }], innings: [], players: [] };
  const m = buildMatch(row, parseMatchPage(pkSl), null); // Kusal Mendis 62 (60), 6 fours, 2 sixes; the match page says status 2
  const line = (stat, ln, extra) => PRICED("bm", "BKG Mendis", "Sri Lanka", stat, ln, { fmt: "ODI", match: "Pakistan vs Sri Lanka", start_utc: "2026-10-27T08:00:00Z", book_name: "Kusal Mendis", ...extra });
  const got = settleLines(m, [line("runs", 49.5), line("runs", 62), line("runs", 62.5), line("sixes", 2), line("fours", 5.5), line("wickets", 0.5)]);
  assert.deepEqual(got.map(({ stat, line: ln, value, state, verdict }) => [stat, ln, value, state, verdict]), [
    ["runs", 49.5, 62, "final", "cleared"],
    ["runs", 62, 62, "final", "push"],
    ["runs", 62.5, 62, "final", "missed"],
    ["sixes", 2, 2, "final", "push"],
    ["fours", 5.5, 6, "final", "cleared"],
  ]);
});

test("lineStanding: the server's settled entry first, then the archive's stored result, then the browser's own reading, then the data's game", () => {
  const m = chase(), line = { pid: "s1", player: "V Suryavanshi", book_name: "", team: "India", stat: "runs", line: 25.5 };
  const served = { ...m, lines: [{ pid: "s1", stat: "runs", line: 25.5, value: 31, state: "out", verdict: "cleared" }] };
  assert.deepEqual(lineStanding(served, line, CHASE_IDN, { stored: 99, settled: 98 }), { v: 31, state: "out", verdict: "cleared" }, "the server's word beats everything else");
  assert.deepEqual(lineStanding(served, { ...line, line: 30.5 }, CHASE_IDN, { stored: 44 }), { v: 44, state: "final", verdict: "cleared" }, "no entry for this line: the stored result");
  assert.deepEqual(lineStanding(null, line, CHASE_IDN, { stored: 20 }), { v: 20, state: "final", verdict: "missed" }, "an old match: no live feed, no matching, the archive file's result");
  assert.deepEqual(lineStanding(null, { ...line, line: 20 }, CHASE_IDN, { stored: 20 }), { v: 20, state: "final", verdict: "push" });
  assert.deepEqual(lineStanding(m, line, CHASE_IDN), { v: 13, state: "live", verdict: null }, "a body with no settled lines: his row on the card, found by his id");
  assert.equal(lineStanding(m, line), null, "and by name alone he is not found");
  assert.deepEqual(lineStanding(null, line, CHASE_IDN, { settled: 7 }), { v: 7, state: "final", verdict: "missed" }, "the data's game is the last resort");
  assert.equal(lineStanding(null, line, CHASE_IDN), null);
  const noValue = { ...m, lines: [{ pid: "s1", stat: "runs", line: 25.5, value: null, state: "live", verdict: null, notInXI: true }] };
  assert.equal(lineStanding(noValue, line, CHASE_IDN, { stored: 12 }).v, 12, "a ruled-out entry has no value to show");
});

test("lineStanding: a limited-overs XI batter yet to bat is 0 so far, then void once the innings ends without him batting", () => {
  const m = { ...xiMatch(XI), status: "live", fmt: "T20", innings: [{ n: 1, team: "Sri Lanka", runs: 0, wkts: 0, overs: 0 }] };
  const line = { pid: "p0", player: "Kusal Mendis", team: "Sri Lanka", stat: "runs", line: 25.5 };
  assert.deepEqual(lineStanding(m, line), { v: 0, state: "live", verdict: null });
  assert.equal(lineStanding({ ...m, status: "upcoming" }, line), null, "nothing stands before the match starts");
  const allOut = { ...m, innings: [{ ...m.innings[0], runs: 60, wkts: 10, overs: 12.3 }] };
  assert.deepEqual(lineStanding(allOut, line), { v: null, state: "void", verdict: null });
});

test("lineNotIn: the server's word when it settled the player, the browser's reading of the card otherwise", () => {
  const m = xiMatch(XI), line = { pid: "sh", player: "Dasun Shanaka", team: "Sri Lanka", stat: "runs", line: 10.5 };
  assert.equal(lineNotIn(m, line), true, "no entry: read off the card, nobody of that surname among the eleven");
  assert.equal(lineNotIn({ ...m, lines: [{ pid: "sh", stat: "runs", line: 10.5, value: null, state: "live", verdict: null, notInXI: true }] }, line), true);
  assert.equal(lineNotIn({ ...m, lines: [{ pid: "sh", stat: "runs", line: 10.5, value: 4, state: "live", verdict: null }] }, line), false, "the server found a row for him");
  assert.equal(lineNotIn(null, line), false);
});

test("unlistedRows: a match our file calls Completed without a result is not final until its own page says so (a Test still being played)", () => {
  const csv = ["start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url,result",
    '2026-10-27T08:30Z,aus-vs-sa-3rd-test,Australia tour of South Africa 2026,Test,male,South Africa,Australia,"Newlands, Cape Town",Completed,/cricket-live-score/aus-vs-sa-3rd-test,',
    '2026-10-27T07:00Z,ind-vs-nz-3rd-t20i,India tour of New Zealand 2026,T20,male,New Zealand,India,"Hnry Stadium, Wellington",Completed,/cricket-live-score/ind-vs-nz-3rd-t20i,India won by 5 runs'].join("\n");
  const books = bookFixtures({ events: [{ match: "South Africa vs Australia", start_utc: "2026-10-27T08:30:00Z" }, { match: "India vs New Zealand", start_utc: "2026-10-27T07:00:00Z" }] });
  const rows = unlistedRows([], books, parseFixtureCsv(csv), "", Date.parse("2026-10-27T14:00:00Z"));
  assert.deepEqual(rows.map((r) => [r.id, r.status]), [["aus-vs-sa-3rd-test", "live"], ["ind-vs-nz-3rd-t20i", "final"]]);
  const day1 = parseMatchPage(pageHtml({ [LIVE]: { team1_f_n: "South Africa", team2_f_n: "Australia", status: 1, inning: 1, score1: "308-6", over1: "(76.0)" } }));
  assert.equal(buildMatch(rows[0], day1, null).status, "live", "the match page says it is on");
  const over = parseMatchPage(pageHtml({ [LIVE]: { team1_f_n: "South Africa", team2_f_n: "Australia", status: 2, inning: 4, score1: "308-6", over1: "(76.0)", B: "South Africa won by 5 wickets" } }));
  assert.equal(buildMatch(rows[0], over, null).status, "final", "and once it says it is over, it is");
});

test("a Test at close of play stays live with its scores and the session line, not Match in progress", () => {
  const [stumps] = parseSchedule(pageHtml({ [FIXTURE]: [{
    team1: "South Africa", team2: "Australia", t1SName: "SA", t2SName: "AUS",
    s1: "308-6", o1: "76.0", s2: "", o2: "", t: Date.parse("2026-10-27T08:30:00Z"),
    status: 2, statusText: "Stumps - Day 3", fo: "Test", mf: "14SA",
    winningTeam: -1, w: -1,
  }] }));
  assert.equal(stumps.status, "live");
  assert.equal(stumps.fmt, "Test");
  assert.equal(stumps.session, "Stumps");
  assert.equal(liveBlurb(stumps), "Stumps - Day 3");
  assert.equal(teamScore(stumps, "South Africa").display, "308/6 (76.0 ov)");
  const [silent] = parseSchedule(pageHtml({ [FIXTURE]: [{
    team1: "Bangladesh", team2: "West Indies", s1: "450-10", o1: "128.3", s2: "199-4", o2: "62.0",
    t: Date.parse("2026-10-28T03:30:00Z"), status: 2, statusText: "", fo: "Test", mf: "14BD", winningTeam: -1, w: -1,
  }] }));
  assert.equal(silent.status, "live");
  assert.equal(liveBlurb(silent), "Close of play");
  const page = parseMatchPage(pageHtml({ [LIVE]: {
    team1_f_n: "South Africa", team2_f_n: "Australia", status: 2, inning: 1, score1: "308-6", over1: "(76.0)",
    comment1: "Stumps - Day 3", B: "",
  } }));
  assert.equal(page.status, "live");
  assert.equal(page.session, "Stumps");
  assert.equal(liveBlurb(page), "Stumps - Day 3");
  const row = { id: "x", status: "live", fmt: "Test", start: "2026-10-27T08:30:00.000Z", summary: "", teams: [{ name: "South Africa", abbr: "SA" }, { name: "Australia", abbr: "AUS" }] };
  const blank = parseMatchPage(pageHtml({ [LIVE]: { team1_f_n: "South Africa", team2_f_n: "Australia", status: 2, inning: 1, score1: "308-6", over1: "(76.0)" } }));
  const built = buildMatch(row, blank, null);
  assert.equal(built.status, "live", "status 2 with no result is close of play, not the end");
  assert.equal(built.session, "Stumps");
  assert.equal(liveBlurb(built), "Close of play");
  assert.equal(teamScore(built, "South Africa").display, "308/6 (76.0 ov)");
  const [rain] = parseSchedule(pageHtml({ [FIXTURE]: [{
    team1: "South Africa", team2: "Australia", s1: "329-10", o1: "90.0", t: Date.parse("2026-10-27T08:30:00Z"),
    status: 2, statusText: "Rain Delay", fo: "Test", mf: "14SA", winningTeam: -1, w: -1,
  }] }));
  assert.equal(rain.status, "live");
  assert.equal(rain.session, "Rain delay");
  const home = parseSchedule(pageHtml({ [FIXTURE]: [{
    team1: "South Africa", team2: "Australia", s1: "329-10", o1: "90.0", s2: "429-10", o2: "120.0",
    t: Date.parse("2026-10-27T08:30:00Z"), status: 2, statusText: "Stumps", fo: "Test", mf: "10MS",
    link: "/cricket-live-score/aus-vs-sa-3rd-test", winningTeam: -1, w: -1,
  }] }));
  const sched = parseSchedule(pageHtml({ [FIXTURE]: [{ team1: "Pakistan", team2: "Sri Lanka", t: Date.parse("2026-10-31T08:00:00Z"), status: 0, fo: "ODI", mf: "14PK" }] }));
  const merged = mergeSchedule(home, sched);
  assert.equal(merged.map((m) => m.id).join(","), "10MS,14PK");
  assert.equal(merged[0].status, "live");
  assert.equal(merged[0].session, "Stumps");
});

test("T20 interruptions take precedence over normal score summaries", () => {
  const [row] = parseSchedule(pageHtml({ [FIXTURE]: [{
    team1: "Side A", team2: "Side B", fo: "T20", s1: "120-5", status: 1,
    statusText: "Live", comment1: "Ground delay",
  }] }));
  assert.equal(row.session, "Ground delay");
  const live = (B) => parseMatchPage(pageHtml({ [LIVE]: {
    team1_f_n: "Side A", team2_f_n: "Side B", score1: "120-5",
    status: 1, comment1: "Side B need 20 runs", B,
  } }));
  for (const [message, badge] of [
    ["Play delayed due to rain", "Rain delay"],
    ["Ground delay", "Ground delay"],
    ["Start delayed due to floodlight failure", "Delayed"],
  ]) {
    const built = buildMatch(row, live(message), null);
    assert.equal(built.status, "live");
    assert.equal(built.session, badge);
    assert.equal(liveBlurb(built), message);
  }
  assert.equal(liveBlurb(buildMatch(row, live("Live"), null)), "Ground delay");
  assert.equal(liveBlurb({ status: "live", summary: "Side B need 20 runs", session: "Delayed" }), "Delayed");
  const finished = buildMatch(row, live("Side B won by 4 wickets"), null);
  assert.equal(finished.status, "final");
  assert.equal(finished.session, "");
  assert.equal(liveBlurb(finished), "Side B won by 4 wickets");
  assert.equal(buildMatch(row, live("Match abandoned due to rain"), null).status, "final");
});

test("unlistedRows keeps a Test through the day break, and pricedLive matches a later day's book start", () => {
  const csv = ["start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url,result",
    '2026-10-27T08:30Z,aus-vs-sa-3rd-test,Australia tour of South Africa 2026,Test,male,South Africa,Australia,"Newlands, Cape Town",Completed,/cricket-live-score/aus-vs-sa-3rd-test,'].join("\n");
  const day1 = bookFixtures({ events: [{ match: "South Africa vs Australia", start_utc: "2026-10-27T08:30:00Z" }] });
  const day4 = bookFixtures({ events: [{ match: "South Africa vs Australia", start_utc: "2026-10-30T08:30:00Z" }] });
  const now = Date.parse("2026-10-30T10:00:00Z");
  const fromDay1 = unlistedRows([], day1, parseFixtureCsv(csv), "", now);
  assert.deepEqual(fromDay1.map((r) => [r.id, r.status, r.summary]), [["aus-vs-sa-3rd-test", "live", "Close of play"]]);
  assert.equal(wantsCard(fromDay1[0], now), true);
  const fromDay4 = unlistedRows([], day4, parseFixtureCsv(csv), "", now);
  assert.equal(fromDay4[0]?.id, "aus-vs-sa-3rd-test");
  const [listed] = parseSchedule(pageHtml({ [FIXTURE]: [{
    team1: "South Africa", team2: "Australia", s1: "308-6", o1: "76.0", t: Date.parse("2026-10-27T08:30:00Z"),
    status: 1, fo: "Test", mf: "14SA",
  }] }));
  assert.equal(pricedLive([listed], day4).length, 1, "the books' day-4 start is still this Test");
  const t20 = { ...listed, fmt: "T20" };
  assert.equal(pricedLive([t20], day4).length, 0, "a T20 three days off is a different match");
  assert.equal(wantsCard({ status: "final", fmt: "Test", start: "2026-10-27T08:30:00Z" }, now), true, "a finished Test keeps its scorecard through the 6-day window");
  const liveMatch = { ...fromDay1[0], fmt: "Test", start: "2026-10-27T08:30:00.000Z", teams: [{ name: "South Africa" }, { name: "Australia" }] };
  assert.equal(liveForFixture({ matches: [liveMatch] }, { a: "South Africa", b: "Australia", start: "2026-10-30T08:30:00Z" })?.id, "aus-vs-sa-3rd-test", "a day-4 book start still finds the Test when the fixture has no fmt");
  assert.equal(clockStartedMs("Test"), TEST_WINDOW_MS);
  assert.equal(clockStartedMs("T20"), 4 * 3600e3);
  assert.equal(gapShown({ status: "live", fmt: "Test" }, null), false, "silent Test gap is dropped — Source A page required");
  assert.equal(gapShown({ status: "live", fmt: "FC" }, null), false, "silent FC gap is dropped");
  assert.equal(gapShown({ status: "live", fmt: "ODI", teams: [{ name: "Assam" }, { name: "Odisha" }] }, null), false, "silent limited-overs gap is dropped");
  assert.equal(gapShown({ status: "live", fmt: "ODI", teams: [{ name: "Assam" }, { name: "Odisha" }], guessed: true }, null), false, "guessed still needs a page");
  assert.equal(gapShown(
    { status: "live", fmt: "ODI", start: "2026-12-16T03:15:00Z", teams: [{ name: "Assam" }, { name: "Odisha" }] },
    { live: { status: "live", summary: "Odisha are 110 for 0", teams: [{ name: "Assam", display: "" }, { name: "Odisha", display: "110/0", runs: 110, wkts: 0, batting: true }], players: [], innings: [] } },
  ), true, "gap shown when Source A page proves live");
  assert.equal(gapShown(
    { status: "live", fmt: "Test", start: "2026-12-16T03:15:00Z", teams: [{ name: "India" }, { name: "England" }] },
    { live: { status: "live", summary: "Stumps - Day 2", session: "Stumps", teams: [{ name: "India", display: "250/3", runs: 250, wkts: 3 }, { name: "England", display: "" }], players: [], innings: [] } },
  ), true, "Test gap shown when Source A page proves live / session");
  assert.equal(gapShown(
    { status: "live", fmt: "ODI", start: "2026-12-16T03:15:00Z", teams: [{ name: "Assam" }, { name: "Odisha" }] },
    { live: { status: "final", summary: "Odisha won by 5 wickets", teams: [{ name: "Assam", display: "200" }, { name: "Odisha", display: "201/5", runs: 201, wkts: 5 }], players: [], innings: [] } },
  ), true, "gap kept for Source A final / result");
  const finals = Array.from({ length: 20 }, (_, i) => ({ id: `f${i}`, status: "final", url: `/f${i}`, start: "2026-10-29T08:00:00Z", fmt: "T20" }));
  const gapLive = { id: "sa-aus", status: "live", url: "/sa-aus", start: "2026-10-27T08:30:00Z", fmt: "Test" };
  const fetched = cardFetchList([gapLive, ...finals], now);
  assert.equal(fetched[0].id, "sa-aus");
  assert.equal(fetched.filter((m) => m.status === "live").length, 1);
  const manyLive = Array.from({ length: 15 }, (_, i) => ({ id: `l${i}`, status: "live", url: `/l${i}`, start: "2026-10-30T08:00:00Z", fmt: "T20" }));
  assert.equal(cardFetchList([...finals, ...manyLive], now).length, 15, "every live match is fetched, however many; a finished match past its keep window is not");
});

test("cardFetchList: no cap: 25 live and 35 upcoming are all read, live first, a finished match before an upcoming one", () => {
  const now = Date.parse("2026-11-26T07:55:00Z");
  const mk = (id, status, start) => ({ id, status, url: `/${id}`, start, fmt: "T20" });
  const live = Array.from({ length: 25 }, (_, i) => mk(`l${i}`, "live", "2026-11-26T05:30:00Z"));
  const upcoming = Array.from({ length: 35 }, (_, i) => mk(`u${i}`, "upcoming", "2026-11-26T08:00:00Z"));
  const done = mk("done", "final", "2026-11-26T03:30:00Z");
  const got = cardFetchList([...upcoming, ...live, done], now);
  assert.equal(got.length, 61, "every row is read");
  assert.equal(got.filter((m) => m.status === "live").length, 25);
  assert.ok(got.indexOf(got.find((m) => m.id === "done")) < got.findIndex((m) => m.status === "upcoming"), "finished before upcoming");
  assert.ok(got.slice(0, 25).every((m) => m.status === "live"), "live first");
});

// --- a Test's first- and second-innings lines: read off the innings of the player's own side, not the match total ---
const bat = (id, name, runs, balls, fours, sixes, out) => ({ id, name, runs, balls, fours, sixes, out });
function testMatch(card, extra = {}) {
  return { id: "t1", status: "live", fmt: "Test", start: "2026-10-28T03:30:00.000Z", teams: [{ name: "Bangladesh" }, { name: "West Indies" }], players: [], card, ...extra };
}
const TANZID = [bat("T1", "Tanzid Hasan", 40, 52, 5, 1, true), bat("S1", "Shadman Islam", 12, 30, 2, 0, false)]; // Bangladesh, first innings
const WI_1 = [bat("B1", "Kraigg Brathwaite", 70, 110, 8, 0, true)];                                              // West Indies, their first
const BAN_2 = [bat("T1", "Tanzid Hasan", 5, 9, 1, 0, false)];                                                    // Bangladesh, second, in progress
const TEST_LINES = (inn, pid, player, team, stat, line) => ({ pid, player, team, fmt: "Test", stat, line, inn, match: "Bangladesh vs West Indies", start_utc: "2026-10-28T03:30:00Z", books: [{ source: "x", kind: "bookmaker", over: 1.9, under: 1.9 }] });
const TEST_IDN = identityIndex({ v: 1, s: { tz: "T1", sh: "S1", bw: "B1" } });
const summarise = (got) => got.map(({ pid, stat, line, inn, value, state, verdict }) => [pid, stat, line, inn, value, state, verdict]);

test("settleLines: a Test's first-innings line is what he made in his side's first innings, final once the next innings has begun", () => {
  const m = testMatch([{ n: 1, team: "Bangladesh", batters: TANZID }, { n: 2, team: "West Indies", batters: WI_1 }, { n: 3, team: "Bangladesh", batters: BAN_2 }]);
  const L = (inn, line, pid = "tz", player = "Tanzid Hasan", team = "Bangladesh") => TEST_LINES(inn, pid, player, team, "runs", line);
  assert.deepEqual(summarise(settleLines(m, [L(1, 31.5), L(1, 40.5), L(1, 40), L(2, 4.5), L(2, 9.5), L(1, 5.5, "bw", "Kraigg Brathwaite", "West Indies"), L(2, 5.5, "bw", "Kraigg Brathwaite", "West Indies")], TEST_IDN)), [
    ["tz", "runs", 31.5, 1, 40, "final", "cleared"],  // 40 in the first innings, and West Indies are in and Bangladesh batting again
    ["tz", "runs", 40.5, 1, 40, "final", "missed"],
    ["tz", "runs", 40, 1, 40, "final", "push"],       // met exactly
    ["tz", "runs", 4.5, 2, 5, "live", "cleared"],      // 5 not out in the second: over 4.5 is cleared the moment it is passed
    ["tz", "runs", 9.5, 2, 5, "live", null],           // ... and 9.5 is still to play for
    ["bw", "runs", 5.5, 1, 70, "final", "cleared"],    // the West Indies' first turn is the card's second innings
  ]);
  // the match total of the same player at the same number is a different line: it never takes an innings's value (with two rows for him it is ambiguous, as before)
  const both = { ...m, players: [{ ...TANZID[0], team: "Bangladesh" }, { ...BAN_2[0], team: "Bangladesh" }] };
  assert.deepEqual(settleLines(both, [{ ...L(1, 31.5), inn: undefined }], TEST_IDN), []);
});

test("settleLines: a first innings in progress is live until he is out, then his number is out and cannot move", () => {
  const live = testMatch([{ n: 1, team: "Bangladesh", batters: [bat("T1", "Tanzid Hasan", 31, 40, 4, 0, false)] }]);
  const line = TEST_LINES(1, "tz", "Tanzid Hasan", "Bangladesh", "runs", 31.5);
  assert.deepEqual(summarise(settleLines(live, [line, { ...line, line: 30.5 }], TEST_IDN)), [["tz", "runs", 31.5, 1, 31, "live", null], ["tz", "runs", 30.5, 1, 31, "live", "cleared"]]);
  const dismissed = testMatch([{ n: 1, team: "Bangladesh", batters: [bat("T1", "Tanzid Hasan", 31, 40, 4, 0, true)] }]);
  assert.deepEqual(summarise(settleLines(dismissed, [line], TEST_IDN)), [["tz", "runs", 31.5, 1, 31, "out", "missed"]]);
  const over = testMatch([{ n: 1, team: "Bangladesh", batters: [bat("T1", "Tanzid Hasan", 31, 40, 4, 0, false)] }], { status: "final" });
  assert.deepEqual(summarise(settleLines(over, [line], TEST_IDN)), [["tz", "runs", 31.5, 1, 31, "final", "missed"]], "a match that is over settles every innings");
});

test("settleLines: a next-innings XI stub on the card does not settle the current innings (batter still in)", () => {
  // Source pre-lists the bowling side's XI under n=2 with yet-to-bat / xi and null totals while the first innings is still being played.
  const stub = { n: 2, team: "West Indies", batters: [], yetToBat: ["Kraigg Brathwaite", "John Campbell"], xi: [{ id: "B1", name: "Kraigg Brathwaite" }], runs: null, wkts: null, overs: null };
  const live = testMatch([{ n: 1, team: "Bangladesh", batters: [bat("T1", "Tanzid Hasan", 25, 31, 3, 0, false)], runs: 104, wkts: 1, overs: 27.5 }, stub]);
  const line = TEST_LINES(1, "tz", "Tanzid Hasan", "Bangladesh", "runs", 28.5);
  assert.deepEqual(summarise(settleLines(live, [line], TEST_IDN)), [["tz", "runs", 28.5, 1, 25, "live", null]], "25 not out stays live / so far, not Missed");
  const begun = testMatch([{ n: 1, team: "Bangladesh", batters: [bat("T1", "Tanzid Hasan", 25, 31, 3, 0, false)], runs: 104, wkts: 1, overs: 27.5 }, { ...stub, batters: [bat("B1", "Kraigg Brathwaite", 0, 1, 0, 0, false)], runs: 0, wkts: 0, overs: 0.1 }]);
  assert.deepEqual(summarise(settleLines(begun, [line], TEST_IDN)), [["tz", "runs", 28.5, 1, 25, "final", "missed"]], "once the next side has faced a ball, the first innings is final");
  const allOut = testMatch([{ n: 1, team: "Bangladesh", batters: [bat("T1", "Tanzid Hasan", 25, 31, 3, 0, false)], runs: 180, wkts: 10, overs: 55.2 }, stub]);
  assert.deepEqual(summarise(settleLines(allOut, [line], TEST_IDN)), [["tz", "runs", 28.5, 1, 25, "final", "missed"]], "all out settles even before the next innings has a batter");
});

test("settleLines: an innings that has not happened, or that he did not bat in, has no entry", () => {
  const m = testMatch([{ n: 1, team: "Bangladesh", batters: TANZID, yetToBat: ["Litton Das"] }]);
  const L = (inn, pid, player, team) => TEST_LINES(inn, pid, player, team, "runs", 20.5);
  assert.deepEqual(settleLines(m, [L(2, "tz", "Tanzid Hasan", "Bangladesh"), L(1, "bw", "Kraigg Brathwaite", "West Indies"), L(1, "ld", "Litton Das", "Bangladesh")], TEST_IDN), [],
    "Bangladesh have batted once; West Indies not at all; Litton Das is yet to bat (his bet is void if he never does)");
  assert.deepEqual(settleLines(testMatch([]), [L(1, "tz", "Tanzid Hasan", "Bangladesh")], TEST_IDN), [], "no card at all");
});

test("settleLines: the identity table finds a player the books name differently (Knott-style id link)", () => {
  const idn = identityIndex({ v: 1, s: { d7ff1adc: "37H" } });
  const m = { status: "live", fmt: "T20", start: "2026-10-30T08:10:00.000Z", teams: [{ name: "Brisbane Heat Women" }, { name: "Sydney Sixers Women" }],
    players: [{ id: "37H", name: "Charli Knott", team: "Brisbane Heat Women", runs: 22, balls: 18, fours: 3, sixes: 0, out: false }] };
  const line = { pid: "d7ff1adc", player: "V Knott", book_name: "CR Knott", team: "Brisbane Heat Women", fmt: "T20", stat: "runs", line: 19.5,
    match: "Brisbane Heat Women vs Sydney Sixers Women", start_utc: "2026-10-30T08:10:00Z" };
  assert.deepEqual(settleLines(m, [line]).map((x) => x.pid), [], "no table: the printed name is not the card's");
  assert.deepEqual(settleLines(m, [line], idn).map((x) => [x.pid, x.value, x.verdict]), [["d7ff1adc", 22, "cleared"]]);
});

test("liveStat points: 1 per run, 20 per wicket, 10 per catch, 25 per stumping; missing fielding is 0 so far", () => {
  assert.equal(liveStat({ name: "P", wickets: 3 }, "points"), 60);
  assert.equal(liveStat({ name: "P", runs: 13, wickets: 1 }, "points"), 33);
  assert.equal(liveStat({ name: "P", runs: 13, wickets: 1, catches: 0, stumpings: 0 }, "points"), 33);
  assert.equal(liveStat({ name: "P", runs: 13, wickets: 1, catches: 2, stumpings: 1 }, "points"), 78);
  assert.equal(liveStat({ name: "P", stumpings: 1 }, "points"), 25);
  assert.equal(liveStat({ name: "P", catches: 1, stumpings: 0 }, "points"), 10);
  assert.equal(liveStat({ name: "P" }, "points"), null);
});

test("parseCardPage points: a catch, a caught-and-bowled and a stumping (hand-computed)", () => {
  const html = pageHtml({
    [CARD]: [{
      c: "A", d: "19/3(30",
      b: ["BT1.10.8.1.0.10.12.2.BW.FLD", "BT2.5.6.0.0.15.18.3.BW", "BT3.4.7.0.0.19.24.8.BW.WK"],
      a: ["BW.20.24.0.3"],
    }],
    [MAP]: {
      p: [
        { f_key: "BT1", n: "Batter One" }, { f_key: "BT2", n: "Batter Two" }, { f_key: "BT3", n: "Batter Three" },
        { f_key: "BW", n: "Bowler" }, { f_key: "FLD", n: "Fielder" }, { f_key: "WK", n: "Keeper" },
      ],
      t: [{ f_key: "A", n: "Side A" }, { f_key: "B", n: "Side B" }],
    },
  });
  const m = parseCardPage(html);
  const inn = liveCard(m)[0];
  assert.equal(inn.batters[0].dismissal, "c Fielder b Bowler");
  assert.equal(inn.batters[1].dismissal, "c & b Bowler");
  assert.equal(inn.batters[2].dismissal, "st Keeper b Bowler");
  assert.equal(liveStat(livePlayer(m, "Bowler", "wickets"), "wickets"), 3);
  assert.equal(liveStat(livePlayer(m, "Bowler", "points"), "points"), 70, "20×3 wickets + 10 for the caught-and-bowled");
  assert.equal(liveStat(livePlayer(m, "Fielder", "points"), "points"), 10);
  assert.equal(liveStat(livePlayer(m, "Keeper", "points"), "points"), 25);
  const row = { ...m, status: "live", fmt: "T20", start: "2026-10-31T08:00:00.000Z", teams: [{ name: "Side A" }, { name: "Side B" }] };
  const line = { pid: "bw", player: "Bowler", team: "Side B", stat: "points", line: 55.5, match: "Side A vs Side B", fmt: "T20", start_utc: "2026-10-31T08:00:00Z" };
  assert.deepEqual(settleLines(row, [line]).map((x) => [x.stat, x.value, x.verdict]), [["points", 70, "cleared"]]);
  const merged = buildMatch(row, { players: [{ name: "Bowler", team: "Side B", wickets: 3, conceded: 20, ballsBowled: 24, current: true }] }, m);
  assert.equal(liveStat(livePlayer(merged, "Bowler", "points"), "points"), 70, "match-page copy must not wipe the caught-and-bowled");
  assert.equal(liveStat(livePlayer(merged, "Keeper", "points"), "points"), 25);
});

test("lineStanding: a server entry is found by the innings of its line, so a first-innings number is never read as the match total's", () => {
  const m = testMatch([]);
  const served = { ...m, lines: [{ pid: "tz", stat: "runs", line: 31.5, value: 70, state: "live", verdict: "cleared" }, { pid: "tz", stat: "runs", line: 31.5, inn: 1, value: 40, state: "final", verdict: "cleared" }] };
  const l = { pid: "tz", player: "Tanzid Hasan", team: "Bangladesh", stat: "runs", line: 31.5 };
  assert.deepEqual(lineStanding(served, l, TEST_IDN), { v: 70, state: "live", verdict: "cleared" });
  assert.deepEqual(lineStanding(served, { ...l, inn: 1 }, TEST_IDN), { v: 40, state: "final", verdict: "cleared" });
  assert.equal(lineStanding(served, { ...l, inn: 2 }, TEST_IDN), null);
});

test("a poll that cannot read the scorecard keeps the innings already over, so a side's first innings does not vanish for a poll", () => {
  const row = { id: "t", status: "live", fmt: "Test", start: "", teams: [{ name: "Pakistan", abbr: "PAK" }, { name: "Sri Lanka", abbr: "SL" }] };
  const prior = { innings: [{ n: 1, team: "Pakistan", runs: 434, wkts: 9, overs: 130 }, { n: 2, team: "Sri Lanka", runs: 446, wkts: 10, overs: 117.2 }, { n: 3, team: "Pakistan", runs: 20, wkts: 1, overs: 6.4 }] };
  const live = { summary: "", teams: [{ name: "Pakistan", abbr: "PAK", display: "24/1 (6.5 ov)", runs: 24, wkts: 1, overs: 6.5, batting: true }, { name: "Sri Lanka", abbr: "SL" }], innings: [{ n: 3, team: "Pakistan", runs: 24, wkts: 1, overs: 6.5 }] };
  const m = buildMatch(row, live, null, prior);
  assert.equal(teamScore(m, "Pakistan").display, "434/9 & 24/1 (6.5 ov)");
  assert.equal(teamScore(m, "Sri Lanka").display, "446/10 (117.2 ov)");
  assert.deepEqual(m.innings.map((i) => [i.n, i.team, i.runs]), [[1, "Pakistan", 434], [2, "Sri Lanka", 446], [3, "Pakistan", 24]]); // the latest innings is the live page's, never the carried copy
  // with no previous row nothing is invented, and with the scorecard page the card wins
  assert.equal(teamScore(buildMatch(row, live, null), "Sri Lanka").display ?? "", "");
  assert.deepEqual(buildMatch(row, live, null, { innings: [{ n: 3, team: "Pakistan", runs: 20, wkts: 1, overs: 6.4 }] }).innings.map((i) => i.n), [3], "the innings being batted is not carried");
});

import { scorecardRank } from "@cricket/engine/live.js";
test("scorecardRank: crease first (striker first), then the bowler, then batting order, then bowling order; unlisted is null", () => {
  const match = {
    teams: [{ name: "Ireland Women", batting: true }, { name: "Sri Lanka Women" }],
    players: [
      { name: "G Lewis", team: "Ireland Women", runs: 4, out: false },
      { name: "A Hunter", team: "Ireland Women", runs: 1, out: false, strike: true },
      { name: "L Maritz", team: "Ireland Women", runs: 0, out: true },
      { name: "S Sandeepani", team: "Sri Lanka Women", wickets: 1, conceded: 5, current: true },
      { name: "I Dulani", team: "Sri Lanka Women", wickets: 0, conceded: 3 },
    ],
    card: [{ n: 1, team: "Ireland Women", batters: [{ name: "L Maritz", out: true }, { name: "A Hunter" }, { name: "G Lewis" }], yetToBat: ["L Little"], bowlers: [{ name: "S Sandeepani" }, { name: "I Dulani" }] }],
  };
  const rank = scorecardRank(match);
  const order = ["G Lewis", "A Hunter", "S Sandeepani", "L Maritz", "L Little", "I Dulani", "Nobody"].sort((a, b) => (rank(a) ?? Infinity) - (rank(b) ?? Infinity));
  assert.deepEqual(order.slice(0, 3), ["A Hunter", "G Lewis", "S Sandeepani"]);
  assert.ok(rank("A Hunter") < rank("G Lewis") && rank("L Maritz") < rank("L Little") && rank("L Little") < rank("I Dulani"));
  assert.equal(rank("Nobody"), null);
  assert.equal(scorecardRank(null), null);
});

test("settleLines: the side index returns the same lines in the same order as testing every line (aliased side names, other fixtures, file order)", () => {
  const m = chase();
  const [a, b] = m.teams.map((t) => t.name);
  const line = (match, pid, extra = {}) => ({ pid, player: "P " + pid, book_name: "P " + pid, team: a, fmt: m.fmt, stat: "runs", line: 20.5, match, start_utc: m.start, ...extra });
  const lines = [line(`${b} vs ${a}`, "p1"), line("Other X vs Other Y", "p2"), line(`${a} vs ${b}`, "p3"), line(`${a} vs Other Y`, "p4"), line(`${a.toUpperCase()} vs ${b}`, "p5"), line(`${a} vs ${a}`, "p6")];
  const brute = lines.filter((l) => l.pid && lineBelongs(m, l)).map((l) => l.pid);
  const got = settleLines(m, lines).map((x) => x.pid);
  for (const pid of got) assert.ok(brute.includes(pid));
  assert.deepEqual(got, brute.filter((p) => got.includes(p)), "file order kept");
  assert.equal(settleLines({ ...m, teams: [m.teams[0]] }, lines).length, 0, "a match without two sides settles nothing");
  assert.deepEqual(settleLines(m, null), []);
});

test("fall-of-wicket standing uses the wicket's score and never the later innings total", () => {
  const row = { key: "fall_runs_2", team: "Bangladesh", line: 35 };
  const inning = { n: 2, team: "Bangladesh", runs: 34, wkts: 1, overs: 5.2 };
  const match = { status: "live", fmt: "ODI", innings: [inning], card: [] };
  assert.deepEqual(fancyStanding(match, row), { v: 34, state: "live", verdict: null });
  assert.deepEqual(fancyStanding(match, { ...row, line: 32.5 }), { v: 34, state: "live", verdict: null });
  const second = { ...inning, runs: 45, wkts: 3, overs: 8.1 };
  const partial = { ...second, fow: [{ runs: 14 }, { runs: 45 }] };
  assert.equal(fancyStanding({ ...match, innings: [second], card: [partial] }, row), null);
  const complete = { ...second, fow: [{ runs: 14 }, { runs: 35 }, { runs: 45 }] };
  assert.deepEqual(fancyStanding({ ...match, innings: [second], card: [complete] }, row), { v: 35, state: "final", verdict: "push" });
  assert.equal(fancyStanding({ ...match, status: "final" }, row), null);
});

test("single-over standing counts extras and waits for a confirmed complete over to settle", () => {
  const row = { key: "over_runs_6", team: "Bangladesh", line: 9.5 };
  const inning = { n: 2, team: "Bangladesh", runs: 34, wkts: 1, overs: 5.2 };
  const match = { status: "live", fmt: "ODI", innings: [inning], overs: [{ n: 6, balls: ["4", "WD", "2"] }] };
  assert.deepEqual(fancyStanding(match, row), { v: 7, state: "live", verdict: null });
  assert.deepEqual(fancyStanding(match, { ...row, line: 6.5 }), { v: 7, state: "live", verdict: null });
  const innings = [{ ...inning, overs: 6 }];
  const overs = [{ n: 6, balls: ["4", "WD", "2", "1LB", "0", "W", "2"] }];
  assert.deepEqual(fancyStanding({ ...match, innings, overs }, row), { v: 10, state: "final", verdict: "cleared" });
  assert.equal(fancyStanding({ ...match, innings }, row), null);
  assert.equal(fancyStanding({ ...match, status: "final" }, row), null);
});

test("player boundaries count fours and sixes while keeping an unknown component unknown", () => {
  assert.equal(liveStat({ fours: 4, sixes: 2 }, "boundaries"), 6);
  assert.equal(liveStat({ fours: 0, sixes: 0 }, "boundaries"), 0);
  assert.equal(liveStat({ fours: 4, sixes: null }, "boundaries"), null);
});

test("the favourite is named as the published match names that side, whatever the record calls it", () => {
  const row = { teams: [{ name: "Dolphins", abbr: "Dolphins" }, { name: "Boland Rocks", abbr: "Boland Rocks" }], fmt: "T20", status: "live" };
  const place = (sv) => buildMatch(row, parseMatchPage(pageHtml({ [LIVE]: { team1_f_n: "Paarl Side", team2_f_n: "Dolphins", team1short: "PRL", team2short: "DOL", status: 1, score1: "10-0", over1: "1.0", rate: "48", rate2: "50", ...sv } })), null).markets.fav.name;
  assert.equal(place({ rt: "Dolphins", rtShort: "DOL" }), "Dolphins");
  assert.equal(place({ rt: "Paarl Side", rtShort: "PRL" }), "Boland Rocks", "the side left once the other is matched");
});

import { displayStanding } from "@cricket/engine/live.js";

test("displayStanding: dual live strips Cleared/Missed; solo keeps verdict", () => {
  const cleared = { v: 40, state: "out", verdict: "cleared" };
  assert.deepEqual(displayStanding(cleared, true, { dual: true }), { v: 40, state: "out", verdict: null });
  assert.deepEqual(displayStanding(cleared, true, { dual: false }), cleared);
  assert.deepEqual(displayStanding(cleared, false, { dual: true }), cleared);
  assert.equal(displayStanding(null, true, { dual: true }), null);
});

test("relinkByName finds the match by its name when the source links it by a newer id", () => {
  const base = "https://src.example/cricket-live-score/nwd-vs-wp-20th-first-class-csa-4-day-series-division-1-2026-27-match-updates";
  const home = `<a href="/cricket-live-score/nwd-vs-wp-20th-first-class-csa-4-day-series-division-1-2026-27-match-updates-15MN"><div>card</div></a>`;
  assert.equal(relinkByName(`${base}-15CI`, home, ""), `${base}-15MN`);
  assert.equal(relinkByName(`${base}-15MN`, home), `${base}-15MN`, "already the id the source uses");
  assert.equal(relinkByName(`${base}-15CI`, "<a href=\"/cricket-live-score/other-match-1AAA\">x</a>"), `${base}-15CI`, "not linked: unchanged");
  const two = `${home}<a href="/cricket-live-score/nwd-vs-wp-20th-first-class-csa-4-day-series-division-1-2026-27-match-updates-15ZZ">y</a>`;
  assert.equal(relinkByName(`${base}-15CI`, two), `${base}-15CI`, "two ids for one name: refuse");
  assert.equal(relinkByName("", home), "");
  assert.equal(relinkByName(`${base}-15CI/`, home), `${base}-15MN`, "a trailing slash is not part of the name");
});

test("a dated archived summary fills a missing final scorecard without replacing a richer final", async () => {
  const { fixtureScoreMatch } = await import("../packages/engine/live.js");
  const card = [{ team: "Beta Women", batters: [{ name: "B Batter", runs: 53 }] }];
  const archived = { archivedSummary: true, status: "final", card, teams: [{ name: "Beta Women" }, { name: "Alpha Women" }] };
  const full = { status: "final", card };
  assert.equal(fixtureScoreMatch(null, archived), archived);
  assert.equal(fixtureScoreMatch({ status: "final" }, archived), archived);
  assert.equal(fixtureScoreMatch(full, archived), full);
  assert.equal(fixtureScoreMatch(null, { status: "final" }), null);
  assert.equal(playingXI(archived).size, 0);
  assert.equal(fixturePlayerTeam(archived, "B Batter"), "Beta Women");
});

test("a named IPL Impact option is not excluded by the starting XI alone", async () => {
  const { lineupRuleNotice } = await import("@cricket/engine/competition-rules.js");
  const a = "Mumbai Indians", b = "Chennai Super Kings";
  const xi = XI.map((name, i) => ({ name, id: "P" + i }));
  const match = { series: "TATA IPL 2027", fmt: "T20", start: "2027-04-01T14:00Z", status: "live",
    teams: [{ name: a }, { name: b }], card: [{ team: a, xi }], lines: [] };
  const option = { pid: "impact", player: "Example Impact", team: a, line: 20.5, stat: "runs" };
  assert.equal(lineupRuleNotice(match)?.id, "ipl-impact-player");
  assert.equal(lineNotIn(match, option), false);
  assert.equal(lineStanding(match, option), null, "a nomination is not participation or a result");
  assert.equal(lineStanding({ ...match, players: [{ name: option.player, team: a, runs: 21, balls: 13 }] }, option)?.v, 21);
  for (const unrelated of [{ ...match, series: "Women's Premier League" }, { ...match, series: "IPL auction" }, { ...match, start: "2028-04-01T14:00Z" }]) {
    assert.equal(lineupRuleNotice(unrelated), null);
    assert.equal(lineNotIn(unrelated, option), true, "special safeguard does not leak to unverified competitions");
  }
  assert.equal(lineupRuleNotice({ series: "Big Bash League 2026-27", start: "2026-12-12T09:50Z" })?.id, "bbl16-designated-players");
  assert.equal(lineupRuleNotice({ series: "Women's Big Bash League", start: "2026-12-12T09:50Z" }), null);
});

test("a one-day match weather cut to fewer overs ends its innings, its bowlers' spells and its team totals at the new length", async () => {
  const { reducedOvers, inningsLimit } = await import("@cricket/engine/live.js");
  const base = { fmt: "ODI", status: "live", teams: [{ name: "Alpha" }, { name: "Beta" }] };
  assert.deepEqual(reducedOvers({ ...base, summary: "Match reduced to 45 overs per side" }), { match: 45, chase: null });
  assert.deepEqual(reducedOvers({ ...base, summary: "Beta need 50 runs in 10 overs" }), { match: null, chase: null }); // what is left, not the limit
  assert.deepEqual(reducedOvers({ ...base, summary: "Target 190 in 40 overs" }), { match: null, chase: 40 });
  assert.deepEqual(reducedOvers({ ...base, summary: "50 overs per side" }), { match: null, chase: null });
  assert.deepEqual(reducedOvers({ ...base, fmt: "Test", summary: "reduced to 45 overs" }), { match: null, chase: null });
  const cut = { ...base, note: "Rain: reduced to 45 overs", innings: [{ n: 1, team: "Alpha", runs: 230, wkts: 6, overs: 45 }] };
  assert.equal(inningsLimit(cut, 1), 45);
  assert.equal(inningsLimit({ ...cut, summary: "Target 200 in 42 overs" }, 2), 42);
  assert.equal(inningsLimit(base, 1), 50);
  assert.equal(fancyState(cut, { key: "team_total_runs", team: "Alpha" }), "final");
  assert.equal(fancyState({ ...cut, note: "" }, { key: "team_total_runs", team: "Alpha" }), "live");
  const bowler = { name: "B One", team: "Beta", ballsBowled: 54, wickets: 2 };
  const spell = { ...cut, innings: [{ n: 1, team: "Alpha", runs: 150, wkts: 3, overs: 30 }], players: [bowler] };
  assert.equal(liveState(spell, bowler, "wickets"), "final"); // nine overs is the most in a 45-over innings
  assert.equal(liveState({ ...spell, note: "" }, bowler, "wickets"), "live");
});

test("a finished match the source still shows in play is over when the scores settle it", async () => {
  const { resultFromScores } = await import("../packages/engine/live.js");
  const inn = (n, team, runs, wkts, overs) => ({ n, team, runs, wkts, overs });
  // a chase passed
  assert.equal(resultFromScores("ODI", [inn(1, "Alpha Women", 192, 10, 43.5), inn(2, "Beta Women", 195, 5, 30.3)]), "Beta Women won by 5 wickets");
  // the side batting last all out short, and out of overs short
  assert.equal(resultFromScores("T20", [inn(1, "Gamma", 225, 4, 20), inn(2, "Delta", 169, 10, 18.4)]), "Gamma won by 56 runs");
  assert.equal(resultFromScores("T20", [inn(1, "Gamma", 150, 6, 20), inn(2, "Delta", 149, 7, 20)]), "Gamma won by 1 run");
  // still going, level, or a super over: the source decides
  assert.equal(resultFromScores("T20", [inn(1, "Gamma", 150, 6, 20), inn(2, "Delta", 120, 4, 17)]), "");
  assert.equal(resultFromScores("T20", [inn(1, "Gamma", 150, 6, 20), inn(2, "Delta", 150, 7, 20)]), "");
  assert.equal(resultFromScores("T20", [inn(1, "Gamma", 150, 6, 20), inn(2, "Delta", 150, 7, 20), inn(3, "Delta", 12, 1, 1)]), "");
  // the card lacks the first innings: the other side's score stands in
  assert.equal(resultFromScores("ODI", [inn(2, "Beta", 208, 3, 29.3)], [{ name: "Alpha", runs: 205 }, { name: "Beta", runs: 208 }]), "Beta won by 7 wickets");
  // multi-day: an innings win after the follow-on, a fourth-innings chase, the side batting last all out
  assert.equal(resultFromScores("Test", [inn(1, "Alpha U19", 411, 10, 110.5), inn(2, "Beta U19", 186, 10, 60), inn(3, "Beta U19", 215, 10, 42.1)]), "Alpha U19 won by an innings and 10 runs");
  assert.equal(resultFromScores("FC", [inn(1, "A", 248, 10, 70), inn(2, "B", 115, 10, 40), inn(3, "A", 206, 10, 58), inn(4, "B", 340, 6, 80)]), "B won by 4 wickets");
  assert.equal(resultFromScores("FC", [inn(1, "A", 248, 10, 70), inn(2, "B", 115, 10, 40), inn(3, "A", 206, 10, 58), inn(4, "B", 217, 10, 46.1)]), "A won by 122 runs");
  assert.equal(resultFromScores("FC", [inn(1, "A", 248, 10, 70), inn(2, "B", 115, 10, 40), inn(3, "A", 206, 10, 58), inn(4, "B", 217, 9, 46.1)]), "", "a fourth innings still batting");
  assert.equal(resultFromScores("FC", [inn(1, "A", 127, 10, 40), inn(2, "B", 100, 10, 30), inn(3, "B", 364, 10, 74.2)]), "", "the other side has not batted twice: no innings win");
});

test("buildMatch closes a match the scores settle, but not one with a rain-revised target", () => {
  const row = { id: "x", status: "live", fmt: "T20", start: "", summary: "", teams: [{ name: "Gamma", abbr: "GAM" }, { name: "Delta", abbr: "DEL" }] };
  const card = { innings: [{ n: 1, team: "Gamma", runs: 225, wkts: 4, overs: 20 }, { n: 2, team: "Delta", runs: 169, wkts: 10, overs: 18.4 }], players: [], card: [] };
  const m = buildMatch(row, null, card);
  assert.equal(m.status, "final");
  assert.equal(m.summary, "Gamma won by 56 runs");
  const chasing = { innings: [{ n: 1, team: "Gamma", runs: 225, wkts: 4, overs: 20 }, { n: 2, team: "Delta", runs: 226, wkts: 3, overs: 18 }], players: [], card: [] };
  assert.equal(buildMatch({ ...row, summary: "Delta need 10 runs in 6 balls (DLS)" }, null, chasing).status, "live");
  assert.equal(buildMatch({ ...row, summary: "Rain delay" }, null, card).status, "live");
});

test("a match one list calls finished stays finished when the other list still shows it in play", () => {
  const done = { id: "9X", url: "/m/9x", status: "final", summary: "Gamma won by 56 runs", teams: [{ name: "Gamma", display: "225/4 (20.0 ov)" }, { name: "Delta", display: "169/10 (18.4 ov)" }] };
  const lagging = { id: "9X", url: "/m/9x", status: "live", summary: "", teams: [{ name: "Gamma", display: "225/4 (20.0 ov)" }, { name: "Delta", display: "169/10 (18.4 ov)" }] };
  for (const [a, b] of [[[done], [lagging]], [[lagging], [done]]]) {
    const [m] = mergeSchedule(a, b);
    assert.equal(m.status, "final");
    assert.equal(m.summary, "Gamma won by 56 runs");
  }
  const laggingWord = { ...lagging, summary: "Live" };
  assert.equal(mergeSchedule([done], [laggingWord])[0].status, "final", "a bare Live word does not outweigh a result");
});

test("scheduledLive: a first-class match our schedule still calls Live five days after its start is not shown in play; a Test is kept six days", async () => {
  const { scheduledLive } = await import("@cricket/engine/live.js");
  const row = (format) => ({ status: "Live", url: "/x/a-v-b-1", match_id: "1", team_a: "South Africa A", team_b: "England A", start_utc: "2026-12-10T08:00:00Z", format });
  const at = (days) => Date.parse("2026-12-10T08:00:00Z") + days * 24 * 3600e3;
  assert.equal(scheduledLive([], [row("FC")], "", at(3)).length, 1);
  assert.equal(scheduledLive([], [row("FC")], "", at(5.2)).length, 0);
  assert.equal(scheduledLive([], [row("Test")], "", at(5.2)).length, 1);
});

test("scheduledLive: a Test or first-class game our schedule carries as Started is asked of its page; a Started limited-overs one only within its longest length", async () => {
  const { scheduledLive } = await import("@cricket/engine/live.js");
  const row = (format, status = "Started") => ({ status, url: "/x/c-v-d-2", match_id: "2", team_a: "Northside", team_b: "Southside", start_utc: "2026-12-13T04:30:00Z", format });
  const now = Date.parse("2026-12-15T13:00:00Z");
  const [fc] = scheduledLive([], [row("FC")], "", now);
  assert.equal(fc.id, "2");
  assert.equal(fc.status, "live"); // a candidate only: the feed shows it once its own page says play is on (`proven`)
  assert.equal(scheduledLive([], [row("Test")], "", now).length, 1);
  assert.equal(scheduledLive([], [row("T20")], "", Date.parse("2026-12-13T06:00:00Z")).length, 1);
  assert.equal(scheduledLive([], [row("T20")], "", now).length, 0);
  assert.equal(scheduledLive([], [row("FC", "Completed")], "", now).length, 0);
});

test("source and schedule ids may spell the same match as a short key or a long link slug", () => {
  assert.equal(sourceMatchKey("117Z"), "117Z");
  assert.equal(sourceMatchKey("aus-vs-nz-2nd-test-2026-27-match-updates-117Z"), "117Z");
  assert.equal(sourceMatchKey("https://example.test/x/aa-vs-bb-match-updates-117Z/?q=1"), "117Z");
  assert.equal(sameSourceMatchId("117Z", "aus-vs-nz-2nd-test-2026-27-match-updates-117Z"), true);
  assert.equal(sameSourceMatchId("117Z", "10MH"), false);
  assert.equal(sameSourceMatchId("", ""), false);
});

test("liveOnHome keeps a live match once the source has a score, a completed toss or a named session break", () => {
  assert.equal(liveOnHome({ status: "live", teams: [{ name: "A", display: "12/1" }, { name: "B", display: "" }] }), true);
  assert.equal(liveOnHome({ status: "live", teams: [{ name: "A", display: "" }, { name: "B", display: "" }] }), false, "a bare scoreless Live is not evidence");
  assert.equal(liveOnHome({ status: "live", summary: "IND opt to Bowl", teams: [{ name: "A", display: "" }, { name: "B", display: "" }] }), true, "a completed toss is live evidence before the first ball");
  assert.equal(liveOnHome({ status: "live", teams: [], session: "Stumps" }), true);
  assert.equal(liveOnHome({ status: "live", teams: [], session: "Score paused", scorePaused: true }), false, "our own paused badge is not source evidence");
  assert.equal(liveOnHome({ status: "final", teams: [{ name: "A", display: "12/1" }] }), false);
  assert.equal(liveOnHome(null), false);
});

test("the highest stand and the 1st-wicket fall read the scorecard's fow, not the innings rows (which carry none)", () => {
  const m = {
    status: "live", fmt: "Test",
    innings: [
      { n: 1, team: "South Africa", runs: 300, wkts: 3, overs: 90.2 },
      { n: 2, team: "England", runs: 250, wkts: 2, overs: 80 },
    ],
    card: [
      { n: 1, team: "South Africa", runs: 300, wkts: 3, fow: [{ runs: 40 }, { runs: 120 }, { runs: 300 }] },
      { n: 2, team: "England", runs: 250, wkts: 2, fow: [{ runs: 90 }, { runs: 250 }] },
    ],
  };
  assert.equal(liveMarket(m, "max_pship"), 180);
  assert.equal(liveMarket(m, "fow1", "South Africa"), 40);
  assert.equal(liveMarket(m, "fow1", "England"), 90);
  assert.equal(liveMarket({ ...m, card: [{ n: 1, team: "South Africa", runs: 300, wkts: 3, fow: [{ runs: 40 }] }] }, "max_pship"), null, "a partial fall list is not trusted");
});

test("fow1 is final once that side's first innings is over", () => {
  const m = { status: "live", fmt: "Test", innings: [{ n: 1, team: "Alpha", runs: 120, wkts: 10, overs: 30 }, { n: 2, team: "Beta", runs: 20, wkts: 0, overs: 5 }] };
  assert.equal(fancyState(m, { key: "fow1", team: "Alpha" }), "final");
  assert.equal(fancyState({ ...m, innings: [{ n: 1, team: "Alpha", runs: 80, wkts: 3, overs: 20 }] }, { key: "fow1", team: "Alpha" }), "live");
});

test("every match market the white-label books quote has a live value, not only a historical one", () => {
  const m = {
    innings: [
      { n: 1, team: "South Africa", runs: 300, wkts: 3, overs: 90.2, fow: [{ runs: 40, balls: 60 }, { runs: 120, balls: 200 }, { runs: 300, balls: 542 }] },
      { n: 2, team: "England", runs: 250, wkts: 2, overs: 80, fow: [{ runs: 90, balls: 120 }, { runs: 250, balls: 480 }] },
    ],
    players: [
      { team: "South Africa", runs: 120, balls: 210, out: true },
      { team: "South Africa", runs: 100, balls: 160, out: true },
      { team: "South Africa", runs: 50, balls: 51, out: true },
      { team: "South Africa", runs: 9, balls: 20, out: true },
      { team: "England", runs: 0, balls: 4, out: true },
      { team: "England", runs: 30, balls: 40, out: true, wickets: 4, conceded: 120, maidens: 3 },
      { team: "England", runs: 10, balls: 30, out: true, wickets: 2, conceded: 60, maidens: 1 },
    ],
  };
  assert.equal(liveMarket(m, "match_runs"), 550);
  assert.equal(liveMarket(m, "match_100s"), 2); // 120 and 100
  assert.equal(liveMarket(m, "match_double_digits"), 5); // 120, 100, 50, 30, 10
  assert.equal(liveMarket(m, "match_single_digits"), 1); // the 9, not the duck
  assert.equal(liveMarket(m, "match_bat_50balls"), 3); // 210, 160, 51
  assert.equal(liveMarket(m, "match_bowl_100s"), 1); // 120 conceded
  assert.equal(liveMarket(m, "max_conceded"), 120);
  assert.equal(liveMarket(m, "max_balls"), 210);
  assert.equal(liveMarket(m, "match_maidens"), 4);
  assert.equal(liveMarket(m, "match_overs"), 170); // 90 completed overs, then 80: 90.2 is not 91
  assert.equal(liveMarket(m, "max_pship"), 180); // South Africa's unbroken 3rd-wicket stand
  assert.equal(liveMarket(m, "fow1", "South Africa"), 40);
  assert.equal(liveMarket(m, "fow1", "England"), 90);
  // the same player's fielding credit is repeated on each innings row: count it once
  assert.equal(liveMarket({ innings: m.innings, players: [{ id: "k1", stumpings: 2 }, { id: "k1", stumpings: 2 }, { id: "k2", stumpings: 1 }] },
    "match_keeper_dismissals"), 3);
});

test("scheduledLive: an Upcoming row the source's lists dropped is asked from the toss on, and only its page can put it in play", async () => {
  const { scheduledLive, gapShown } = await import("@cricket/engine/live.js");
  const row = { match_id: "130B", url: "/m/130B", team_a: "Melbourne Renegades", team_b: "Hobart Hurricanes", start_utc: "2026-12-24T08:15Z", format: "T20", status: "Upcoming" };
  const at = (hhmm) => Date.parse(`2026-12-24T${hhmm}:00Z`);
  assert.equal(scheduledLive([], [row], "", at("07:00")).length, 0);
  assert.equal(scheduledLive([], [row], "", at("14:30")).length, 0);
  const [m] = scheduledLive([], [row], "", at("07:46"));
  assert.equal(m.status, "upcoming");
  assert.equal(gapShown(m, { live: {}, card: null }), false); // a page that says nothing of play shows nothing
  assert.equal(gapShown(m, { live: { summary: "Toss delayed due to rain", teams: [], innings: [], players: [] }, card: null }), true);
});

test("parseIvForm keeps draws, ties and no results: a side's five stays five", () => {
  assert.deepEqual(parseIvForm("W1L2D1L1-W1D3W1"), [["L", "D", "L", "L", "W"], ["W", "D", "D", "D", "W"]]);
  assert.deepEqual(parseIvForm("T1N1W1"), [["W", "NR", "T"]]);
});
