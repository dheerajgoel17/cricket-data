import assert from "node:assert/strict";
import test from "node:test";
import { loadTips } from "../api/tips.js";

test("feed and W–L exclude legacy recap and text-only rows", async () => {
  const tip = { id: "tip", kind: "fancy", side: "over", line: 175.5, status: "won", pnl_u: 0.4975,
    tipster_key: "a", text: "Team A over 175.5" };
  const items = [{ ...tip, id: "recap", text: "Another win: Team A over 175.5" },
    { ...tip, id: "text", kind: "", status: "unparseable", text: "Good morning" }, tip];
  const original = global.fetch;
  global.fetch = async (url) => ({ ok: true, json: async () => url.includes("/tipsters?") ? [] : items });
  try {
    const feed = await loadTips({ limit: 1 }, { base: "https://example.invalid", key: "k" });
    assert.deepEqual(feed.tips.map((row) => row.id), ["tip"]);
    assert.equal(feed.tipsters[0].won, 1);
    assert.equal(feed.tipsters[0].pnl_u, 0.4975);
  } finally {
    global.fetch = original;
  }
});

test("a graded structured tip stays visible even when its words now read as a recap", async () => {
  const tip = { id: "graded", kind: "fancy", side: "over", line: 175.5, status: "won", pnl_u: 0.5,
    tipster_key: "a", posted_at: "2026-12-01T10:00:00Z", text: "✅\nTeam A over 175.5" };
  const open = { ...tip, id: "open", status: "open", pnl_u: null, settled_at: null };
  const original = global.fetch;
  global.fetch = async (url) => ({ ok: true, json: async () => url.includes("/tipsters?") ? [] : [open, tip] });
  try {
    const feed = await loadTips({ limit: 10 }, { base: "https://example.invalid", key: "k" });
    assert.deepEqual(feed.tips.map((row) => row.id), ["graded"]);
  } finally {
    global.fetch = original;
  }
});

test("the Text filter returns unparseable rows with no kind, while the normal feed still leaves them out", async () => {
  const text = { id: "text", kind: "", status: "unparseable", text: "Good morning", posted_at: "2026-12-01T10:00:00Z" };
  const malformed = { id: "malformed", kind: "fancy", status: "unparseable", text: "bad line", posted_at: "2026-12-01T09:00:00Z" };
  const tip = { id: "tip", kind: "fancy", side: "over", line: 175.5, status: "won", pnl_u: 0.5,
    tipster_key: "a", text: "Team A over 175.5", posted_at: "2026-12-01T08:00:00Z" };
  const items = [text, malformed, tip];
  const original = global.fetch, urls = [];
  global.fetch = async (url) => {
    urls.push(String(url));
    return { ok: true, json: async () => String(url).includes("/tipsters?") ? [] : items };
  };
  try {
    const client = { base: "https://example.invalid", key: "k" };
    const queue = await loadTips({ status: "unparseable" }, client);
    assert.deepEqual(queue.tips.map((row) => row.id), ["text", "malformed"]);
    assert.ok(urls.some((u) => u.includes("status=eq.unparseable") && !u.includes("kind=in.")));
    const feed = await loadTips({ limit: 10 }, client);
    assert.deepEqual(feed.tips.map((row) => row.id), ["tip"]);
  } finally {
    global.fetch = original;
  }
});

test("the live feed returns one cash-out outcome and preserves the add-on entry", async () => {
  const primary = { id: "first", tipster_key: "edge", kind: "fancy", market: "match_draw", team: "",
    match_key: "Afghanistan vs Zimbabwe", side: "over", line: 0.5, settled_at: "2026-11-30T10:00:00Z",
    result_value: null, status: "lost", pnl_u: -0.3425, odds: 2.4, text: "Draw backed @ 2.4" };
  const addOn = { ...primary, id: "added", parent_id: "first", status: "won", pnl_u: 1.3562,
    odds: 8.6, text: "Draw backed again @ 8.6" };
  const distinct = { ...primary, id: "distinct", parent_id: "first", settled_at: "2026-11-29T10:00:00Z",
    status: "lost", pnl_u: -0.5 };
  const items = [addOn, primary, distinct];
  const original = global.fetch;
  global.fetch = async (url) => ({ ok: true, json: async () => url.includes("/tipsters?") ? [] : items });
  const client = { base: "https://example.invalid", key: "k" };
  try {
    const feed = await loadTips({}, client);
    assert.deepEqual(feed.tips.map(({ id, status, odds, pnl_u }) => [id, status, odds, pnl_u]), [
      ["added", "position_entry", 8.6, null], ["first", "won", 2.4, 1.0137], ["distinct", "lost", 2.4, -0.5],
    ]);
    const [record] = feed.tipsters;
    assert.deepEqual([record.won, record.lost, record.settled, record.pnl_u], [1, 1, 2, 0.5137]);
    const showsWins = await loadTips({ status: "won" }, client);
    assert.deepEqual(showsWins.tips.map(({ id }) => id), ["first"]);
    const showsLosses = await loadTips({ status: "lost" }, client);
    assert.deepEqual(showsLosses.tips.map(({ id }) => id), ["distinct"]);
  } finally {
    global.fetch = original;
  }
});

test("a reviewed trade adds settled linked legs to the parent net and hides leg cards", async () => {
  const parent = { id: "tg:match_adda_plays:11", tipster_key: "match_adda_plays", tipster_name: "Match Adda | Plays",
    kind: "fancy", market: "match_winner", team: "Example A", side: "over", line: 0.5, match_key: "Example A vs Example B",
    status: "won", result_value: 1, pnl_u: 1.2, settled_at: "2026-12-01T06:00:00Z", posted_at: "2026-12-01T05:00:00Z", text: "", odds: 2.2 };
  const leg = { id: "tg:match_adda_plays:11:leg-1", parent_id: parent.id, tipster_key: parent.tipster_key,
    kind: "fancy", market: "match_winner", team: "Example B", side: "over", line: 0.5, match_key: parent.match_key,
    status: "lost", result_value: 0, pnl_u: -0.5, settled_at: parent.settled_at, posted_at: "2026-12-01T05:20:00Z",
    text: "", trade_leg: { type: "loss_cut", evidence: ["screenshot"] }, odds: 1.85 };
  const original = global.fetch;
  global.fetch = async (url) => ({ ok: true, json: async () => url.includes("limit=2000") ? [parent, leg] : url.includes("parent_id=not.is.null") ? [leg] : [parent] });
  try {
    const feed = await loadTips({}, { base: "https://example.invalid", key: "k" });
    assert.deepEqual(feed.tips.map((t) => [t.id, t.status, t.pnl_u]), [[parent.id, "won", 0.7]]);
    assert.equal(feed.tipsters[0].pnl_u, 0.7);
  } finally {
    global.fetch = original;
  }
});

test("a void position counts once even when its linked trade legs also void", async () => {
  const parent = { id: "tg:match_adda_plays:202", tipster_key: "match_adda_plays", kind: "fancy",
    market: "match_winner", team: "Bangladesh", side: "over", line: 0.5,
    match_key: "South Africa vs Bangladesh", status: "void", pnl_u: 0,
    posted_at: "2026-12-12T16:12:32Z", text: "" };
  const legs = [1, 2].map((n) => ({ ...parent, id: `${parent.id}:leg-${n}`, parent_id: parent.id,
    posted_at: `2026-12-12T16:2${n}:00Z`, trade_leg: { type: n === 1 ? "loss_cut" : "bookset" } }));
  const original = global.fetch;
  global.fetch = async (url) => ({ ok: true, json: async () => url.includes("/tipsters?") ? [] :
    url.includes("parent_id=not.is.null") ? legs : url.includes("limit=2000") ? [parent, ...legs] : [parent] });
  try {
    const feed = await loadTips({}, { base: "https://example.invalid", key: "k" });
    assert.deepEqual(feed.tips.map((tip) => tip.id), [parent.id]);
    assert.deepEqual([feed.tipsters[0].settled, feed.tipsters[0].void, feed.tipsters[0].pnl_u], [1, 1, 0]);
  } finally {
    global.fetch = original;
  }
});

test("from / to keep the feed and the records to one window and `first` is the earliest post", async () => {
  const tip = { kind: "fancy", side: "over", line: 175.5, tipster_key: "a", text: "Team A over 175.5" };
  const items = [
    { ...tip, id: "dec", status: "lost", pnl_u: -1, posted_at: "2026-12-01T10:00:00Z" },
    { ...tip, id: "nov", status: "won", pnl_u: 0.9, posted_at: "2026-11-20T10:00:00Z" },
  ];
  const original = global.fetch;
  global.fetch = async (url) => ({ ok: true, json: async () => url.includes("/tipsters?") ? [] : items });
  try {
    const feed = await loadTips({ from: "2026-11-01T00:00:00Z", to: "2026-12-01T00:00:00Z" }, { base: "https://example.invalid", key: "k" });
    assert.deepEqual(feed.tips.map((t) => t.id), ["nov"]);
    assert.deepEqual([feed.tipsters[0].won, feed.tipsters[0].lost], [1, 0]);
    assert.equal(feed.first, "2026-11-20T10:00:00Z");
    const all = await loadTips({ from: "garbage" }, { base: "https://example.invalid", key: "k" });
    assert.equal(all.tips.length, 2);
  } finally {
    global.fetch = original;
  }
});

test("the units curve follows the tipster and window, not the status shown", async () => {
  const tip = { kind: "fancy", side: "over", line: 175.5, text: "Team A over 175.5" };
  const items = [
    { ...tip, id: "3", tipster_key: "a", status: "lost", pnl_u: -1, posted_at: "2026-11-23T10:00:00Z" },
    { ...tip, id: "2", tipster_key: "b", status: "won", pnl_u: 5, posted_at: "2026-11-22T10:00:00Z" },
    { ...tip, id: "1", tipster_key: "a", status: "won", pnl_u: 0.9, posted_at: "2026-11-21T10:00:00Z" },
  ];
  const original = global.fetch;
  global.fetch = async (url) => ({ ok: true, json: async () => url.includes("/tipsters?") ? [] : items });
  const client = { base: "https://example.invalid", key: "k" };
  try {
    assert.deepEqual((await loadTips({ status: "won" }, client)).curve, [0.9, 5, -1]);
    assert.deepEqual((await loadTips({ status: "won", tipster: "a" }, client)).curve, [0.9, -1]);
  } finally {
    global.fetch = original;
  }
});

test("an exit updates the closed pick without creating a second tip card", async () => {
  const lay = { id: "x:1", tipster_key: "e", kind: "fancy", market: "match_winner", team: "AFRICA A", side: "under", line: 0.5, action: "lay", odds: 1.43, units: 0.86,
    match_key: "South Africa A vs England A", status: "lost", pnl_u: -0.0876, result_value: null, settled_at: "2026-12-01T11:51:36Z",
    posted_at: "2026-12-01T11:44:20Z", text: "AFRICA A LAID AT 1.43\n2 STAKES" };
  const exit = { id: "tg:c:10285", tipster_key: "e", kind: "", parent_id: "x:1", odds: 1.37, status: "unsettled", source: "telegram",
    posted_at: "2026-12-01T11:51:36Z", text: "EXITED AT 1.37 SA A" };
  const original = global.fetch;
  global.fetch = async (url) => ({ ok: true, json: async () => url.includes("/tipsters?") ? [] : url.includes("parent_id=not.is.null") ? [exit] : [lay] });
  try {
    const feed = await loadTips({}, { base: "https://example.invalid", key: "k" });
    assert.deepEqual(feed.tips.map((t) => t.id), ["x:1"]);
    const [closed] = feed.tips;
    assert.deepEqual([closed.pnl_u, closed.odds, closed.action, closed.team], [-0.0876, 1.43, "lay", "AFRICA A"]);
    assert.deepEqual([closed.exit_odds, closed.exit_how, closed.status], [1.37, "exit", "lost"]);
    assert.equal((await loadTips({ status: "lost" }, { base: "https://example.invalid", key: "k" })).tips.some((t) => t.status === "exit"), false);
    assert.equal(feed.tipsters[0].settled, 1);
  } finally {
    global.fetch = original;
  }
});

test("a bet posted on two channels shows once and counts once in the record; an exit card carries the tipster's name", async () => {
  const tip = { kind: "fancy", market: "match_total_sixes", side: "under", line: 17.5, tipster_key: "r", tipster_name: "Rocking Bets", text: "Total sixes under 17.5", status: "won", pnl_u: 0.75, odds: 1.75 };
  const items = [{ ...tip, id: "x:1", source: "twitter", posted_at: "2026-12-01T18:19:12Z" }, { ...tip, id: "tg:1", source: "telegram", posted_at: "2026-12-01T18:11:28Z" }];
  const original = global.fetch;
  global.fetch = async (url) => ({ ok: true, json: async () => url.includes("/tipsters?") ? [] : url.includes("parent_id=not.is.null") ? [] : items });
  try {
    const feed = await loadTips({}, { base: "https://example.invalid", key: "k" });
    assert.deepEqual(feed.tips.map((t) => t.id), ["tg:1"]);
    assert.deepEqual([feed.tipsters[0].won, feed.tipsters[0].settled, feed.tipsters[0].pnl_u], [1, 1, 0.75]);
  } finally {
    global.fetch = original;
  }
});


test("an explicitly linked unpriced exit remains one card and outside the graded record", async () => {
  const original = global.fetch;
  const pick = { id: "tg:c:1", tipster_key: "t", kind: "fancy", market: "match_draw", side: "under",
    line: 0.5, status: "unsettled", pnl_u: null, result_value: null, settled_at: "2026-12-09T09:58:42Z",
    posted_at: "2026-12-09T08:47:39Z", text: "Draw Laid @ 2.32" };
  const linked = { id: "tg:c:2", parent_id: "tg:c:1", tipster_key: "t", text: "Exited this position", odds: null,
    posted_at: pick.settled_at };
  global.fetch = async (url) => ({ ok: true, json: async () =>
    url.includes("/tipsters?") || url.includes("limit=2000") ? [] : url.includes("parent_id=not.is.null") ? [linked] : [pick] });
  try {
    const out = await loadTips({}, { base: "https://example.invalid", key: "k" });
    assert.deepEqual(out.tips.map((t) => [t.id, t.status, t.exit_odds, t.pnl_u]), [["tg:c:1", "exit", null, null]]);
    assert.equal(out.tipsters.length, 0);
  } finally {
    global.fetch = original;
  }
});

test("Match Adda cards expose attribution and structured legs without original posts", async () => {
  const original = global.fetch;
  const row = { id: "test", tipster_key: "match_adda_plays", tipster_name: "Match Adda | Plays",
    kind: "parlay", status: "open", text: "private example", url: "https://example.invalid/private",
    legs: [{ text: "private leg example", side: "over", line: 10.5 }] };
  global.fetch = async (url) => ({ ok: true, json: async () => url.includes("/tipsters?") ? [] : [row] });
  try {
    const feed = await loadTips({ limit: 1 }, { base: "https://example.invalid", key: "k" });
    assert.equal(feed.tips[0].tipster_name, row.tipster_name);
    assert.deepEqual(feed.tips[0].legs, [{ side: "over", line: 10.5 }]);
    assert.doesNotMatch(JSON.stringify(feed), /private example|private leg example|example\.invalid/);
  } finally {
    global.fetch = original;
  }
});

test("record mode returns the window's settled and open tips without the posts' words", async () => {
  const tip = { id: "r1", kind: "prop", side: "over", line: 24.5, status: "won", pnl_u: 1, odds: 2, tipster_key: "a", posted_at: "2026-12-15T10:00:00Z", text: "Kohli over 24.5 runs @ 2.00" };
  const open = { ...tip, id: "r2", status: "open", pnl_u: null };
  const original = global.fetch, urls = [];
  global.fetch = async (url) => {
    urls.push(String(url));
    const u = String(url);
    return { ok: true, json: async () => (u.includes("status=in.(won,lost,push,void)") && u.includes("&limit=1000") ? [tip] : u.includes("status=eq.open") ? [open] : u.includes("order=posted_at.asc&limit=1") ? [{ posted_at: "2026-11-01T00:00:00Z" }] : []) };
  };
  try {
    const feed = await loadTips({ record: "1", from: "2026-12-14T00:00:00Z", to: "2026-12-21T00:00:00Z" }, { base: "https://example.invalid", key: "k" });
    assert.deepEqual(feed.record.map((t) => t.id), ["r1"]);
    assert.deepEqual(feed.open.map((t) => t.id), ["r2"]);
    assert.equal(feed.first, "2026-11-01T00:00:00Z");
    assert.equal("text" in feed.record[0], false);
    assert.match(feed.record[0].note, /Kohli over 24\.5 runs/);
    assert.ok(urls.every((u) => !u.includes("record=")));
    assert.equal((await loadTips({ record: "1" }, { base: "https://example.invalid", key: "k" })).error, "record needs from and to");
  } finally {
    global.fetch = original;
  }
});

test("record mode never exposes a private tipster's post as a note", async () => {
  const tip = { id: "private", kind: "prop", side: "over", line: 24.5, player_name: "Batter", stat: "runs",
    status: "won", pnl_u: 1, odds: 2, tipster_key: "match_adda_plays", posted_at: "2026-12-15T10:00:00Z", text: "Batter over 24.5 runs. Private reasoning behind this pick" };
  const original = global.fetch;
  global.fetch = async (url) => ({ ok: true, json: async () => String(url).includes("status=in.(won,lost,push,void)") ? [tip] : [] });
  try {
    const feed = await loadTips({ record: "1", from: "2026-12-14T00:00:00Z", to: "2026-12-21T00:00:00Z" }, { base: "https://example.invalid", key: "k" });
    assert.equal(feed.record.length, 1);
    assert.equal("note" in feed.record[0], false);
    assert.doesNotMatch(JSON.stringify(feed), /Private reasoning/);
  } finally {
    global.fetch = original;
  }
});

test("the report feed asks for created_at and keeps the corrected sheet row over its stale copy", async () => {
  const base = { tipster_key: "edgegod", kind: "prop", market: "", team: "", player_name: "Mark Chapman", stat: "points",
    match_key: "Sydney Thunder vs Adelaide Strikers", side: "over", line: 25.5, inn: 0, action: "back", status: "won", result_value: 59,
    posted_at: "2026-12-16T12:00:00Z", settled_at: "2026-12-16T14:00:00Z" };
  const stale = { ...base, id: "old", source: "sheet", odds: 2, units: 1, pnl_u: 1, text: "SYT vs ADS\nMark Chapman 26 yes @ 2 · 1u",
    created_at: "2026-12-16T05:00:20.444081+00:00" };
  const corrected = { ...stale, id: "new", odds: 1.83, pnl_u: 0.83, text: "SYT vs ADS\nMark Chapman 26 yes @ 1.83 · 1u",
    created_at: "2026-12-16T09:57:21.413025+00:00" };
  const original = global.fetch, urls = [];
  global.fetch = async (url) => {
    const u = String(url); urls.push(u);
    if (u.includes("/tipsters?")) return { ok: true, json: async () => [] };
    if (u.includes("select=posted_at")) return { ok: true, json: async () => [{ posted_at: stale.posted_at }] };
    if (u.includes("status=eq.open")) return { ok: true, json: async () => [] };
    // emulate Supabase returning only the selected columns
    const select = new URL(u).searchParams.get("select") || "*";
    const keys = select === "*" ? null : select.split(",");
    const rows = [stale, corrected].map((row) => keys ? Object.fromEntries(keys.filter((k) => k in row).map((k) => [k, row[k]])) : row);
    return { ok: true, json: async () => rows };
  };
  try {
    const feed = await loadTips({ record: "1", from: "2026-12-16T00:00:00Z", to: "2026-12-17T00:00:00Z" },
      { base: "https://example.invalid", key: "k" });
    assert.deepEqual(feed.record.map((row) => [row.id, row.odds, row.pnl_u]), [["new", 1.83, 0.83]]);
    assert.ok(urls.some((u) => u.includes("created_at") && u.includes("status=in.(won,lost,push,void)")));
  } finally {
    global.fetch = original;
  }
});

test("the tipster totals and curve count a corrected sheet row, not its stale copy", async () => {
  const base = { tipster_key: "edgegod", source: "sheet", kind: "prop", market: "", team: "", player_name: "Mark Chapman", stat: "points",
    match_key: "Sydney Thunder vs Adelaide Strikers", side: "over", line: 25.5, inn: 0, action: "back", units: 1, status: "won",
    posted_at: "2026-12-16T12:00:00Z", text: "SYT vs ADS\nMark Chapman 26 yes @ 2 · 1u" };
  const stale = { ...base, id: "a-stale", odds: 2, pnl_u: 1, created_at: "2026-12-16T05:00:20.444081+00:00" };
  const corrected = { ...base, id: "b-new", odds: 1.83, pnl_u: 0.83, text: "SYT vs ADS\nMark Chapman 26 yes @ 1.83 · 1u",
    created_at: "2026-12-16T09:57:21.413025+00:00" };
  const lost = { ...base, id: "c-lost", match_key: "Perth Scorchers vs Hobart Hurricanes", status: "lost", odds: 1.9, pnl_u: -1,
    text: "PRS vs HBH\nMark Chapman 26 yes @ 1.9 · 1u", posted_at: "2026-12-17T12:00:00Z", created_at: "2026-12-17T05:00:00+00:00" };
  const original = global.fetch;
  global.fetch = async (url) => {
    const u = String(url);
    if (!u.includes("limit=2000")) return { ok: true, json: async () => [] };
    const keys = new URL(u).searchParams.get("select").split(",");  // only the selected columns come back, newest post first
    return { ok: true, json: async () => [lost, stale, corrected].map((row) => Object.fromEntries(keys.filter((k) => k in row).map((k) => [k, row[k]]))) };
  };
  try {
    const feed = await loadTips({}, { base: "https://example.invalid", key: "k" });
    assert.deepEqual(feed.tipsters.map((t) => [t.tipster_key, t.won, t.lost, t.pnl_u]), [["edgegod", 1, 1, -0.17]]);  // 0.83 - 1
    assert.deepEqual(feed.curve, [0.83, -1]);
  } finally {
    global.fetch = original;
  }
});

test("a verified loss removal is carried on its open entry; an unreviewed one is not", async () => {
  const original = global.fetch;
  const pick = { id: "tg:c:1", tipster_key: "t", kind: "fancy", market: "match_winner", team: "Otago", action: "lay", side: "under",
    line: 0.5, odds: 1.9, status: "open", posted_at: "2026-12-09T08:00:00Z", text: "Laying Otago 1.9" };
  const removal = { id: "tg:c:2", parent_id: "tg:c:1", tipster_key: "t", market: "loss_removal_evidence", team: "Wellington",
    odds: 1.34, status: "unsettled", posted_at: "2026-12-09T09:00:00Z", text: "Loss removed Wellington 1.34" };
  try {
    for (const [market, want] of [["loss_removal_evidence", ["Wellington", 1.34]], ["loss_removal_review", [undefined, undefined]]]) {
      global.fetch = async (url) => ({ ok: true, json: async () =>
        url.includes("/tipsters?") || url.includes("limit=2000") ? [] : url.includes("parent_id=not.is.null") ? [{ ...removal, market }] : [pick] });
      const out = await loadTips({}, { base: "https://example.invalid", key: "k" });
      assert.deepEqual(out.tips.map((t) => t.id), ["tg:c:1"]);
      assert.deepEqual([out.tips[0].loss_removed_team, out.tips[0].loss_removed_odds], want);
    }
  } finally {
    global.fetch = original;
  }
});

test("a sheet row and its post count once when the month or report window falls between them", async () => {
  const pick = { tipster_key: "a", kind: "fancy", market: "match_total_runs", match_key: "A vs B", start_utc: "2027-01-01T05:00:00Z",
    side: "over", line: 300.5, action: "back", status: "won", odds: 1.9, units: 1, pnl_u: 0.9, team: "", player_name: "" };
  const post = { ...pick, id: "post", source: "telegram", posted_at: "2026-12-31T12:00:00Z", text: "Total runs over 300.5" };
  const row = { ...pick, id: "row", source: "sheet", posted_at: "2027-01-01T04:30:00Z", text: "A vs B\nTotal runs over 300.5" };
  const original = global.fetch;
  // Answers the posted_at filters the way the database would, so a window too narrow to see the other copy shows up.
  global.fetch = async (url) => ({ ok: true, json: async () => {
    const at = String(url);
    if (at.includes("/tipsters?") || at.includes("parent_id=not.is.null") || at.includes("status=eq.open")) return [];
    const q = new URL(at).searchParams.getAll("posted_at");
    return [row, post].filter((t) => q.every((f) => {
      const [op, iso] = [f.slice(0, f.indexOf(".")), f.slice(f.indexOf(".") + 1)];
      return op === "gte" ? Date.parse(t.posted_at) >= Date.parse(iso) : Date.parse(t.posted_at) < Date.parse(iso);
    }));
  } });
  const client = { base: "https://example.invalid", key: "k" };
  const december = { from: "2026-12-01T00:00:00Z", to: "2027-01-01T00:00:00Z" }, january = { from: "2027-01-01T00:00:00Z", to: "2027-02-01T00:00:00Z" };
  try {
    assert.deepEqual((await loadTips({ record: "1", ...december }, client)).record.map((t) => t.id), ["post"]);
    assert.deepEqual((await loadTips({ record: "1", ...january }, client)).record, []);
    const month = await loadTips(january, client);
    assert.deepEqual([month.tips, month.tipsters], [[], []]);
    assert.deepEqual((await loadTips({}, client)).tips.map((t) => t.id), ["post"]);
  } finally {
    global.fetch = original;
  }
});
