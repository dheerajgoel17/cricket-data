// What a followed match alerts on: the facts read off one feed match, the choice a phone registers, the once-only messages and the quiet start for a late choice.
import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_EVENTS, matchFacts } from "../packages/engine/match-events.js";
import { PUSH_DEFAULTS, alertsFor, cleanRegistration, comingLines, lateMarks, messagesFor } from "../packages/engine/push.js";
import { run } from "../scripts/push-send.mjs";

const NOW = Date.parse("2026-12-25T10:00:00Z"), START = "2026-12-25T09:00:00Z";
const fixture = { id: "f1", a: "Alpha", b: "Beta", start: START, fmt: "T20" };
const match = (over = {}) => ({
  status: "live", fmt: "T20", start: START, summary: "Beta opt to bowl", session: "",
  teams: [{ name: "Alpha", display: "45/2 (6.3 ov)", runs: 45, wkts: 2, overs: 6.3, batting: true }, { name: "Beta", display: "" }],
  card: [{ n: 1, team: "Alpha", batters: [{ name: "A One", runs: 51, balls: 30 }], bowlers: [], fow: [{ name: "A Two" }, { name: "A Three" }] }],
  ...over,
});
const kinds = (m) => matchFacts(m, "x").map((f) => f.kind);
const device = (choice) => ({ watch: { lines: [], players: [], teams: ["Alpha"], fixtures: ["f1"], events: { f1: choice } }, prefs: { ...PUSH_DEFAULTS } });
const ctx = (m) => ({ coming: comingLines({}, NOW), doc: {}, live: [m], fixtures: [fixture], now: NOW });

test("facts of a live match: toss, first ball, the latest wicket by name, a fifty, the score mark", () => {
  const facts = matchFacts(match(), "x");
  assert.deepEqual(facts.map((f) => f.kind), ["toss", "start", "wickets", "score", "milestones"]);
  assert.deepEqual(facts.filter((f) => f.kind !== "start").map((f) => f.key), ["toss|x", "wkt|x|alpha|1|2", "score|x|alpha|1|5", "bat|x|1|A One|50"]);
  assert.equal(facts[2].title, "Wicket · Alpha 45/2 (6.3 ov)");
  assert.equal(facts[2].line, "A Three out · Alpha v Beta");
  // a card a poll behind the score names nobody rather than the wicket before
  assert.equal(matchFacts(match({ card: [{ n: 1, team: "Alpha", fow: [{ name: "A Two" }] }] }), "x")[2].line, "Alpha v Beta");
});

test("innings break, a rain delay and the winner", () => {
  const over = match({ teams: [{ name: "Alpha", display: "150/6 (20.0 ov)", runs: 150, wkts: 6, overs: 20 }, { name: "Beta", display: "" }] });
  assert.ok(kinds(over).includes("innings_break"));
  assert.ok(kinds(match({ session: "Rain delay" })).includes("breaks"));
  const done = matchFacts(match({ status: "final", summary: "Alpha won by 5 runs" }), "x");
  assert.deepEqual(done.filter((f) => f.kind === "result").map((f) => f.line), ["Alpha v Beta · Alpha won by 5 runs"]);
  assert.ok(!done.some((f) => f.kind === "wickets" || f.kind === "toss"));
});

test("registration keeps a followed match's choice, and only known events", () => {
  const body = { token: "d".repeat(40), secret: "ab".repeat(32), platform: "android", prefs: { ...PUSH_DEFAULTS }, watch: { fixtures: ["f1"], events: { f1: { at: 5, kinds: ["result", "wickets", "nope"] } } } };
  assert.deepEqual(cleanRegistration(body).watch.events, { f1: { at: 5, kinds: ["wickets", "result"] } });
  assert.equal(cleanRegistration({ ...body, watch: { events: { f1: { at: 5, kinds: [] } } } }), null);
});

test("only what was picked is told, once each, and not again as a saved team's start", () => {
  const items = alertsFor(device({ at: 0, kinds: ["wickets"] }), ctx(match()));
  assert.deepEqual(items.map((i) => i.kind), ["wickets"]);
  assert.equal(messagesFor(items)[0].category, "match_events");
  const two = messagesFor(alertsFor(device({ at: 0, kinds: DEFAULT_EVENTS }), ctx(match())));
  assert.equal(two.length, 1);
  assert.equal(two[0].title, "Alpha v Beta");
  assert.match(two[0].body, /Toss\nMatch under way\nWicket · Alpha 45\/2/);
});

test("a choice made mid-match keeps quiet about what already happened, then tells what follows", async () => {
  const d = { id: "d1", token: "t", ...device({ at: NOW, kinds: ["wickets"] }) };
  assert.equal(lateMarks(d, ctx(match())).length, 1);
  assert.equal(lateMarks({ ...d, ...device({ at: 0, kinds: ["wickets"] }) }, ctx(match())).length, 0);
  const told = new Set(), sent = [];
  const db = {
    prune: async () => {}, devices: async () => [d], told: async () => 0, release: async () => {}, forget: async () => {},
    claim: async (_, keys) => new Set(keys.filter((k) => !told.has(k) && told.add(k))),
  };
  const go = (m) => run({ db, send: async (_, msg) => { sent.push(msg.title); return "ok"; }, doc: {}, live: [m], fixtures: [fixture], now: NOW });
  await go(match());
  assert.deepEqual(sent, []);
  await go(match({ teams: [{ name: "Alpha", display: "50/3 (7.0 ov)", runs: 50, wkts: 3, overs: 7, batting: true }, { name: "Beta", display: "" }] }));
  assert.deepEqual(sent, ["Wicket · Alpha 50/3 (7.0 ov)"]);
});
