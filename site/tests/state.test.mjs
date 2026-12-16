import test from "node:test";
import assert from "node:assert/strict";
import { oneRowPerMatch, settlePhase, stateRow, toLiveShape } from "@cricket/engine/state.js";
import { liveForFixture } from "@cricket/engine/live.js";

const feed = (o = {}) => ({ teams: [{ name: "India" }, { name: "Australia", display: "152/6" }], start: "2026-10-31T09:00:00Z", fmt: "T20", status: "live", session: "", summary: "Australia need 20", series: "Tour", venue: "MCG", ...o });

test("a feed match becomes one row keyed by its sides, format and start day (the order of the sides does not matter)", () => {
  const r = stateRow(feed());
  assert.equal(r.phase, "live");
  assert.equal(r.fmt, "T20");
  assert.equal(r.start_utc, "2026-10-31T09:00:00.000Z");
  assert.deepEqual(r.scores.map((s) => s.display), ["", "152/6"]);
  assert.equal(stateRow(feed({ teams: [{ name: "Australia" }, { name: "India" }] })).match_key, r.match_key);
});

test("a match with no two sides or no usable start has no row, and an unknown status is upcoming", () => {
  assert.equal(stateRow(feed({ teams: [{ name: "India" }] })), null);
  assert.equal(stateRow(feed({ start: "soon" })), null);
  assert.equal(stateRow(feed({ status: "weird" })).phase, "upcoming");
});

test("settlePhase: in play inside the keep window, over after it, to come before the start, final stays final", () => {
  const start = Date.parse("2026-10-31T09:00:00Z");
  const row = (o) => ({ phase: "live", start_utc: "2026-10-31T09:00:00Z", fmt: "T20", ...o });
  assert.equal(settlePhase(row(), start + 3600e3), "live");
  assert.equal(settlePhase(row(), start + 25 * 3600e3), "final");
  assert.equal(settlePhase(row({ phase: "upcoming" }), start - 3600e3), "upcoming");
  assert.equal(settlePhase(row({ phase: "final" }), start + 3600e3), "final");
  assert.equal(settlePhase(row({ fmt: "Test" }), start + 3 * 24 * 3600e3), "live"); // a Test stays on for six days
  assert.equal(settlePhase(row({ fmt: "Test" }), start + 7 * 24 * 3600e3), "final");
});

test("settlePhase: a limited-overs match the feed dropped is over once its longest length has passed, not after a day", () => {
  const start = Date.parse("2026-10-31T09:00:00Z");
  const row = (o) => ({ phase: "live", start_utc: "2026-10-31T09:00:00Z", fmt: "T20", ...o });
  assert.equal(settlePhase(row(), start + 5 * 3600e3), "live");
  assert.equal(settlePhase(row(), start + 6 * 3600e3 + 1), "final"); // was "live" until 24 hours
  assert.equal(settlePhase(row({ fmt: "ODI" }), start + 9 * 3600e3), "live");
  assert.equal(settlePhase(row({ fmt: "ODI" }), start + 11 * 3600e3), "final");
  assert.equal(settlePhase(row({ fmt: "FC" }), start + 2 * 24 * 3600e3), "live");
  assert.equal(settlePhase(row({ fmt: "FC" }), start + 5 * 24 * 3600e3 + 1), "final"); // a first-class game is over after five days
  assert.equal(settlePhase(row({ fmt: "Test" }), start + 5 * 24 * 3600e3 + 1), "live"); // a Test keeps its six
});

test("settlePhase: the same match listed under another format label takes that row's phase, not six more days in play", () => {
  const start = Date.parse("2026-12-14T21:30:00Z");
  const old = { match_key: "northernbrave|otago|Test|2026-12-14", phase: "live", start_utc: "2026-12-14T21:30:00Z", fmt: "Test" };
  const now = stateRow({ teams: [{ name: "Otago" }, { name: "Northern Brave" }], start: "2026-12-14T21:30:00Z", fmt: "FC", status: "final" });
  assert.equal(now.match_key, "northernbrave|otago|FC|2026-12-14");
  assert.equal(settlePhase(old, start + 3 * 24 * 3600e3), "live"); // alone, a Test row stays on
  assert.equal(settlePhase(old, start + 3 * 24 * 3600e3, [now]), "final");
  assert.equal(settlePhase(old, start + 3600e3, [{ ...now, phase: "live" }]), "live");
  const other = stateRow({ teams: [{ name: "Otago" }, { name: "Northern Brave" }], start: "2026-12-20T21:30:00Z", fmt: "FC", status: "final" });
  assert.equal(settlePhase(old, start + 3600e3, [other]), "live"); // another day is another match
});

test("a row read back is found by the same lookup the live feed uses, with the phase as its status", () => {
  const doc = { matches: [toLiveShape({ a: "India", b: "Australia", fmt: "T20", start_utc: "2026-10-31T09:00:00.000Z", phase: "final", scores: [{ name: "Australia", display: "152/6" }], session: "", summary: "India won", series: "", venue: "" })] };
  const hit = liveForFixture(doc, { a: "Australia", b: "India", start: "2026-10-31T09:30:00Z", fmt: "T20" });
  assert.equal(hit.status, "final");
  assert.equal(hit.teams.find((t) => t.name === "Australia").display, "152/6");
});

test("oneRowPerMatch: the same match under two format labels is read back once, the row written last; other matches are untouched", () => {
  const rows = [
    { match_key: "northside|southside|Test|2026-12-14", updated_at: "2026-12-15T03:04:30Z", scores: [{ name: "Southside", display: "12/3" }] },
    { match_key: "northside|southside|FC|2026-12-14", updated_at: "2026-12-15T13:44:30Z", scores: [{ name: "Southside", display: "31/2" }] },
    { match_key: "northside|southside|FC|2026-12-20", updated_at: "2026-12-15T13:00:00Z" },
    { match_key: "east|west|T20|2026-12-14", updated_at: "2026-12-14T10:00:00Z" },
  ];
  assert.deepEqual(oneRowPerMatch(rows).map((r) => r.match_key), ["northside|southside|FC|2026-12-14", "northside|southside|FC|2026-12-20", "east|west|T20|2026-12-14"]);
  assert.deepEqual(oneRowPerMatch([]), []);
});

test("stateRow with the writer's clock: a listed match past its longest length is written final, whatever the feed called it; one inside it is left alone", () => {
  const now = Date.parse("2026-12-16T15:00:00Z"), ago = (h) => new Date(now - h * 3600e3).toISOString();
  const odi = (h, summary) => stateRow(feed({ fmt: "ODI", start: ago(h), summary, session: "" }), now);
  for (const summary of ["Mizoram need 66 runs in 60 balls", "Target revised (VJD), Nagaland need 40 runs", "Meghalaya reduced to 44 overs"]) {
    const r = odi(11, summary);
    assert.equal(r.phase, "final", summary);
    assert.equal(r.summary, "", "no mid-match line");
    assert.deepEqual(r.scores.map((s) => s.display), ["", "152/6"], "the score is kept");
  }
  assert.equal(odi(11, "Goa won by 4 wickets").summary, "Goa won by 4 wickets", "a result line is kept");
  assert.equal(stateRow(feed({ start: ago(7), session: "Rain delay" }), now).phase, "final", "a T20 seven hours on");
  assert.equal(stateRow(feed({ start: ago(7), session: "Rain delay" }), now).session, "");
  assert.equal(odi(3, "Bihar need 66 runs").phase, "live", "a one-day game three hours in");
  assert.equal(odi(3, "Bihar need 66 runs").summary, "Bihar need 66 runs");
  assert.equal(stateRow(feed({ fmt: "Test", start: ago(4 * 24) }), now).phase, "live", "a Test on its fifth day");
  assert.equal(stateRow(feed({ fmt: "ODI", start: ago(11) })).phase, "live", "without a clock (the alerts' use) the feed's word stands");
});
