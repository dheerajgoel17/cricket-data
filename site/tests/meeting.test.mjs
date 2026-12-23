// Two meetings of the same sides must never share a chart. The times are those of a real double-header: 01:30 and 06:35 UTC on one day.
import assert from "node:assert/strict";
import { test } from "node:test";
import { liveForFixture } from "@cricket/engine/live.js";
import { marketMeeting, trailMeeting } from "@cricket/engine/meeting.js";
import { createTrailer } from "../scripts/inplay-trail.mjs";
import { marketHandler } from "../api/market.js";
import trail from "../api/trail.js";
import { MarketStore } from "../cloudflare/market-store.js";

let sqlite = null;
try { sqlite = await import("node:sqlite"); } catch { /* node 20 */ }

const FIRST = "2026-12-11T01:30:00.000Z", SECOND = "2026-12-11T06:35:00.000Z";
const SIDES = ["Indonesia", "Cambodia"];
const price = (at, kickoff, back, match_id) => ({ at, kickoff, match_id, home: SIDES[0], away: SIDES[1], fav_name: SIDES[0], back, lay: back + 0.02, runs: 10, wkts: 0, overs: 2, cur_inn: 1 });
const rows = [
  price("2026-12-11T02:00:00Z", FIRST, 1.4, "A"), price("2026-12-11T03:00:00Z", FIRST, 1.5, "A"),
  price("2026-12-11T02:30:00Z", SECOND, 1.9, "B"), price("2026-12-11T07:00:00Z", SECOND, 2.1, "B"), // the second was priced while the first was on
];
const backs = (list) => list.map((r) => r.back);

test("a chart reads one meeting's prices, by the source's id or else by the start", () => {
  assert.deepEqual(backs(marketMeeting(rows, { id: "A", start: FIRST })), [1.4, 1.5]);
  assert.deepEqual(backs(marketMeeting(rows, { id: "B", start: SECOND })), [1.9, 2.1]);
  assert.deepEqual(backs(marketMeeting(rows, { start: FIRST })), [1.4, 1.5], "an app that sends no id");
  assert.deepEqual(backs(marketMeeting(rows, { start: "2026-12-11T06:30:00Z" })), [1.9, 2.1], "a start a few minutes off");
  assert.deepEqual(backs(marketMeeting(rows.map(({ match_id, ...r }) => r), { id: "A", start: FIRST })), [1.4, 1.5], "rows saved before ids were kept");
  assert.deepEqual(backs(marketMeeting(rows, { id: "x-v-y-match-updates-A", start: FIRST })), [1.4, 1.5], "a long link id or a short source key are one match");
  assert.deepEqual(marketMeeting(rows.filter((r) => r.match_id === "A"), { id: "B", start: SECOND }), [], "a meeting with no prices shows none of the other's");
});

test("a match listed again under a later start keeps its earlier prices", () => {
  const moved = [price("2026-12-11T01:00:00Z", FIRST, 1.4, "A"), price("2026-12-11T04:00:00Z", "2026-12-11T03:45:00Z", 1.6, "A")];
  assert.deepEqual(backs(marketMeeting(moved, { id: "A", start: "2026-12-11T03:45:00Z" })), [1.4, 1.6]);
  assert.deepEqual(backs(marketMeeting(moved, { start: "2026-12-11T03:45:00Z" })), [1.4, 1.6]);
});

const unix = (iso) => Date.parse(iso) / 1000;
const history = (kickoff, id, from, to) => ({ kickoff, body: { markets: { [id]: { points: [[unix(from), 40.5], [unix(to), 42.5]] } } } });

test("line history: the other meeting is left out, the same match under an odd second start is kept", () => {
  const first = history(FIRST, "one", "2026-12-11T02:09:00Z", "2026-12-11T05:25:00Z");
  const second = history(SECOND, "two", "2026-12-11T07:53:00Z", "2026-12-11T09:24:00Z");
  const odd = history("2026-12-11T05:00:00Z", "odd", "2026-12-11T03:00:00Z", "2026-12-11T04:00:00Z"); // a book's own start, lines moving while the first match's did
  assert.deepEqual(trailMeeting([first, second, odd], FIRST), [first, odd]);
  assert.deepEqual(trailMeeting([first, second, odd], SECOND), [second]);
  assert.deepEqual(trailMeeting([first], SECOND), []);
});

const res = () => { const r = { setHeader() {}, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; };

test("both chart routes serve the asked meeting only", async () => {
  const saved = { ...process.env }, real = globalThis.fetch;
  try {
    delete process.env.DATA_WRAP_KEY;
    process.env.SUPABASE_URL = "https://db.test"; process.env.SUPABASE_ANON_KEY = "anon";
    const stored = [history(FIRST, "one", "2026-12-11T02:09:00Z", "2026-12-11T05:25:00Z"), history(SECOND, "two", "2026-12-11T07:53:00Z", "2026-12-11T09:24:00Z")];
    globalThis.fetch = async (url) => ({ ok: true, json: async () => (String(url).includes("inplay_trail?select=kickoff,body") ? stored : []) });
    const lines = res();
    await trail({ method: "GET", query: { a: SIDES[0], b: SIDES[1], start: SECOND } }, lines);
    assert.deepEqual(Object.keys(lines.body.markets), ["two"]);
    const prices = res();
    await marketHandler(async () => rows)({ method: "GET", query: { a: SIDES[1], b: SIDES[0], start: FIRST, id: "A" } }, prices);
    assert.deepEqual(prices.body.match.map((p) => p.back), [1.4, 1.5]);
  } finally { globalThis.fetch = real; process.env = saved; }
});

test("the price store keeps two matches listed at the same time apart", { skip: !sqlite }, () => {
  const db = new sqlite.DatabaseSync(":memory:");
  const store = new MarketStore({ storage: { sql: { exec: (q, ...p) => { const out = db.prepare(q).all(...p); return { toArray: () => out }; } } } }, {});
  const row = (match_id, back) => ({ at: "2026-12-11T02:00:00.000Z", kickoff: FIRST, match_id, match_key: `cambodia|indonesia@${FIRST}`, pair: "cambodia|indonesia", home: SIDES[0], away: SIDES[1], back, lay: back + 0.02, ctx: { sig: `${match_id}${back}` } });
  store.save([row("A", 1.4), row("B", 1.9)]);
  const read = store.read(...SIDES, FIRST);
  assert.deepEqual(read.map((r) => [r.match_id, r.back, r.kickoff]).sort(), [["A", 1.4, FIRST], ["B", 1.9, FIRST]]);
  assert.deepEqual(backs(marketMeeting(read, { id: "B", start: FIRST })), [1.9]);
  db.close();
});

test("the writer starts a second history for a second meeting two hours on, and keeps one for books a few minutes apart", async () => {
  const saved = [], write = createTrailer({ load: async () => [], save: async (list) => saved.push(...structuredClone(list)) });
  const match = (kickoff, line) => ({ home: SIDES[0], away: SIDES[1], kickoff, lines: [{ kind: "ou", market: "Indonesia 6 Over Runs", line, over: 1.9, under: 1.9, book: "one" }] });
  await write([match("2026-12-11T01:30:00Z", 40.5)], "2026-12-11T02:00:00Z");
  await write([match("2026-12-11T01:40:00Z", 41.5)], "2026-12-11T02:05:00Z");
  await write([match("2026-12-11T03:30:00Z", 44.5)], "2026-12-11T03:40:00Z");
  assert.deepEqual([...new Set(saved.map((r) => r.match_key))], ["cambodia|indonesia@2026-12-11T01:30:00Z", "cambodia|indonesia@2026-12-11T03:30:00Z"]);
});

const card = (start, status) => ({ id: start, start, status, fmt: "T20", teams: SIDES.map((name) => ({ name })) });
const fixture = (start, fmt = "T20") => ({ a: SIDES[0], b: SIDES[1], start, fmt });

test("a fixture takes its own meeting's card, not the other one because it is live", () => {
  const doc = { matches: [card(FIRST, "final"), card(SECOND, "live")] };
  assert.equal(liveForFixture(doc, fixture(FIRST)).start, FIRST);
  assert.equal(liveForFixture(doc, fixture(SECOND)).start, SECOND);
  assert.equal(liveForFixture({ matches: [card(FIRST, "live"), card(SECOND, "upcoming")] }, fixture(SECOND)).start, SECOND);
});

test("a delayed match listed twice still takes the live card, and a Test is matched as before", () => {
  const delayed = { matches: [card(FIRST, "upcoming"), card("2026-12-11T02:45:00.000Z", "live")] };
  assert.equal(liveForFixture(delayed, fixture(FIRST)).status, "live");
  const testCard = (start, status) => ({ ...card(start, status), fmt: "Test" });
  const restamped = { matches: [testCard(FIRST, "upcoming"), testCard("2026-12-13T01:30:00.000Z", "live")] };
  assert.equal(liveForFixture(restamped, fixture(FIRST, "Test")).status, "live");
});
