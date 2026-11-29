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
