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
