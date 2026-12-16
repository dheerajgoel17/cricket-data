import test from "node:test";
import assert from "node:assert/strict";
import { readFeed, syncState } from "../scripts/state-sync.mjs";

const feed = (o = {}) => ({ teams: [{ name: "India" }, { name: "Australia" }], start: "2026-10-31T09:00:00Z", fmt: "T20", status: "live", ...o });

function fakeDb(open = [], { rpcStatus = 200 } = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: url.replace(/^https?:\/\/[^/]+/, ""), method: init.method, body: init.body ? JSON.parse(init.body) : null, headers: init.headers });
    if (init.method === "GET") return { ok: true, status: 200, json: async () => open };
    return { ok: rpcStatus === 200, status: rpcStatus, json: async () => ({ upserted: 1, phased: 0 }) };
  };
  return { fetchImpl, calls };
}

test("writes the feed's rows in one database call with the public key and the write token", async () => {
  const db = fakeDb();
  const out = await syncState({ matches: [feed(), feed({ teams: [{ name: "England" }] })], base: "https://x.test", key: "public-key", token: "tok", now: Date.parse("2026-10-31T10:00:00Z"), fetchImpl: db.fetchImpl });
  assert.deepEqual(out, { listed: 1, settled: 0, mirrored: 0, written: 1 }); // the second has no two sides
  const rpc = db.calls.find((c) => c.method === "POST");
  assert.equal(rpc.url, "/rest/v1/rpc/apply_match_state");
  assert.equal(rpc.body.token, "tok");
  assert.equal(rpc.body.upserts[0].phase, "live");
  assert.equal(rpc.headers.apikey, "public-key");
  assert.equal(db.calls.filter((c) => c.method !== "GET").length, 1);
});

test("a row the feed no longer lists is settled by the clock in the same call, and a listed one is left to the feed", async () => {
  const now = Date.parse("2026-11-02T10:00:00Z");
  const open = [
    { match_key: "old", phase: "live", start_utc: "2026-10-31T09:00:00Z", fmt: "T20" }, // 49 h ago: over
    { match_key: "recent", phase: "live", start_utc: "2026-11-02T06:00:00Z", fmt: "T20" }, // 4 h ago: still in play
  ];
  const db = fakeDb(open);
  const out = await syncState({ matches: [], base: "https://x.test", key: "k", token: "t", now, fetchImpl: db.fetchImpl });
  assert.equal(out.settled, 1);
  assert.deepEqual(db.calls.find((c) => c.method === "POST").body.phases, [{ match_key: "old", phase: "final" }]);
});

test("a refused write (wrong token, database down) is an error, not a silent skip", async () => {
  await assert.rejects(syncState({ matches: [feed()], base: "https://x.test", key: "k", token: "bad", fetchImpl: fakeDb([], { rpcStatus: 401 }).fetchImpl }), /HTTP 401/);
});

test("readFeed returns the matches of a 200 response and refuses anything else", async () => {
  assert.equal((await readFeed(async (_q, res) => res.status(200).json({ matches: [feed()] }))).length, 1);
  await assert.rejects(readFeed(async (_q, res) => res.status(502).json({ matches: [] })), /unavailable/);
});

test("an open row that is a listed match under another format label is written with that match's score and phase, not left with an old score", async () => {
  const now = Date.parse("2026-12-15T13:00:00Z");
  const open = [{ match_key: "northside|southside|Test|2026-12-14", phase: "live", start_utc: "2026-12-14T21:30:00Z", fmt: "Test" }];
  const listed = feed({ teams: [{ name: "Southside", display: "31/2 (20.0 ov)" }, { name: "Northside", display: "235/10" }], start: "2026-12-14T21:30:00Z", fmt: "FC", session: "Stumps" });
  const db = fakeDb(open);
  const out = await syncState({ matches: [listed], base: "https://x.test", key: "k", token: "t", now, fetchImpl: db.fetchImpl });
  assert.equal(out.mirrored, 1);
  const { upserts, phases } = db.calls.find((c) => c.method === "POST").body;
  assert.deepEqual(phases, []);
  const copy = upserts.find((u) => u.match_key === "northside|southside|Test|2026-12-14");
  assert.equal(copy.fmt, "Test");
  assert.equal(copy.phase, "live");
  assert.equal(copy.session, "Stumps");
  assert.deepEqual(copy.scores.map((s) => s.display), ["31/2 (20.0 ov)", "235/10"]);
});

test("a match the feed still lists in play past its longest length is written final (a stuck one-day game), a Test inside its days stays live", async () => {
  const now = Date.parse("2026-12-16T15:00:00Z");
  const db = fakeDb();
  await syncState({ matches: [feed({ fmt: "ODI", start: "2026-12-16T03:30:00Z", summary: "Mizoram need 66 runs" }), feed({ teams: [{ name: "Alpha" }, { name: "Beta" }], fmt: "Test", start: "2026-12-13T04:00:00Z" })],
    base: "https://x.test", key: "k", token: "t", now, fetchImpl: db.fetchImpl });
  assert.deepEqual(db.calls.find((c) => c.method === "POST").body.upserts.map((r) => [r.fmt, r.phase, r.summary]), [["ODI", "final", ""], ["Test", "live", ""]]);
});
