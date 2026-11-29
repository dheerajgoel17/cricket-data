import assert from "node:assert/strict";
import test from "node:test";
import { keyOk, ingestTips } from "../api/tips-ingest.js";

test("keyOk is length-safe", () => {
  assert.equal(keyOk("abc", "abc"), true);
  assert.equal(keyOk("ab", "abc"), false);
  assert.equal(keyOk("", "x"), false);
});

test("ingestTips refuses without supabase", async () => {
  const out = await ingestTips([{ id: "1" }], null);
  assert.equal(out.status, 503);
});

test("ingestTips rejects bad rows", async () => {
  const db = { base: "https://example.invalid", key: "k" };
  const orig = global.fetch;
  global.fetch = async () => ({ ok: true, text: async () => "" });
  try {
    const out = await ingestTips([{ id: "tg:c:1", source: "telegram", tipster_key: "a", posted_at: "2026-11-29T00:00:00Z", text: "Kohli Over 24.5 runs" }], db);
    assert.equal(out.status, 200);
    assert.deepEqual(out.accepted, ["tg:c:1"]);
  } finally {
    global.fetch = orig;
  }
});

test("a priced full cash-out closes only the linked earlier pick", async () => {
  const db = { base: "https://example.invalid", key: "k" };
  const original = global.fetch;
  const calls = [];
  global.fetch = async (url, options = {}) => {
    calls.push({ url, ...options });
    if (options.method === "PATCH") return { ok: true, json: async () => [{ id: "tg:c:1" }] };
    if (options.method === "POST") return { ok: true };
    return { ok: true, json: async () => [{ kind: "fancy", action: "lay", odds: 1.30, units: 5,
      text: "Laid Team A Over 150.5 with 5u at 1.30", posted_at: "2026-11-29T00:00:00Z" }] };
  };
  try {
    const update = { id: "tg:c:2", parent_id: "tg:c:1", source: "telegram", tipster_key: "a",
      posted_at: "2026-11-29T01:00:00Z", text: "Green out at 1.34" };
    const result = await ingestTips([update, { ...update, id: "tg:c:3", parent_id: "tg:other:1" },
      { ...update, id: "tg:c:4", parent_id: "" }], db);
    assert.deepEqual(result.accepted, ["tg:c:2"]);
    assert.equal(result.skipped.length, 2);
    assert.match(calls[1].url, /tipster_key=eq.a.*status=eq.open/);
    assert.equal(JSON.parse(calls[2].body)[0].parent_id, "tg:c:1");
    assert.equal(JSON.parse(calls[2].body)[0].status, "unsettled");
    assert.deepEqual(JSON.parse(calls[3].body), {
      status: "won", pnl_u: 0.4975, result_value: null, settled_at: update.posted_at,
    });
    assert.deepEqual(JSON.parse(calls[4].body).map((row) => row.parent_id), [null, null]);
  } finally {
    global.fetch = original;
  }
});
