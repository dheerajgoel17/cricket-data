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
