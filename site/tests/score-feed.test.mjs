// Prototype score record: synthetic keys and numbers, worked by hand.
import test from "node:test";
import { parseMatchRecord } from "../packages/engine/live.js";
import { createFeed } from "../packages/engine/feed.js";
import assert from "node:assert/strict";
import { cardFromRows, diffScores, lagTracker, matchKey, overlayRecord, parsePageScore, parseScoreFeed, siteStateId, stateId, summarise } from "../packages/engine/score-feed.js";

// Chasing 106: 59/1 after 9.1 overs (55 balls). The wicket fell at 12 runs after 15 balls, so the stand is 47 off 40.
const record = {
  a: "AA.BB", j: "105/10(38.1", k: "59/1(9.1", fo: "ODI",
  p: "P1.P2", q: "24.28", s: "26.15*", r: "3.1.1.24", t: "0.2.2.16",
  b: "B1", c: "45.49.1.25", x: "P3.8.12.12.15.0.2", B: "Drinks Break",
  // over 9 in `rb` kept a corrected ball (the second four); `n` is the finished over as it stands
  rb: [{ o: 9, i: 1, bt: "AA", b: [{ u: "0" }, { u: "4" }, { u: "4" }, { u: "w" }] }, { o: 10, i: 1, bt: "AA", b: [{ u: "2" }] }], n: "9:0.4.w",
};
const page = {
  ...record, inning: 2, team1Fkey: "AA", team2Fkey: "BB", score1: "59-1", over1: "9.1", score2: "105-10", over2: "38.1",
  p1f: "P1", run1: "24", ball1: "(28)", four1: "3", six1: "1", os1: 0, p2f: "P2", run2: "26", ball2: "(15)", four2: "0", six2: "2", os2: 1,
  bwr: "1-45", bover: "8.1", partnerruns: 47, partnerballs: 40,
  lastovers: [{ over: "Over 9", overinfo: ["0", "4", "W"] }],
};

test("the short record decodes to scores, the pair, the bowler and the stand", () => {
  const s = parseScoreFeed(record);
  assert.deepEqual(s.teams, [{ key: "AA", runs: 59, wkts: 1, overs: 9.1 }, { key: "BB", runs: 105, wkts: 10, overs: 38.1 }]);
  assert.equal(s.innings, 2);
  assert.deepEqual(s.batters[1], { key: "P2", runs: 26, balls: 15, fours: 0, sixes: 2, strike: true });
  assert.deepEqual(s.bowler, { key: "B1", conceded: 45, balls: 49, wickets: 1 });
  assert.deepEqual(s.partnership, { runs: 47, balls: 40 });
  assert.deepEqual(s.overs, [{ over: 9, balls: ["0", "4", "W"] }, { over: 10, balls: ["2"] }]);
  assert.equal(s.result, "");
});

test("the strike can sit on the key, byes are rewritten, and a list a ball behind loses to the fuller one", () => {
  const s = parseScoreFeed({ ...record, p: "P1*.P2", s: "26.15", rb: [{ o: 10, i: 1, bt: "AA", b: [{ u: "lb1" }, { u: "by2" }, { u: "0" }] }], n: "10:lb1.by2" });
  assert.deepEqual(s.batters.map((b) => [b.key, b.strike]), [["P1", true], ["P2", false]]);
  assert.deepEqual(s.overs, [{ over: 10, balls: ["1lb", "2b", "0"] }]);
});

test("the over being bowled is taken from its own list when that is a ball ahead", () => {
  const behind = { ...record, j: "105/10(38.1", k: "59/4(7.3", A: "1.wd.0.w", rb: [{ o: 8, i: 1, bt: "AA", b: [{ u: "1" }, { u: "wd" }, { u: "0" }] }], n: undefined };
  assert.deepEqual(parseScoreFeed(behind).overs, [{ over: 8, balls: ["1", "wd", "0", "W"] }]);
  assert.deepEqual(parseScoreFeed({ ...behind, k: "59/4(8.0" }).overs, [{ over: 8, balls: ["1", "wd", "0"] }]);
});

test("first innings, no wicket: the other side has no score and the stand is the whole innings", () => {
  const s = parseScoreFeed({ ...record, j: "41/0(7.1", k: "", x: undefined, rb: [{ o: 8, i: 0, bt: "AA", b: [] }] });
  assert.equal(s.innings, 1);
  assert.deepEqual(s.teams[1], { key: "BB", runs: null, wkts: null, overs: null });
  assert.deepEqual(s.partnership, { runs: 41, balls: 43 });
});

test("the order of the keys does not say who bats: the overs do, and at the break it is the other side", () => {
  const first = parseScoreFeed({ ...record, a: "BB.AA", j: "54/3(6.2", k: "", rb: [{ o: 7, i: 0, bt: "AA", b: [] }] });
  assert.equal(first.teams[0].key, "AA");
  const rest = parseScoreFeed({ ...record, j: "126/10(19.4", k: "0/0(0.0", rb: [{ o: 20, i: 0, bt: "AA", b: [] }] });
  assert.deepEqual(rest.teams.map((x) => [x.key, x.runs]), [["BB", null], ["AA", 126]]);
  assert.equal(parseScoreFeed({ ...record, rb: [] }), null);
});

test("before the first ball there is no score", () => {
  const s = parseScoreFeed({ ...record, j: "0/0(0.0", k: "", rb: [] });
  assert.equal(s.teams[0].runs, null);
  assert.equal(stateId(s), "");
});

test("a result line is read, and a broken record is left to the page", () => {
  assert.equal(parseScoreFeed({ ...record, B: "Alpha won by 8 wickets 🏆" }).result, "Alpha won by 8 wickets");
  assert.equal(parseScoreFeed({ error: "no" }), null);
});

test("a multi-day record counts four innings and gives only the one being batted", () => {
  const s = parseScoreFeed({ ...record, fo: "Test", j: "174/10(51.4", k: "163/10(45.3", J: "73/10(18.2", K: "59/1(9.1", rb: [{ o: 10, i: 3, bt: "AA", b: [] }] });
  assert.equal(s.innings, 4);
  assert.deepEqual(s.teams, [{ key: "AA", runs: 59, wkts: 1, overs: 9.1 }, { key: "BB", runs: null, wkts: null, overs: null }]);
});

test("one snapshot read both ways agrees; a wrong field is named", () => {
  assert.deepEqual(diffScores(parseScoreFeed(page), parsePageScore(page)), []);
  const diffs = diffScores(parseScoreFeed(page), parsePageScore({ ...page, partnerruns: 40 }));
  assert.deepEqual(diffs.map((d) => d.field), ["partnership"]);
});

test("lag counts only states both readers saw arrive", () => {
  const lag = lagTracker();
  lag.see("feed", "old", 0);
  lag.see("page", "old", 0);
  lag.see("feed", "new", 4000);
  assert.deepEqual(lag.see("page", "new", 12000), { id: "new", lagMs: 8000 });
  lag.see("feed", "only", 16000);
  assert.deepEqual(lag.lags(), [{ id: "new", lagMs: 8000 }]);
  assert.deepEqual(lag.unmatched(), { feed: ["only"], page: [] });
});

test("the match key is the end of the page address", () => {
  assert.equal(matchKey("https://example.test/x/aa-vs-bb-match-updates-1AB/"), "1AB");
});

// The page at 59/1 after 9.1; the polled record a ball later, 63/1: P2 hit a four off B1. Chasing 106, so 43 from 244.
const shown = { ...page, team1_f_n: "Alpha", team2_f_n: "Beta", team1: "ALP", team2: "BET", player_full_name1: "One", player_full_name2: "Two", bowler_full_name: "Bowl", mf: "1AB", status: 1, comment1: "ALP need <b>47 runs </b> in <b>245 balls </b>" };
const later = { ...record, k: "63/1(9.2", s: "30.16*", t: "1.2.2.16", c: "49.50.1.25", B: "4", rb: [{ o: 10, i: 1, bt: "AA", b: [{ u: "2" }, { u: "4" }] }] };

test("the page's record is brought up to date, with its words", () => {
  const m = parseMatchRecord(overlayRecord(shown, later));
  assert.deepEqual([m.teams[0].runs, m.teams[0].overs, m.teams[1].runs], [63, 9.2, 105]);
  assert.deepEqual(m.players.slice(0, 2).map((p) => [p.name, p.runs, p.balls, p.fours, p.strike]), [["One", 24, 28, 3, false], ["Two", 30, 16, 1, true]]);
  assert.deepEqual([m.players.at(-1).conceded, m.players.at(-1).ballsBowled], [49, 50]);
  assert.deepEqual(m.partnership, { runs: 51, balls: 41 });
  assert.equal(m.summary, "ALP need 43 runs in 244 balls");
});

test("anything unsure stays with the page: behind it, another innings, an unnamed player, a page record read differently", () => {
  assert.equal(overlayRecord(shown, { ...later, k: "55/1(9.0" }), null);
  assert.equal(overlayRecord(shown, { ...later, k: "" }), null);
  assert.equal(overlayRecord(shown, { ...later, p: "P1.NEW" }), null);
  assert.ok(overlayRecord(shown, { ...later, p: "P1.NEW" }, { NEW: "Three" }));
  assert.equal(overlayRecord({ ...shown, score1: "58-1" }, later), null);
  assert.equal(overlayRecord(shown, null), null);
});

test("a snapshot shows the polled score, and the page's when the poll fails", async () => {
  const wrap = (sv) => `<script id="app-root-state">${JSON.stringify({ "x/v3/getSV3": sv }).replace(/"/g, "&q;")}</script>`;
  const home = `<script id="app-root-state">{}</script>`;
  const run = async (feedBase, getJson) => {
    const feed = createFeed({ base: () => "https://source.test", feedBase: () => feedBase, getJson, getText: async () => "match_id,date,start_utc,gender,format,series,team_a,team_b,venue,status,url\n1AB,2026-01-01," + new Date(Date.now() - 3600e3).toISOString() + ",male,ODI,S,Alpha,Beta,V,Live,/m-1AB\n",
      getHtml: async (u) => (u.endsWith("/m-1AB") ? wrap(shown) : home), loadIdentity: async () => ({ size: 0, byOurId: new Map(), bySourceId: new Map(), byName: new Map() }), liveWaitMs: Infinity });
    return feed.snapshot();
  };
  const json = async (u) => { if (u.includes("getSV3")) return later; if (u.includes("getSC4")) return null; return { lines: [] }; };
  const fast = await run("https://polled.test/v3", json);
  assert.equal(fast.reads.polled, 1);
  assert.equal(fast.matches[0].teams.find((x) => x.name === "Alpha").runs, 63);
  const off = await run("https://polled.test/v3", async (u) => { if (u.includes("polled")) throw new Error("down"); return { lines: [] }; });
  assert.equal(off.reads.polled, 0);
  assert.equal(off.matches[0].teams.find((x) => x.name === "Alpha").runs, 59);
});

test("the log sums up how far behind the record the page and our site were", () => {
  assert.equal(siteStateId({ teams: [{ batting: false }, { batting: true, runs: 59, wkts: 1, overs: 9.1 }] }), stateId(parseScoreFeed(record)));
  const [match, all] = summarise([{ key: "1AB", fmt: "T20", lagMs: 6000 }, { key: "1AB", against: "site", lagMs: 9000 }, { key: "1AB", against: "site", lagMs: -2000 }, { key: "1AB", side: "feed", error: "HTTP 500" }]);
  assert.deepEqual([match.page.states, match.page.recordFirst, match.site.otherFirst, match.errors.feed], [1, 1, 1, 1]);
  assert.equal(all.key, "all");
});

test("the polled scorecard takes the page's names; a new unnamed player or an older card stays with the page", () => {
  const rows = (d, bowler) => [{ c: "AA", d, b: ["P1.24.28.3.1/-/"], a: [`${bowler}.45.49.0.1`] }];
  const card = (own) => `<script id="app-root-state">${JSON.stringify({ "x/v3/getSC4": own, "x/map": { p: [{ f_key: "P1", n: "One" }, { f_key: "B1", n: "Bowl" }], t: [{ f_key: "AA", n: "Alpha" }] } }).replace(/"/g, "&q;")}</script>`;
  const out = cardFromRows(rows("59/1(55", "B1"), card(rows("55/1(54", "B1")));
  assert.deepEqual([out.innings[0].runs, out.card[0].batters[0].name], [59, "One"]);
  assert.equal(cardFromRows(rows("59/1(55", "NEW"), card(rows("55/1(54", "B1"))), null);
  assert.ok(cardFromRows(rows("59/1(55", "NEW"), card(rows("55/1(54", "NEW"))));
  assert.equal(cardFromRows(rows("55/1(54", "B1"), card(rows("59/1(55", "B1"))), null);
});

test("a match page that can no longer be read is not used for ever: its old status would hold a finished match in play", async () => {
  const wrap = (sv) => `<script id="app-root-state">${JSON.stringify({ "x/v3/getSV3": sv }).replace(/"/g, "&q;")}</script>`;
  const home = `<script id="app-root-state">{}</script>`;
  let t = Date.now(), pageUp = true;
  const feed = createFeed({ base: () => "https://source.test", feedBase: () => "https://polled.test/v3", now: () => t, ttlMs: 0,
    getJson: async (u) => { if (u.includes("getSV3")) return later; if (u.includes("getSC4")) return null; return { lines: [] }; },
    getText: async () => "match_id,date,start_utc,gender,format,series,team_a,team_b,venue,status,url\n1AB,2026-01-01," + new Date(t - 3600e3).toISOString() + ",male,ODI,S,Alpha,Beta,V,Live,/m-1AB\n",
    getHtml: async (u) => { if (!u.includes("1AB")) return home; if (!pageUp) throw new Error("HTTP 404"); return u.endsWith("/m-1AB") ? wrap(shown) : home; },
    loadIdentity: async () => ({ size: 0, byOurId: new Map(), bySourceId: new Map(), byName: new Map() }), liveWaitMs: Infinity, details: false }); // the match-state writer reads no match-details page, so nothing else replaces a held page
  const first = await feed.snapshot();
  assert.equal(first.matches[0].summary, "ALP need 43 runs in 244 balls");
  pageUp = false;
  t += 60e3;
  const soon = await feed.snapshot();
  assert.equal(soon.matches[0]?.status, "live", "a page that failed a minute ago still stands in");
  t += 10 * 60e3;
  const later2 = await feed.snapshot(); console.log("DBG", JSON.stringify(soon.reads), JSON.stringify(later2.reads), later2.matches.map((m) => [m.status, m.summary]));
  assert.ok(!later2.matches.some((m) => m.status === "live"), "ten minutes on, the old page no longer keeps the match in play");
});
