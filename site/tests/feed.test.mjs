import test from "node:test";
import assert from "node:assert/strict";
import { CARD_BUDGET_MS, createFeed } from "@cricket/engine/feed.js";
import { NO_IDENTITY } from "@cricket/engine/identity.js";
import { sourceKey } from "./source-shapes.mjs";

function pageHtml(payload) {
  return `<script id="app-root-state">${JSON.stringify(payload).replace(/"/g, "&q;")}</script>`;
}

// the keys the source writes now (`getFixture|{"type":…}`, `getSV3?key=…`): a reader that only knows the bare path fails every test here
const FIXTURE = sourceKey("schedule", "/fixture/getFixture");
const LIVE = sourceKey("match", "/v3/getSV3");
const START = "2026-11-05T03:00:00Z";

const schedule = pageHtml({
  [FIXTURE]: [
    {
      team1: "West Indies", team2: "Bangladesh", t1SName: "WI", t2SName: "BAN",
      s1: "13-1", o1: "4.3", t: Date.parse(START), status: 1, winningTeam: -1, w: -1,
      statusText: "Live", fo: "Test", mf: "LIVE1", link: "/match/live",
    },
    {
      team1: "India", team2: "New Zealand", t1SName: "IND", t2SName: "NZ",
      s1: "143-5", o1: "22.4", s2: "185", o2: "40.2", t: Date.parse("2026-11-04T03:00:00Z"), status: 2, winningTeam: 1, w: 1,
      result: "IND won by 5 wickets", fo: "ODI", mf: "DONE1", link: "/match/done",
    },
  ],
});

const livePage = pageHtml({
  [LIVE]: {
    team1_f_n: "West Indies", team2_f_n: "Bangladesh", status: 1,
    score1: "20-1", over1: "6.0", player_full_name1: "Kavem Hodge", run1: "4", ball1: "(3)",
  },
});

test("qualifying in-play quotes can open a source-live scorecard without pre-match prices", async () => {
  const markets = [{ kind: "ou", market: "West Indies Runs in Over 7", line: 6.5, under: 1.9 }];
  const make = (offer) => createFeed({
    base: () => "https://src.test",
    getJson: async () => ({}),
    getText: async () => "",
    loadIdentity: async () => NO_IDENTITY,
    loadInplay: async () => ({ matches: [offer] }),
    getHtml: async (url) => url.includes("/match/") ? livePage : schedule,
    cardBudgetMs: Infinity,
    now: () => Date.parse(START) + 3600e3,
  });
  const offer = { home: "West Indies", away: "Bangladesh", kickoff: START, lines: markets };
  const live = await make(offer).snapshot();
  assert.equal(live.matches.length, 1);
  assert.equal(live.matches[0].inplayPriced, true);
  assert.deepEqual(live.matches[0].lines, []);
  // another side or another day: the match is still shown as in play, but not as priced
  for (const other of [{ ...offer, away: "Bangladesh U19" }, { ...offer, kickoff: "2026-11-06T03:00:00Z" }]) {
    const body = await make(other).snapshot();
    assert.deepEqual(body.matches.map((m) => [m.id, !!m.inplayPriced]), [["LIVE1", false]]);
  }
});

test("a match the source's lists dropped mid-game keeps its in-play flag once its page proves it live", async () => {
  // 22 Dec 2026: the schedule file read Completed (no result) mid-chase, the lists no longer had the match, and every in-play line left the site
  const offer = { home: "West Indies", away: "Bangladesh", kickoff: START, lines: [{ kind: "player_runs", player: "Kavem Hodge", line: 24.5 }] };
  for (const status of ["Completed", "Started"]) {
    const csv = `start_utc,match_id,format,team_a,team_b,status,url,result\n${START},LIVE1,Test,West Indies,Bangladesh,${status},/match/live,\n`;
    const body = await createFeed({
      base: () => "https://src.test",
      booksUrl: "books",
      scheduleUrl: "schedule.csv",
      getJson: async () => ({ lines: [{ match: "West Indies vs Bangladesh", start_utc: START, fmt: "Test" }] }),
      getText: async () => csv,
      loadIdentity: async () => NO_IDENTITY,
      loadInplay: async () => ({ matches: [offer] }),
      getHtml: async (url) => (url.includes("/match/live") ? livePage : ""),
      cardBudgetMs: Infinity,
      now: () => Date.parse(START) + 3600e3,
    }).snapshot();
    assert.deepEqual(body.matches.map((m) => [m.id, m.status, !!m.inplayPriced]), [["LIVE1", "live", true]], status);
  }
});

test("snapshot returns live cards without waiting on a slow finished card", async () => {
  assert.equal(CARD_BUDGET_MS, 700);
  const calls = [];
  let t = 0;
  const feed = createFeed({
    now: () => t,
    cardBudgetMs: 40,
    base: () => "https://src.test",
    booksUrl: "books",
    scheduleUrl: "schedule.csv",
    getJson: async () => ({
      lines: [
        { match: "West Indies vs Bangladesh", start_utc: START, fmt: "Test" },
        { match: "India vs New Zealand", start_utc: "2026-11-04T03:00:00Z", fmt: "ODI" },
      ],
    }),
    getText: async () => "",
    loadIdentity: async () => NO_IDENTITY,
    getHtml: async (url) => {
      calls.push(url);
      if (url.endsWith("/") || url.endsWith("/schedule")) return schedule;
      if (url.includes("/match/live")) return livePage;
      if (url.includes("/match/done")) {
        await new Promise((r) => setTimeout(r, 200));
        return livePage;
      }
      return "";
    },
  });
  const t0 = Date.now();
  const body = await feed.snapshot();
  const wall = Date.now() - t0;
  assert.ok(wall < 180, `snapshot waited ${wall}ms for the slow card`);
  const live = body.matches.find((m) => m.id === "LIVE1");
  const done = body.matches.find((m) => m.id === "DONE1");
  assert.ok(live, "priced live match is in the body");
  assert.ok((live.players || []).some((p) => p.name === "Kavem Hodge"), "the live match page was read");
  assert.equal((done?.players || []).length, 0, "the slow finished card is not in this response");
  await new Promise((r) => setTimeout(r, 250));
  t += 20_000;
  const again = await feed.snapshot();
  const done2 = again.matches.find((m) => m.id === "DONE1");
  assert.ok((done2?.players || []).length > 0, "the finished card is kept for the next snapshot");
  assert.ok(calls.some((u) => u.includes("/match/done")), "the finished card was still requested");
});

test("the fast score feed refreshes live cards while reusing discovery and completed cards", async () => {
  const calls = [];
  let at = Date.parse(START) - 12 * 60 * 60_000;
  const feed = createFeed({
    now: () => at,
    ttlMs: 3000,
    base: () => "https://src.test",
    getJson: async () => ({ lines: [
      { match: "West Indies vs Bangladesh", start_utc: START, fmt: "Test" },
      { match: "India vs New Zealand", start_utc: "2026-11-04T03:00:00Z", fmt: "ODI" },
    ] }),
    getText: async () => "",
    loadIdentity: async () => NO_IDENTITY,
    getHtml: async (url) => {
      calls.push(url);
      return url.includes("/match/") ? livePage : schedule;
    },
  });
  const first = await feed.snapshot();
  assert.deepEqual(first.matches.map((match) => match.id), ["LIVE1", "DONE1"]);
  assert.equal(first.delaySec, 3);
  at += 2999;
  assert.equal(await feed.snapshot(), first);
  at += 1;
  assert.notEqual(await feed.snapshot(), first);
  assert.equal(calls.filter((url) => url.endsWith("/schedule")).length, 1);
  assert.equal(calls.filter((url) => url.endsWith("/match/live")).length, 2);
  assert.equal(calls.filter((url) => url.endsWith("/match/done")).length, 1);
});

test("a busy day: 22 live and 12 upcoming do not crowd out a finished match's scorecard, and it is kept", async () => {
  const row = (i, status, t, extra = {}) => ({
    team1: `Home ${i}`, team2: `Away ${i}`, t1SName: `H${i}`, t2SName: `A${i}`, t: Date.parse(t), fo: "T20", mf: `M${i}`, link: `/match/m${i}`, ...extra,
    ...(status === "live" ? { s1: "50-1", o1: "6.0", status: 1, winningTeam: -1, w: -1, statusText: "Live" } : status === "final" ? { s1: "150-5", o1: "20.0", s2: "151-4", o2: "19.0", status: 2, winningTeam: 1, w: 1, result: "Away won" } : { status: 0, statusText: "Upcoming" }),
  });
  const rows = [
    ...Array.from({ length: 22 }, (_, i) => row(i, "live", "2026-11-05T02:00:00Z")),
    ...Array.from({ length: 12 }, (_, i) => row(100 + i, "upcoming", "2026-11-05T03:20:00Z")),
    row(200, "final", "2026-11-05T00:00:00Z"),
  ];
  const sched = pageHtml({ [FIXTURE]: rows });
  const page = pageHtml({ [LIVE]: { team1_f_n: "Home 200", team2_f_n: "Away 200", status: 2, score1: "150-5", over1: "20.0", score2: "151-4", over2: "19.0", player_full_name1: "Kavem Hodge", run1: "40", ball1: "(30)" } });
  let t = Date.parse("2026-11-05T03:00:00Z");
  const feed = createFeed({
    now: () => t, cardBudgetMs: 1000, base: () => "https://src.test", booksUrl: "books", scheduleUrl: "schedule.csv",
    getJson: async () => ({ lines: rows.map((r) => ({ match: `${r.team1} vs ${r.team2}`, start_utc: new Date(r.t).toISOString().replace(".000", ""), fmt: "T20" })) }),
    getText: async () => "", loadIdentity: async () => NO_IDENTITY,
    getHtml: async (url) => (url.endsWith("/") || url.endsWith("/schedule") ? sched : url.includes("/match/m200") ? page : url.includes("/match/") ? "" : ""),
  });
  const body = await feed.snapshot();
  assert.equal(body.matches.filter((m) => m.status === "live").length, 22);
  const done = body.matches.find((m) => m.id === "M200");
  assert.ok((done?.players || []).some((p) => p.name === "Kavem Hodge"), "the finished match has its scorecard");
  t += 20_000;
  const again = await feed.snapshot();
  assert.ok((again.matches.find((m) => m.id === "M200")?.players || []).length > 0, "and it is still there on the next round");
});

// --- paced reads: a day with 25 live and 40 upcoming ---
function busyDay({ live = 25, upcoming = 40, final = 10, start = "2026-11-05T03:00:00Z" } = {}) {
  const row = (i, status, t) => ({
    team1: `Home ${i}`, team2: `Away ${i}`, t1SName: `H${i}`, t2SName: `A${i}`, t: Date.parse(t), fo: "T20", mf: `M${i}`, link: `/match/m${i}`,
    ...(status === "live" ? { s1: "50-1", o1: "6.0", status: 1, winningTeam: -1, w: -1, statusText: "Live" } : status === "final" ? { s1: "150-5", o1: "20.0", s2: "151-4", o2: "19.0", status: 2, winningTeam: 1, w: 1, result: "Away won" } : { status: 0, statusText: "Upcoming" }),
  });
  const rows = [
    ...Array.from({ length: live }, (_, i) => row(i, "live", "2026-11-05T02:00:00Z")),
    ...Array.from({ length: upcoming }, (_, i) => row(100 + i, "upcoming", "2026-11-05T03:20:00Z")),
    ...Array.from({ length: final }, (_, i) => row(200 + i, "final", "2026-11-05T00:00:00Z")),
  ];
  const sched = pageHtml({ [FIXTURE]: rows });
  const page = (id) => pageHtml({ [LIVE]: Number(id) >= 100 && Number(id) < 200 ? { team1_f_n: `Home ${id}`, team2_f_n: `Away ${id}`, status: 0 } : Number(id) >= 200 ? { team1_f_n: `Home ${id}`, team2_f_n: `Away ${id}`, status: 2, score1: "150-5", over1: "20.0", score2: "151-4", over2: "19.0" } : { team1_f_n: `Home ${id}`, team2_f_n: `Away ${id}`, status: 1, score1: "60-1", over1: "7.0", player_full_name1: "Kavem Hodge", run1: "40", ball1: "(30)" } });
  const calls = [];
  let t = Date.parse(start);
  const mk = (over = {}) => createFeed({
    now: () => t, cardBudgetMs: 50, liveWaitMs: 200, pageMs: 100, base: () => "https://src.test", booksUrl: "books", scheduleUrl: "schedule.csv",
    getJson: async () => ({ lines: rows.map((r) => ({ match: `${r.team1} vs ${r.team2}`, start_utc: new Date(r.t).toISOString().replace(".000", ""), fmt: "T20" })) }),
    getText: async () => "", loadIdentity: async () => NO_IDENTITY,
    getHtml: async (url) => { calls.push(url); if (url.endsWith("/") || url.endsWith("/schedule")) return sched; const id = /\/match\/m(\d+)/.exec(url)?.[1]; return id ? page(id) : ""; },
    ...over,
  });
  return { mk, calls, advance: (ms) => { t += ms; } };
}

test("a busy day: every live card is read, the rest are paced inside the budget and nothing is read twice in a round", async () => {
  const { mk, calls } = busyDay();
  const feed = mk({ readBudget: 40 });
  const body = await feed.snapshot();
  const reads = calls.filter((u) => u.includes("/match/m"));
  assert.ok(reads.length <= 40 * 3, `at most 3 page reads per match (match, scorecard, details) within the budget, got ${reads.length}`);
  assert.equal(body.matches.filter((m) => m.status === "live").length, 25, "all 25 live");
  assert.equal(body.reads.live, 25);
  assert.ok(body.reads.skipped >= 0);
  for (let i = 0; i < 25; i++) assert.ok(reads.some((u) => u.endsWith(`/match/m${i}`)), `live match ${i} was read`);
  assert.equal(new Set(reads).size, reads.length, "no page is read twice in one round");
});

test("upcoming matches inside the match-sheet window are read once in two minutes; finished ones once in ten", async () => {
  const day = busyDay({ live: 2, upcoming: 3, final: 2, start: "2026-11-05T02:00:00Z" }); // upcoming start 03:20: 80 minutes off
  const feed = day.mk();
  await feed.snapshot();
  const m100 = () => day.calls.filter((u) => u.endsWith("/match/m100")).length;
  assert.equal(m100(), 1, "80 minutes before the start: read already (named squad, form and H2H are on the sheet well ahead)");
  day.advance(20_000);
  await feed.snapshot();
  assert.equal(m100(), 1, "not again within two minutes");
  const finals = () => day.calls.filter((u) => u.endsWith("/match/m200")).length;
  const heldAt = finals();
  day.advance(2 * 60e3);
  await feed.snapshot();
  assert.equal(m100(), 2, "again after two minutes");
  assert.equal(finals(), heldAt, "a finished match is held for ten minutes: no read in these rounds");
});

test("an upcoming match is read every two minutes until both playing XIs are on its sheet, then not again", async () => {
  const day = busyDay({ live: 0, upcoming: 1, final: 0, start: "2026-11-05T02:00:00Z" });
  const D = "https://src.test/api/v3/getIV4?key=X", MAP = "https://src.test/mapping/getHomeMapDatamatchinfo";
  const ids = (p, n) => Array.from({ length: n }, (_, i) => `${p}${i}`);
  const pack = (xs) => xs.map((x) => `${x}..1.1.0.0.0.0.1`).join("-");
  const names = [...ids("A", 11), ...ids("B", 11)].map((k) => ({ f_key: k, n: `P ${k}` }));
  let xi = "";
  const details = () => pageHtml({ [D]: { t: "4L-4N", tb: "", tp: xi }, [MAP]: { p: names, t: [{ f_key: "4L", n: "Home 100" }, { f_key: "4N", n: "Away 100" }] } });
  const feed = day.mk({ getHtml: async (url) => {
    day.calls.push(url);
    if (/\/match-details$/.test(url)) return details();
    if (url.endsWith("/") || url.endsWith("/schedule")) return pageHtml({ [FIXTURE]: [{ team1: "Home 100", team2: "Away 100", t1SName: "H", t2SName: "A", t: Date.parse("2026-11-05T03:20:00Z"), fo: "T20", mf: "M100", link: "/match/m100", status: 0, statusText: "Upcoming" }] });
    return pageHtml({ [LIVE]: { team1_f_n: "Home 100", team2_f_n: "Away 100", status: 0 } });
  } });
  const reads = () => day.calls.filter((u) => u.endsWith("/match/m100")).length;
  await feed.snapshot();
  assert.equal(reads(), 1);
  xi = `${pack(ids("A", 11))}/${pack(ids("B", 11))}`;
  day.advance(2 * 60e3 + 1000);
  const withXi = await feed.snapshot();
  assert.equal(reads(), 2, "read again: the XIs were still unknown");
  assert.equal(withXi.matches.find((m) => m.id === "M100")?.squads?.[0]?.kind ?? "confirmed", "confirmed");
  day.advance(10 * 60e3);
  await feed.snapshot();
  assert.equal(reads(), 2, "both XIs known: nothing left to wait for, no more reads while it is upcoming");
});

test("a live page that is slow or fails keeps its last good read, marked stale, and the response still goes out", async () => {
  const row = (i) => ({ team1: `Home ${i}`, team2: `Away ${i}`, t1SName: `H${i}`, t2SName: `A${i}`, t: Date.parse("2026-11-05T02:00:00Z"), fo: "T20", mf: `M${i}`, link: `/match/m${i}`, s1: "50-1", o1: "6.0", status: 1, winningTeam: -1, w: -1, statusText: "Live" });
  const rows = [0, 1, 2].map(row);
  const sched = pageHtml({ [FIXTURE]: rows });
  const page = (id) => pageHtml({ [LIVE]: { team1_f_n: `Home ${id}`, team2_f_n: `Away ${id}`, status: 1, score1: "60-1", over1: "7.0", player_full_name1: "Kavem Hodge", run1: "40", ball1: "(30)" } });
  let down = false, t = Date.parse("2026-11-05T03:00:00Z");
  const feed = createFeed({
    now: () => t, cardBudgetMs: 50, liveWaitMs: 300, pageMs: 100, base: () => "https://src.test", booksUrl: "books", scheduleUrl: "schedule.csv",
    getJson: async () => ({ lines: rows.map((r) => ({ match: `${r.team1} vs ${r.team2}`, start_utc: new Date(r.t).toISOString().replace(".000", ""), fmt: "T20" })) }),
    getText: async () => "", loadIdentity: async () => NO_IDENTITY,
    getHtml: (url) => (down && url.includes("/match/m1") ? new Promise(() => {}) : Promise.resolve(url.endsWith("/") || url.endsWith("/schedule") ? sched : /\/match\/m(\d+)/.test(url) ? page(/\/match\/m(\d+)/.exec(url)[1]) : "")),
  });
  const first = await feed.snapshot();
  assert.ok(first.matches.find((m) => m.id === "M1").teams.some((x) => x.display), "read fine the first time");
  down = true;
  t += 20_000; // past the 15 s the snapshot is held
  const t0 = Date.now();
  const second = await feed.snapshot();
  assert.ok(Date.now() - t0 < 2000, "the response did not wait for the hung page");
  const m1 = second.matches.find((m) => m.id === "M1");
  assert.ok(m1.teams.some((x) => x.display), "it still has its last good score");
  assert.equal(m1.stale, true, "marked stale");
  assert.equal(second.matches.find((m) => m.id === "M0").stale, undefined, "the others are fresh");
  assert.equal(second.reads.timedOut, 1);
});

test("the published T20 feed shows a ground delay and clears it when play resumes", async () => {
  let t = Date.parse(START);
  let delayed = true;
  const list = (comment1) => pageHtml({ [FIXTURE]: [{
    team1: "Side A", team2: "Side B", fo: "T20", mf: "T20-1", link: "/match/t20",
    t: Date.parse(START), s1: "120-5", status: 1, statusText: "Live", comment1,
  }] });
  const feed = createFeed({
    now: () => t, base: () => "https://src.test", cardBudgetMs: Infinity,
    getJson: async () => ({ lines: [{ match: "Side A vs Side B", start_utc: START, fmt: "T20" }] }),
    getText: async () => "", loadIdentity: async () => NO_IDENTITY,
    getHtml: async (url) => {
      if (url.endsWith("/schedule")) return list("");
      if (url.endsWith("/")) return list(delayed ? "Ground delay" : "");
      if (url.endsWith("/match/t20")) return pageHtml({ [LIVE]: {
        team1_f_n: "Side A", team2_f_n: "Side B", score1: "120-5", score2: "101-4",
        status: 1, comment1: "Side B need 20 runs",
      } });
      return "";
    },
  });

  const [paused] = (await feed.snapshot()).matches;
  assert.equal(paused.status, "live");
  assert.equal(paused.session, "Ground delay");
  assert.equal(paused.summary, "Ground delay");
  assert.equal(paused.teams[1].runs, 101);
  delayed = false;
  t += 20_000;
  const [resumed] = (await feed.snapshot()).matches;
  assert.equal(resumed.status, "live");
  assert.equal(resumed.session, "");
  assert.equal(resumed.summary, "Side B need 20 runs");
});

test("a priced toss delay with no score stays live on the published feed", async () => {
  const start = "2026-11-28T08:10:00Z";
  const list = pageHtml({ [FIXTURE]: [{
    team1: "Sydney Thunder Women", team2: "Sydney Sixers Women", fo: "T20", mf: "12Y5",
    link: "/match/wbbl", t: Date.parse(start), status: 0, statusText: "Toss Delay",
  }] });
  const feed = createFeed({
    now: () => Date.parse("2026-11-28T08:25:00Z"), base: () => "https://src.test", cardBudgetMs: Infinity,
    getJson: async () => ({ lines: [{ match: "Sydney Thunder Women vs Sydney Sixers Women", start_utc: start, fmt: "T20" }] }),
    getText: async () => "", loadIdentity: async () => NO_IDENTITY,
    getHtml: async (url) => {
      if (url.endsWith("/") || url.endsWith("/schedule")) return list;
      if (url.endsWith("/match/wbbl")) return pageHtml({ [LIVE]: {
        team1_f_n: "Sydney Thunder Women", team2_f_n: "Sydney Sixers Women", status: 0, comment1: "Toss Delay",
      } });
      return "";
    },
  });
  const [m] = (await feed.snapshot()).matches;
  assert.equal(m.status, "live");
  assert.equal(m.session, "Toss delay");
  assert.equal(m.summary, "Toss Delay");
  assert.equal(m.teams.every((t) => !t.display), true);
});

test("settle: false leaves out each match's `lines` (the match-state writer without alerts never reads them); the default keeps them", async () => {
  const mk = (extra) => createFeed({
    now: () => 0, cardBudgetMs: 40, base: () => "https://src.test", booksUrl: "books", scheduleUrl: "schedule.csv", ...extra,
    getJson: async () => ({ lines: [{ pid: "p1", player: "Kavem Hodge", book_name: "Kavem Hodge", team: "West Indies", stat: "runs", line: 10.5, match: "West Indies vs Bangladesh", start_utc: START, fmt: "Test" }] }),
    getText: async () => "", loadIdentity: async () => NO_IDENTITY,
    getHtml: async (url) => (url.endsWith("/") || url.endsWith("/schedule") ? schedule : url.includes("/match/live") ? livePage : ""),
  });
  const on = (await mk({}).snapshot()).matches.find((m) => m.id === "LIVE1");
  const off = (await mk({ settle: false }).snapshot()).matches.find((m) => m.id === "LIVE1");
  assert.ok(Array.isArray(on.lines));
  assert.ok(off && !("lines" in off));
  assert.equal(off.status, on.status);
});

test("shareInflight: false never awaits a read another call started (a Worker's feed outlives its requests); the default shares one read", async () => {
  const mk = (extra) => { let reads = 0; const feed = createFeed({
    now: () => 0, cardBudgetMs: 40, base: () => "https://src.test", booksUrl: "books", scheduleUrl: "schedule.csv", ...extra,
    getJson: async () => { reads++; await new Promise((r) => setTimeout(r, 30)); return { lines: [] }; },
    getText: async () => "", loadIdentity: async () => NO_IDENTITY, getHtml: async (url) => (url.endsWith("/") || url.endsWith("/schedule") ? schedule : ""),
  }); return { feed, reads: () => reads }; };
  const shared = mk({}); await Promise.all([shared.feed.snapshot(), shared.feed.snapshot()]);
  const own = mk({ shareInflight: false }); await Promise.all([own.feed.snapshot(), own.feed.snapshot()]);
  assert.equal(shared.reads(), 1);
  assert.equal(own.reads(), 2);
});

test("every match in play is published: priced first, then unpriced ones, and a first-class match only our schedule marks Live once its page says so", async () => {
  const csv = "start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url,result\n"
    + `${START},FC1,Shield,FC,male,Victoria,Queensland,V,Live,/match/fc,\n`
    + `${START},FC2,Shield,FC,male,Tasmania,South Australia,V,Live,/match/over,\n`
    + `${START},FC3,Shield,FC,male,NSW,Western Australia,V,Live,/match/silent,\n`;
  const fcPage = pageHtml({ [LIVE]: { team1_f_n: "Victoria", team2_f_n: "Queensland", status: 1, score1: "379-8", over1: "100.0" } });
  const overPage = pageHtml({ [LIVE]: { team1_f_n: "Tasmania", team2_f_n: "South Australia", status: 2, score1: "200", over1: "60.0", B: "Tasmania won by 8 wickets" } });
  const feed = createFeed({
    base: () => "https://src.test",
    getJson: async () => ({}),
    getText: async () => csv,
    loadIdentity: async () => NO_IDENTITY,
    getHtml: async (url) => url === "https://src.test/" ? pageHtml({ desktopTopMatchesRaw: { LIVE1: {} } })
      : url.includes("/match/fc") ? fcPage : url.includes("/match/over") ? overPage : url.includes("/match/silent") ? "" : url.includes("/match/") ? livePage : schedule,
    cardBudgetMs: Infinity,
    now: () => Date.parse(START) + 3600e3,
  });
  const body = await feed.snapshot();
  // Source A page proves live (FC1) or final (FC2); a silent schedule-only page (FC3) is dropped
  assert.deepEqual(body.matches.map((m) => [m.id, m.status, m.fmt]), [["LIVE1", "live", "Test"], ["FC1", "live", "FC"], ["FC2", "final", "FC"]]);
  assert.equal(body.matches[1].teams[0].runs, 379);
  assert.ok(body.matches.every((m) => !("url" in m)));
});

test("a source Test whose id is a schedule long link slug takes our schedule row's FC format", async () => {
  // the source calls a first-class game Test; our schedule row (long link slug ending in the source key) says FC
  const long = "vic-v-qld-shield-match-updates-ABC1";
  const csv = "start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url,result\n"
    + `${START},${long},Shield,FC,male,West Indies,Bangladesh,V,Live,/match/vic-v-qld-shield-match-updates-ABC1,\n`;
  const src = pageHtml({ [FIXTURE]: [{
    team1: "West Indies", team2: "Bangladesh", t1SName: "WI", t2SName: "BAN",
    s1: "13-1", o1: "4.3", t: Date.parse(START), status: 1, winningTeam: -1, w: -1,
    statusText: "Live", fo: "Test", mf: "ABC1", link: "/match/vic-v-qld-shield-match-updates-ABC1",
  }] });
  const feed = createFeed({
    base: () => "https://src.test", getJson: async () => ({}), getText: async () => csv,
    loadIdentity: async () => NO_IDENTITY, cardBudgetMs: Infinity, now: () => Date.parse(START) + 3600e3,
    getHtml: async (url) => url === "https://src.test/" ? pageHtml({ [FIXTURE]: [] })
      : url.endsWith("/schedule") ? src : url.includes("/match/") ? livePage : "",
  });
  const hit = (await feed.snapshot()).matches.find((m) => m.id === "ABC1");
  assert.ok(hit, "the source Test is on the live body");
  assert.equal(hit.fmt, "FC", "our schedule row, found by the source key ending its long id, says FC");
});

test("the compact top-matches home shape counts as a successful read, not an unread list", async () => {
  const feed = createFeed({
    base: () => "https://src.test", getJson: async () => ({}), getText: async () => "",
    loadIdentity: async () => NO_IDENTITY, now: () => Date.parse(START) + 3600e3,
    getHtml: async (url) => url === "https://src.test/" ? pageHtml({ desktopTopMatchesRaw: { LIVE1: {} } })
      : url.endsWith("/schedule") ? schedule : livePage,
  });
  const body = await feed.snapshot();
  assert.equal("unread" in body, false);
  assert.equal(body.matches.find((m) => m.id === "LIVE1")?.status, "live");
});

test("an unavailable home list leaves the live matches in the feed", async () => {
  const feed = createFeed({
    base: () => "https://src.test", getJson: async () => ({}), getText: async () => "",
    loadIdentity: async () => NO_IDENTITY, now: () => Date.parse(START) + 3600e3,
    getHtml: async (url) => url === "https://src.test/" ? "" : url.endsWith("/schedule") ? schedule : livePage,
  });
  const hit = (await feed.snapshot()).matches.find((m) => m.id === "LIVE1");
  assert.equal(hit.status, "live");
  assert.equal("homeLive" in hit, false, "the rail no longer reads a home-strip flag");
});

test("a first-class match whose id our schedule has stale is read from the page the source links it by now", async () => {
  const csv = "start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url,result\n"
    + `${START},FC1,Shield,FC,male,Victoria,Queensland,V,Live,/match/vic-v-qld-shield-match-updates-OLD1,\n`;
  const fcPage = pageHtml({ [LIVE]: { team1_f_n: "Victoria", team2_f_n: "Queensland", status: 1, score1: "379-8", over1: "100.0" } });
  const asked = [];
  const feed = createFeed({
    base: () => "https://src.test",
    getJson: async () => ({}),
    getText: async () => csv,
    loadIdentity: async () => NO_IDENTITY,
    getHtml: async (url) => {
      asked.push(url);
      if (url.includes("-NEW1")) return fcPage;
      if (url.includes("-OLD1")) return ""; // the old page is a 404: nothing comes back
      return url === "https://src.test/" ? `${schedule}<a href="/match/vic-v-qld-shield-match-updates-NEW1">card</a>` : schedule;
    },
    cardBudgetMs: Infinity,
    now: () => Date.parse(START) + 3600e3,
  });
  const body = await feed.snapshot();
  const fc = body.matches.find((m) => m.id === "FC1");
  assert.equal(fc?.teams[0].runs, 379, "the score comes from the newer page");
  assert.ok(asked.some((u) => u.includes("-NEW1")) && !asked.some((u) => u.includes("-OLD1")), "the old page is not asked");
});

test("a live match's details page is read once in two minutes, its score pages every round", async () => {
  const { mk, calls, advance } = busyDay({ live: 3, upcoming: 0, final: 0 });
  const feed = mk({ liveWaitMs: Infinity });
  const count = async () => {
    calls.length = 0;
    await feed.snapshot();
    const of = calls.filter((u) => /m0(\D|$)/.test(u));
    return [of.length, of.filter((u) => /details/.test(u)).length];
  };
  assert.deepEqual(await count(), [3, 1]);
  advance(20_000);
  assert.deepEqual(await count(), [2, 0]);
  advance(110_000);
  assert.deepEqual(await count(), [3, 1]);
});

test("a live score that stops moving for 20 minutes is shown as paused, and the badge clears once it moves; a break the source names is left alone", async () => {
  const { SCORE_PAUSED, SCORE_PAUSED_MS } = await import("@cricket/engine/feed.js");
  const { isResultLine, sessionBadge } = await import("@cricket/engine/live.js");
  let t = Date.parse(START), score2 = "153-3", comment1 = "";
  const list = () => pageHtml({ [FIXTURE]: [{
    team1: "Goa", team2: "Delhi", fo: "ODI", mf: "ODI-1", link: "/match/odi", t: Date.parse(START), s1: "267-8", status: 1, statusText: "Live", comment1,
  }] });
  const feed = createFeed({
    now: () => t, base: () => "https://src.test", cardBudgetMs: Infinity,
    getJson: async () => ({ lines: [{ match: "Goa vs Delhi", start_utc: START, fmt: "ODI" }] }),
    getText: async () => "", loadIdentity: async () => NO_IDENTITY,
    getHtml: async (url) => {
      if (url.endsWith("/schedule") || url.endsWith("/")) return list();
      if (url.endsWith("/match/odi")) return pageHtml({ [LIVE]: { team1_f_n: "Goa", team2_f_n: "Delhi", score1: "267-8", score2, status: 1, comment1: comment1 || "Delhi need 115 runs" } });
      return "";
    },
  });
  const at = async (ms) => { t += ms; return (await feed.snapshot()).matches[0]; };
  assert.equal((await at(0)).session, "");
  assert.equal((await at(SCORE_PAUSED_MS - 60e3)).session, "", "19 minutes still is not enough");
  const paused = await at(60e3);
  assert.equal(paused.status, "live");
  assert.equal(paused.session, SCORE_PAUSED);
  assert.equal(paused.scorePaused, true);
  assert.equal(sessionBadge(paused.session), "Score paused");
  assert.equal(isResultLine(paused.session), false);
  score2 = "160-3";
  const moving = await at(20_000);
  assert.equal(moving.session, "");
  assert.equal(moving.scorePaused, undefined);
  // the source names a break: its badge stays, the score's clock starts again when play resumes
  comment1 = "Rain delay";
  assert.equal((await at(SCORE_PAUSED_MS + 60e3)).session, "Rain delay");
  comment1 = "";
  assert.equal((await at(20_000)).session, "", "play is back on: the clock starts again");
  assert.equal((await at(SCORE_PAUSED_MS)).session, SCORE_PAUSED);
});

test("a match our file calls Completed with no result is not published live before its page is read, and a first-class match past five days is over", async () => {
  const fcStart = "2026-10-30T08:00:00Z";
  const csv = "start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url,result\n"
    + `${START},ODI9,Series,ODI,male,Alpha,Beta,V,Completed,/match/odi9,\n`
    + `${fcStart},FC9,Tour,FC,male,Gamma,Delta,V,Live,/match/fc9,\n`;
  const fcPage = pageHtml({ [LIVE]: { team1_f_n: "Gamma", team2_f_n: "Delta", status: 1, score1: "318-9", over1: "90.0" } });
  const books = { events: [{ match: "Alpha vs Beta", start_utc: START }, { match: "Gamma vs Delta", start_utc: fcStart }] };
  const make = (odiPage) => createFeed({
    base: () => "https://src.test",
    getJson: async () => books,
    getText: async () => csv,
    loadIdentity: async () => NO_IDENTITY,
    getHtml: async (url) => url.includes("/match/odi9") ? odiPage : url.includes("/match/fc9") ? fcPage : url.includes("/match/") ? livePage : schedule,
    cardBudgetMs: Infinity,
    now: () => Date.parse(START) + 3600e3,
  });
  const blank = (await make("").snapshot()).matches;
  assert.equal(blank.find((m) => m.id === "ODI9"), undefined, "no page read yet: not shown as live with no score");
  assert.notEqual(blank.find((m) => m.id === "FC9")?.status, "live", "five days after its start, our stale Live word does not keep it on");
  const odiPage = pageHtml({ [LIVE]: { team1_f_n: "Alpha", team2_f_n: "Beta", status: 1, score1: "120-3", over1: "25.0" } });
  const read = (await make(odiPage).snapshot()).matches.find((m) => m.id === "ODI9");
  assert.equal(read?.status, "live", "once its page says it is on, it is shown");
});

test("a home page that lists fixtures but no live ones is still a successful read", async () => {
  // the shape the source's home page actually had on 2026-12-16: 20 fixtures, none of them in play, no desktopTopMatchesRaw
  const rows = Array.from({ length: 20 }, (_, i) => ({
    team1: `Team A${i}`, team2: `Team B${i}`, t1SName: `A${i}`, t2SName: `B${i}`,
    s1: "", o1: "", s2: "", o2: "", t: Date.parse(START) + (i + 1) * 86400e3, status: 0, fo: "T20",
    mf: `UP${i}`, link: `/cricket-live-score/up-${i}`,
  }));
  const home = pageHtml({ [FIXTURE]: rows });
  const feed = createFeed({
    base: () => "https://src.test", getJson: async () => ({}), getText: async () => "",
    loadIdentity: async () => NO_IDENTITY, now: () => Date.parse(START) + 3600e3,
    getHtml: async (url) => url === "https://src.test/" ? home : url.endsWith("/schedule") ? schedule : livePage,
  });
  const hit = (await feed.snapshot()).matches.find((m) => m.id === "LIVE1");
  assert.equal(hit.status, "live");
  assert.equal("homeLive" in hit, false, "there is no home-strip flag to go false");
});

test("no listed match is in play past its longest length, a frozen chase included; a Test inside its days and a one-day game in progress are left alone", async () => {
  // the shape of 16 Dec 2026: one-day Plate games the source's list still showed in play hours after their pages froze mid-chase
  const now = Date.parse("2026-12-16T15:00:00Z"), ago = (h) => now - h * 3600e3;
  const item = (mf, fo, t, comment1, team1, team2) => ({ team1, team2, fo, mf, link: `/match/${mf}`, t, s1: "245-8", o1: "50.0", s2: "180-6", o2: "40.0", status: 1, statusText: "Live", comment1 });
  const list = pageHtml({ [FIXTURE]: [
    item("od1", "ODI", ago(11.5), "Mizoram need 66 runs in 60 balls", "Sikkim", "Mizoram"),
    item("od2", "ODI", ago(11.5), "Target revised to 220 (VJD), Nagaland need 40 runs", "Manipur", "Nagaland"),
    item("od3", "ODI", ago(10.5), "Meghalaya reduced to 44 overs a side", "Arunachal", "Meghalaya"),
    item("t1", "T20", ago(7), "Delta need 12 runs in 9 balls", "Gamma", "Delta"),
    item("ts", "Test", ago(3 * 24), "Day 4: Session 2", "Alpha", "Beta"),
    item("od4", "ODI", ago(3), "Bihar need 66 runs in 60 balls", "Goa", "Bihar"),
  ] });
  const frozen = pageHtml({ [LIVE]: { team1_f_n: "Sikkim", team2_f_n: "Mizoram", status: 1, score1: "245-8", over1: "50.0", score2: "180-6", over2: "40.0", comment1: "Mizoram need 66 runs in 60 balls" } });
  const feed = createFeed({
    base: () => "https://src.test", getJson: async () => ({}), getText: async () => "", loadIdentity: async () => NO_IDENTITY, cardBudgetMs: Infinity, now: () => now,
    getHtml: async (url) => (url.endsWith("/match/od1") ? frozen : url.includes("/match/") ? "" : list),
  });
  const by = Object.fromEntries((await feed.snapshot()).matches.map((m) => [m.id, m]));
  for (const id of ["od1", "od2", "od3", "t1"]) {
    assert.equal(by[id]?.status, "final", `${id}: past its longest length, shown as over`);
    assert.equal(by[id].summary, "", `${id}: no mid-match line`);
    assert.ok(by[id].teams.some((t) => t.display), `${id}: its score is kept`);
  }
  assert.equal(by.ts?.status, "live", "a Test on its fourth day is still on");
  assert.equal(by.od4?.status, "live", "a one-day game three hours in is left alone");
});

test("the compact offer summary gives exactly the same live response as the full in-play snapshot", async () => {
  const markets = [{ kind: "ou", market: "West Indies Runs in Over 7", line: 6.5, under: 1.9 }];
  const offer = { home: "West Indies", away: "Bangladesh", kickoff: START, lines: markets };
  const make = (loadInplay) => createFeed({
    base: () => "https://src.test", booksUrl: "books", scheduleUrl: "schedule.csv",
    getJson: async () => ({}), getText: async () => "", loadIdentity: async () => NO_IDENTITY,
    loadInplay, getHtml: async (url) => (url.includes("/match/") ? livePage : schedule),
    cardBudgetMs: Infinity, now: () => Date.parse(START) + 3600e3,
  });
  const full = await make(async () => ({ matches: [offer] })).snapshot();
  const compact = await make(async () => ({ offers: [{ home: offer.home, away: offer.away, kickoff: offer.kickoff }] })).snapshot();
  assert.deepEqual({ ...compact, asOf: null }, { ...full, asOf: null }); // the clock may tick between the two snapshots
  assert.equal(compact.matches[0].inplayPriced, true);
});
