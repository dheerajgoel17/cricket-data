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

test("same-stake lays show the outcome-dependent parent net once", async () => {
  const outcomes = [[39, 2.84, 2.20, 1.20, 0.64], [41, 3.10, 1.26, 0.26, 1.84],
    [106, 2.50, 1.13, 0.13, 1.37]];
  const rows = outcomes.flatMap(([post, backOdds, layOdds, liability]) => {
    const parent = { id: `tg:match_adda_plays:${post}`, tipster_key: "match_adda_plays", tipster_name: "Match Adda | Plays",
      kind: "fancy", market: "match_winner", team: "Example A", side: "over", line: 0.5,
      match_key: "Example A vs Example B", status: "won", result_value: 1, pnl_u: backOdds - 1,
      settled_at: "2026-12-15T12:00:00Z", posted_at: post === 106 ? "2026-12-02T05:00:00Z" :
        `2026-11-${post === 39 ? 19 : 20}T05:00:00Z`, text: "", odds: backOdds };
    return [parent, { ...parent, id: `${parent.id}:leg-1`, parent_id: parent.id, side: "under", action: "lay",
      status: "lost", pnl_u: -liability, odds: layOdds,
      trade_leg: { type: "loss_cut", evidence: ["caption", "sheet"], stake_basis: "same_stake" } }];
  });
  const original = global.fetch;
  global.fetch = async (url) => ({ ok: true, json: async () => url.includes("limit=2000") ? rows :
    url.includes("parent_id=not.is.null") ? rows.filter((r) => r.parent_id) :
      rows.filter((r) => !r.parent_id) });
  try {
    const feed = await loadTips({ tipster: "match_adda_plays" }, { base: "https://example.invalid", key: "k" });
    assert.deepEqual(feed.tips.map((t) => [Number(t.id.split(":").at(-1)), t.status, t.pnl_u]).sort((a, b) => a[0] - b[0]),
      outcomes.map(([post, , , , net]) => [post, "won", net]));
    assert.deepEqual([feed.tipsters[0].won, feed.tipsters[0].settled, feed.tipsters[0].pnl_u], [3, 3, 3.85]);
  } finally {
    global.fetch = original;
  }
});

test("a no-result fixture voids a linked position once", async () => {
  const parent = { id: "tg:match_adda_plays:202", tipster_key: "match_adda_plays", tipster_name: "Match Adda | Plays",
    kind: "fancy", market: "match_winner", team: "Example A", side: "over", line: 0.5,
    match_key: "Example A vs Example B", status: "void", result_value: null, pnl_u: 0,
    settled_at: "2026-12-15T12:00:00Z", posted_at: "2026-12-12T05:00:00Z", text: "" };
  const rows = [parent, ...[1, 2].map((n) => ({ ...parent, id: `${parent.id}:leg-${n}`, parent_id: parent.id,
    trade_leg: { type: "bookset", evidence: ["caption", "screenshot"] } }))];
  const original = global.fetch;
  global.fetch = async (url) => ({ ok: true, json: async () => url.includes("limit=2000") ? rows :
    url.includes("parent_id=not.is.null") ? rows.slice(1) : [parent] });
  try {
    const feed = await loadTips({}, { base: "https://example.invalid", key: "k" });
    assert.deepEqual(feed.tips.map((t) => [t.id, t.status, t.pnl_u]), [[parent.id, "void", 0]]);
    assert.deepEqual([feed.tipsters[0].void, feed.tipsters[0].settled, feed.tipsters[0].pnl_u], [1, 1, 0]);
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
