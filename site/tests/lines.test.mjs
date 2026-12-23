import assert from "node:assert/strict";
import { test } from "node:test";
import { BOOK_KEEP_MS, BOOK_WINDOW_MS, SCOPE_LABEL, TEST_KEEP_MS, archiveFixture, bookFormatFor, bookLinesFor, bookName, bookQuotes, bookScopesFor, bookStatsFor, fancyByLine, fancyFor, fancyHeadline, fixtureBooks, isFixtureId, keepMsFor, lineProb, lineScope, ofBookMatch, overProb, sameFixture, sameFixtureId, sameFmt, sameMatchWindow, sameMatchWindowFor, teamKey, preMatchBooks, withArchive, withMoves, fixtureMoves, tickerMoves } from "@cricket/engine/lines.js";

const NOW = Date.parse("2026-10-27T05:00:00Z");
const L = (line, over, under, extra = {}) => ({ pid: "ab12", stat: "runs", fmt: "T20", line, match: "India vs NZ", competition: "T20I",
  start_utc: "2026-10-27T07:00:00Z", books: [{ source: "bet365", kind: "bookmaker", over, under }], ...extra });

test("overProb removes the margin (hand-computed)", () => {
  // 1.90 / 1.90 -> evens; 1.50 / 2.75: (1/1.5)/((1/1.5)+(1/2.75)) = 0.66667/(0.66667+0.36364) = 0.6471
  assert.ok(Math.abs(overProb(1.9, 1.9) - 0.5) < 1e-12);
  assert.ok(Math.abs(overProb(1.5, 2.75) - 0.64706) < 1e-4);
  assert.equal(overProb(1.0, 2), null);
  assert.equal(overProb(null, 2), null);
});

test("lineProb averages the books that price the line", () => {
  const p = lineProb([{ over: 1.9, under: 1.9 }, { over: 1.5, under: 2.75 }, { over: null, under: 2 }]);
  assert.ok(Math.abs(p - (0.5 + 0.64706) / 2) < 1e-4);
  assert.equal(lineProb([{ over: 1, under: 1 }]), null);
});

test("NB expected and model_prob on a book line ride with the grouped main line and are omitted when missing", () => {
  const r = bookLinesFor({ lines: [L(17.5, 1.85, 1.95, { expected: 22.4, model_prob: 0.41 })] }, "ab12", "runs", "T20", NOW);
  assert.equal(r.main.expected, 22.4);
  assert.equal(r.main.model_prob, 0.41);
  const plain = bookLinesFor({ lines: [L(17.5, 1.85, 1.95)] }, "ab12", "runs", "T20", NOW);
  assert.equal("expected" in plain.main, false);
  assert.equal("model_prob" in plain.main, false);
});

test("main line is the one priced closest to evens", () => {
  const doc = { lines: [L(12.5, 1.4, 3.0), L(17.5, 1.85, 1.95), L(22.5, 2.6, 1.45)] };
  const r = bookLinesFor(doc, "ab12", "runs", "T20", NOW);
  assert.equal(r.main.line, 17.5);
  assert.deepEqual(r.lines.map((x) => x.line), [12.5, 17.5, 22.5]);
  assert.equal(r.match, "India vs NZ");
  assert.equal(r.result, null);
  assert.equal(r.book_name, "");
  const stored = bookLinesFor({ lines: [L(17.5, 1.85, 1.95, { result: 21, book_name: "C Knott" })] }, "ab12", "runs", "T20", NOW);
  assert.equal(stored.result, 21);
  assert.equal(stored.book_name, "C Knott");
});

test("a tie in how close to evens goes to the lower line", () => {
  const doc = { lines: [L(17.5, 1.8, 2.0), L(18.5, 2.0, 1.8)] }; // p(over) 0.5263 vs 0.4737: equally far from 0.5
  assert.equal(bookLinesFor(doc, "ab12", "runs", "T20", NOW).main.line, 17.5);
});

test("only this player, stat and format; none at all gives null", () => {
  const doc = { lines: [L(17.5, 1.85, 1.95), L(1.5, 1.9, 1.9, { stat: "sixes" }), L(30.5, 1.9, 1.9, { fmt: "ODI" }), L(9.5, 1.9, 1.9, { pid: "zz99" })] };
  assert.equal(bookLinesFor(doc, "ab12", "runs", "T20", NOW).lines.length, 1);
  assert.equal(bookLinesFor(doc, "ab12", "wickets", "T20", NOW), null);
  assert.equal(bookLinesFor(doc, "ab12", "runs", "Test", NOW), null);
  assert.equal(bookLinesFor({ lines: [] }, "ab12", "runs", "T20", NOW), null);
  assert.equal(bookLinesFor(null, "ab12", "runs", "T20", NOW), null);
});

test("bookStatsFor lists the stats priced on the nearest match, not a later one or a line with no books", () => {
  const doc = { lines: [L(17.5, 1.85, 1.95), L(1.5, 1.9, 1.9, { stat: "sixes" }), L(0.5, 1.9, 1.9, { stat: "wickets", start_utc: "2026-10-29T07:00:00Z" }),
    L(2.5, 1.9, 1.9, { stat: "fours", books: [] }), L(9.5, 1.9, 1.9, { pid: "zz99", stat: "balls" })] };
  assert.deepEqual([...bookStatsFor(doc, "ab12", "T20", NOW)].sort(), ["runs", "sixes"]);
  assert.deepEqual(bookStatsFor(doc, "ab12", "ODI", NOW), []);
  assert.deepEqual(bookStatsFor(null, "ab12", "T20", NOW), []);
});

test("two books that stamp the same fixture minutes apart are one match (a sixes line is not dropped for an earlier performance stamp)", () => {
  // Pakistan vs Sri Lanka 31 Oct 2026: one feed at 07:30 with only player performance, another at 08:00 with sixes / runs
  const points = L(33.5, 1.9, 1.9, { stat: "points", fmt: "ODI", match: "Pakistan vs Sri Lanka", start_utc: "2026-10-31T07:30:00Z", competition: " /  / " });
  const sixes = L(0.5, 3.0, 1.36, { stat: "sixes", fmt: "ODI", match: "Pakistan vs Sri Lanka", start_utc: "2026-10-31T08:00:00Z" });
  const runs = L(26.5, 1.85, 1.95, { stat: "runs", fmt: "ODI", match: "Pakistan vs Sri Lanka", start_utc: "2026-10-31T08:00:00Z" });
  const later = L(1.5, 1.9, 1.9, { stat: "wickets", fmt: "ODI", match: "Pakistan vs Sri Lanka", start_utc: "2026-11-02T08:00:00Z" }); // the next ODI of the series
  const now = Date.parse("2026-10-31T06:00:00Z");
  const doc = { lines: [points, sixes, runs, later] };
  assert.deepEqual([...bookStatsFor(doc, "ab12", "ODI", now)].sort(), ["points", "runs", "sixes"]);
  assert.equal(bookLinesFor(doc, "ab12", "sixes", "ODI", now).main.line, 0.5);
  const pts = bookLinesFor({ lines: [points, L(29.5, 1.83, 1.83, { stat: "points", fmt: "ODI", match: "Pakistan vs Sri Lanka", start_utc: "2026-10-31T08:00:00Z" })] }, "ab12", "points", "ODI", now);
  assert.deepEqual(pts.lines.map((x) => x.line), [29.5, 33.5], "the same stat on both stamps is one ladder");
  assert.equal(bookStatsFor({ lines: [points, later] }, "ab12", "ODI", now)[0], "points", "a start two days later is a different match");
});

test("bookFormatFor names the format the books price a player in, the soonest match and the asked stat first", () => {
  const doc = { lines: [L(72.5, 1.83, 1.83, { fmt: "Test", start_utc: "2026-10-27T04:30:00Z" }), L(1.5, 1.9, 1.9, { fmt: "T20", stat: "sixes", start_utc: "2026-10-27T07:00:00Z" }),
    L(9.5, 1.9, 1.9, { pid: "zz99", fmt: "ODI" })] };
  assert.equal(bookFormatFor(doc, "ab12", "runs", NOW), "Test");
  assert.equal(bookFormatFor(doc, "ab12", "sixes", NOW), "T20");                 // the asked stat is looked at first
  assert.equal(bookFormatFor(doc, "ab12", "wickets", NOW), "Test");              // none for that stat: the soonest line of any stat
  assert.equal(bookFormatFor(doc, "ab12", "runs", Date.parse("2026-10-27T09:30:00Z")), "T20"); // the Test began over 3 h ago and is let go
  assert.equal(bookFormatFor(doc, "nobody", "runs", NOW), null);
  assert.equal(bookFormatFor(null, "ab12", "runs", NOW), null);
});

test("the nearest upcoming match wins; a match that started long ago is ignored", () => {
  const doc = { lines: [L(17.5, 1.85, 1.95, { match: "later", start_utc: "2026-10-29T07:00:00Z" }), L(20.5, 1.85, 1.95, { match: "sooner", start_utc: "2026-10-27T07:00:00Z" }),
    L(5.5, 1.85, 1.95, { match: "done", start_utc: "2026-10-27T00:00:00Z" })]};
  const r = bookLinesFor(doc, "ab12", "runs", "T20", NOW);
  assert.equal(r.match, "sooner");
  assert.equal(r.lines.length, 1);
  assert.equal(bookLinesFor({ lines: [L(5.5, 1.85, 1.95, { start_utc: "2026-10-27T00:00:00Z" })] }, "ab12", "runs", "T20", NOW), null);
});

test("prefer line/start picks the international when a club List A of the same format is sooner (Nicholls-style)", () => {
  // ODI format buckets List A: Canterbury Ford Trophy at 21:30, NZ vs India at 02:00 next day — a fixture link with line 28.5 must not open on Canterbury 34.5
  const now = Date.parse("2026-11-03T20:00:00Z");
  const club = L(34.5, 1.83, 1.83, { fmt: "ODI", match: "Otago Volts vs Canterbury Kings", team: "Canterbury", start_utc: "2026-11-03T21:30:00Z" });
  const intl = L(28.5, 1.85, 1.85, { fmt: "ODI", match: "New Zealand vs India", team: "New Zealand", start_utc: "2026-11-04T02:00:00Z" });
  const doc = { lines: [club, intl] };
  assert.equal(bookLinesFor(doc, "ab12", "runs", "ODI", now, BOOK_KEEP_MS).match, "Otago Volts vs Canterbury Kings", "no prefer: soonest");
  assert.equal(bookLinesFor(doc, "ab12", "runs", "ODI", now, BOOK_KEEP_MS, 0, { line: 28.5 }).match, "New Zealand vs India");
  assert.equal(bookLinesFor(doc, "ab12", "runs", "ODI", now, BOOK_KEEP_MS, 0, { start: "2026-11-04T02:00:00Z" }).team, "New Zealand");
  assert.deepEqual(bookStatsFor(doc, "ab12", "ODI", now, BOOK_KEEP_MS, { line: 28.5 }), ["runs"]);
  assert.equal(ofBookMatch([club, intl], { line: 34.5 })[0].team, "Canterbury");
  assert.equal(ofBookMatch([club, intl], { line: 99.5 })[0].match, "Otago Volts vs Canterbury Kings", "unknown line falls back to soonest");
});

test("keepMsFor is 24 hours, 6 days for a Test; the player page's window still has a match that started a few hours ago", () => {
  assert.equal(keepMsFor("T20"), BOOK_KEEP_MS);
  assert.equal(keepMsFor("Test"), TEST_KEEP_MS);
  assert.equal(keepMsFor("FC"), TEST_KEEP_MS);
  assert.equal(sameMatchWindow("T20"), BOOK_WINDOW_MS);
  assert.equal(sameMatchWindow("Test"), TEST_KEEP_MS);
  assert.equal(sameMatchWindowFor("T20", "Test"), 0, "tour legs never share a window");
  assert.equal(sameMatchWindowFor("ODI", "Test"), 0);
  assert.equal(sameMatchWindowFor("T20", "ODI"), 0);
  assert.equal(sameMatchWindowFor("Hundred", "T20"), 0, "Hundred is another tournament");
  assert.equal(sameMatchWindowFor("Test", "Test"), TEST_KEEP_MS);
  assert.equal(sameMatchWindowFor("Test", ""), TEST_KEEP_MS, "Test + unknown still day-restamps");
  assert.equal(sameMatchWindowFor("", "T20"), BOOK_WINDOW_MS);
  assert.equal(sameFmt("ODI", "Test"), false);
  assert.equal(sameFmt("T20", "ODI"), false);
  assert.equal(sameFmt("Test", "FC"), false, "FC stays distinct from Test");
  assert.equal(sameFmt("Test", "Test"), true);
  assert.equal(sameFmt("Test", ""), true, "unknown either side is fine");
  assert.equal(sameFmt("ODI", "one day"), true);
  assert.equal(sameFmt("T20", "T20I"), true);
  assert.equal(sameFmt("ODI", "List A"), true);
  assert.equal(BOOK_KEEP_MS, 24 * 3600e3);
  assert.equal(TEST_KEEP_MS, 6 * 24 * 3600e3);
  const started = L(17.5, 1.85, 1.95, { start_utc: "2026-10-27T00:00:00Z" }); // 5 h before NOW: the 3-hour default lets it go
  assert.equal(bookLinesFor({ lines: [started] }, "ab12", "runs", "T20", NOW), null);
  assert.equal(bookLinesFor({ lines: [started] }, "ab12", "runs", "T20", NOW, BOOK_KEEP_MS).main.line, 17.5);
  assert.deepEqual(bookStatsFor({ lines: [started] }, "ab12", "T20", NOW, BOOK_KEEP_MS), ["runs"]);
  const stale = L(17.5, 1.85, 1.95, { start_utc: "2026-10-25T00:00:00Z" }); // 53 h before NOW: past the 24-hour keep
  assert.equal(bookLinesFor({ lines: [stale] }, "ab12", "runs", "T20", NOW, BOOK_KEEP_MS), null);
});

test("book names are readable, unknown sources are shown as-is", () => {
  assert.equal(bookName("smarkets"), "Smarkets");
  assert.equal(bookName("bet365"), "bet365", "published under the book's own name");
  assert.equal(bookName("newbook"), "newbook");
});


test("fancyFor matches the fixture by team names and time, whole-match or team-total", () => {
  const f = (o) => ({ home: "New Zealand", away: "India", start_utc: "2026-10-27T07:00:00Z", scope: "match", team: null, source: "bet365", over: 1.83, under: 1.83, ...o });
  const doc = { fancy: [f({ key: "match_runs", line: 384.5 }), f({ key: "team_total_sixes", scope: "team", team: "New Zealand", line: 9.5 }),
    f({ key: "match_runs", line: 300.5, home: "Pakistan", away: "Sri Lanka" }), f({ key: "match_runs", line: 99.5, start_utc: "2026-11-02T07:00:00Z" })] };
  const fx = { a: "India", b: "New Zealand", startMs: Date.parse("2026-10-27T07:30:00Z") };
  assert.deepEqual(fancyFor(doc, fx, "match_runs").map((x) => x.line), [384.5], "other teams and a start days away are left out");
  assert.deepEqual(fancyFor(doc, fx, "team_total_sixes", "New Zealand").map((x) => x.line), [9.5]);
  assert.deepEqual(fancyFor(doc, fx, "team_total_sixes", "India"), []);
  assert.deepEqual(fancyFor({}, fx, "match_runs"), []);
  const sess = { ...f({ key: "overs_6", scope: "team", team: "New Zealand", line: 42.5, bat_first: true }) };
  assert.equal(fancyFor({ fancy: [sess] }, fx, "overs_6_bf", "New Zealand")[0].bat_first, true);
  assert.deepEqual(fancyFor({ fancy: [sess] }, fx, "overs_6", "New Zealand"), [], "a bat-first line is not in the plain market");
  assert.equal(fancyFor({ fancy: [f({ key: "team_total_sixes", scope: "team", team: "New Zealand", line: 9.5 })] }, fx, "team_total_sixes", "New Zealand")[0].bat_first, false);
});

test("fixtureBooks hides player-prop vs fancy sections when that match has no line", () => {
  const fx = { a: "Netherlands", b: "Oman", start: "2026-10-27T09:00:00Z" };
  const fancyOnly = { lines: [L(17.5, 1.85, 1.95)], fancy: [{ match: "Netherlands vs Oman", home: "Netherlands", away: "Oman", start_utc: "2026-10-27T09:00:00Z", key: "top_score", scope: "match", line: 83.5, over: 1.83, under: 1.83 }] };
  assert.deepEqual(fixtureBooks(fancyOnly, fx), { props: false, fancy: true });
  const both = { lines: [{ ...L(22.5, 1.8, 2.0), match: "Netherlands vs Oman", start_utc: "2026-10-27T09:00:00Z", fmt: "ODI" }], fancy: fancyOnly.fancy };
  assert.deepEqual(fixtureBooks(both, fx), { props: true, fancy: true });
  assert.deepEqual(fixtureBooks({ lines: [L(17.5, 1.85, 1.95)], fancy: [] }, fx), { props: false, fancy: false });
  assert.deepEqual(fixtureBooks(null, fx), { props: false, fancy: false });
});

// an archive file as src/value_bets/archive.py writes it: the match, competition and start once, lines without them
const ENTRY = {
  id: "2026-10-27-new-zealand-v-india", match: "New Zealand vs India", competition: "NZ v IND - 3rd T20", start_utc: "2026-10-27T07:00:00Z",
  fixture: { id: "2026-10-27-new-zealand-v-india", start: "2026-10-27T07:00Z", fmt: "T20", gender: "male", a: "New Zealand", b: "India", venue: "Eden Park", series: "NZ v IND" },
  events: [{ match: "New Zealand vs India", n: 10 }],
  lines: [{ pid: "ab12", player: "Abhishek Sharma", team: "India", fmt: "T20", stat: "runs", line: 17.5, books: [{ source: "bet365", kind: "bookmaker", over: 1.85, under: 1.95 }] }],
  fancy: [{ match: "New Zealand vs India", home: "New Zealand", away: "India", start_utc: "2026-10-27T07:00:00Z", key: "first_innings_runs", scope: "match", team: null, line: 198.5, over: 1.833, under: 1.833, source: "bet365", kind: "bookmaker" }],
};
const teamIx = (name, g) => ({ "New Zealand|male": 7, "India|male": 3 })[`${name}|${g}`] ?? -1;

test("only a fixture id can name an archive file", () => {
  assert.ok(isFixtureId("2026-10-27-new-zealand-v-india") && isFixtureId("2026-10-29-melbourne-stars-w-v-hobart-hurricanes-w"));
  for (const bad of ["", "../../main/README", "2026-10-27-a/b", "2026-10-27", "x-y", "2026-10-27-India v NZ", "2026-10-27-a--b"]) assert.equal(isFixtureId(bad), false, bad);
});

test("an archived match is a fixture again: the schedule row it was filed with, the data's team index, Completed once it is old", () => {
  const f = archiveFixture(ENTRY, teamIx, Date.parse("2026-10-30T00:00:00Z"));
  assert.deepEqual([f.id, f.a, f.b, f.a_ix, f.b_ix, f.fmt, f.gender, f.venue, f.status, f.source], ["2026-10-27-new-zealand-v-india", "New Zealand", "India", 7, 3, "T20", "male", "Eden Park", "Completed", "archive"]);
  assert.equal(archiveFixture(ENTRY, teamIx, Date.parse("2026-10-27T10:00:00Z")).status, "Started", "3 hours after the start: begun, and nothing in the archive says play is on, so never Live");
  assert.equal(archiveFixture({ ...ENTRY, fixture: { ...ENTRY.fixture, fmt: "Test" } }, teamIx, Date.parse("2026-10-30T00:00:00Z")).status, "Started", "a Test runs for days");
  assert.equal(archiveFixture(ENTRY, teamIx, Date.parse("2026-10-26T10:00:00Z")).status, "", "before the start it is just a fixture");
  assert.equal(archiveFixture(null), null);
});

test("a match the schedule never listed is built from the books' names (women's sides by their label)", () => {
  const f = archiveFixture({ id: "2026-10-29-melbourne-stars-w-v-hobart-hurricanes-w", match: "Melbourne Stars (W) vs Hobart Hurricanes (W)", competition: "WBBL", start_utc: "2026-10-29T08:00:00Z", fixture: null, lines: [{ fmt: "T20" }], fancy: [] });
  assert.deepEqual([f.a, f.b, f.gender, f.fmt, f.series, f.start, f.a_ix], ["Melbourne Stars (W)", "Hobart Hurricanes (W)", "female", "T20", "WBBL", "2026-10-29T08:00:00Z", -1]);
});

test("withArchive adds the archived lines the live doc no longer has, with the match, competition and start put back on each", () => {
  const live = { generated_at_utc: "g", lines: [{ ...L(30.5, 1.9, 1.9), match: "Pakistan vs Sri Lanka", pid: "zz99" }], fancy: [], events: [{ match: "Pakistan vs Sri Lanka" }] };
  const doc = withArchive(live, ENTRY), fx = archiveFixture(ENTRY);
  assert.deepEqual(fixtureBooks(live, fx), { props: false, fancy: false });
  assert.deepEqual(fixtureBooks(doc, fx), { props: true, fancy: true });
  const mine = doc.lines.find((l) => l.pid === "ab12");
  assert.deepEqual([mine.match, mine.competition, mine.start_utc, mine.line, mine.books[0].over], ["New Zealand vs India", "NZ v IND - 3rd T20", "2026-10-27T07:00:00Z", 17.5, 1.85]);
  assert.equal(doc.lines.length, 2, "the other match's line stays");
  assert.deepEqual(doc.events, live.events, "events are left alone: an old match must not come back to the home rail");
  assert.equal(doc.generated_at_utc, "g");
  // far from now, the player page's window and the home list's still drop it: only the fixture's own page asks for it
  assert.equal(bookLinesFor(doc, "ab12", "runs", "T20", Date.parse("2026-11-20T00:00:00Z")), null);
  assert.equal(bookLinesFor(doc, "ab12", "runs", "T20", Date.parse("2026-11-20T00:00:00Z"), Infinity).main.line, 17.5);
});

test("withArchive leaves the live doc as it is when it still has the match's lines, and survives no doc or no archive", () => {
  const live = { lines: [{ ...L(20.5, 1.8, 2.0), match: "New Zealand vs India", pid: "ab12" }], fancy: ENTRY.fancy };
  const doc = withArchive(live, ENTRY);
  assert.deepEqual(doc.lines, live.lines);
  assert.deepEqual(doc.fancy, live.fancy);
  assert.equal(withArchive(live, null), live);
  assert.equal(withArchive(undefined, ENTRY).lines.length, 1);
});

test("withArchive puts the stored results on the lines the price file still holds for that match, and on no other", () => {
  const mine = { ...L(17.5, 1.85, 1.95), match: "New Zealand vs India", start_utc: "2026-10-27T07:00:00Z" };
  const next = { ...mine, start_utc: "2026-10-29T07:00:00Z" };
  const doc = withArchive({ lines: [mine, next], fancy: [] }, { ...ENTRY, results: [{ pid: "ab12", stat: "runs", value: 31 }] });
  assert.deepEqual(doc.lines.map((l) => l.result), [31, undefined]);
});

test("withArchive still adds the pre-match lines when the live doc holds only in-play rows of the started match", () => {
  const fx = archiveFixture(ENTRY);
  const liveFancy = { ...ENTRY.fancy[0], match: ENTRY.match, start_utc: ENTRY.start_utc, live: true }, liveLine = { ...ENTRY.lines[0], match: ENTRY.match, competition: ENTRY.competition, start_utc: ENTRY.start_utc, pid: "zz99", books: [{ source: "x", kind: "bookmaker", over: 1.9, under: 1.9, live: true }] };
  const live = { lines: [liveLine], fancy: [liveFancy] };
  assert.deepEqual(fixtureBooks(live, fx), { props: true, fancy: true });
  assert.deepEqual(preMatchBooks(live, fx), { props: false, fancy: false }, "in-play rows are not the pre-match books");
  const doc = withArchive(live, ENTRY);
  assert.equal(doc.lines.length, 1 + ENTRY.lines.length);
  assert.equal(doc.fancy.length, 1 + ENTRY.fancy.length);
  assert.equal(withArchive({ lines: ENTRY.lines, fancy: ENTRY.fancy }, ENTRY).fancy.length, ENTRY.fancy.length, "pre-match rows already there: nothing doubled");
});

test("a fixture id the books named differently is the same page (Boland / Rocks), another day or side is not", () => {
  assert.equal(teamKey("Boland"), teamKey("Rocks"));
  assert.equal(sameFixtureId("2026-11-01-dolphins-v-boland", "2026-11-01-dolphins-v-rocks"), true);
  assert.equal(sameFixtureId("2026-11-01-dolphins-v-rocks", "2026-11-01-dolphins-v-rocks"), true);
  assert.equal(sameFixtureId("2026-11-01-auckland-aces-v-otago-volts", "2026-11-01-auckland-v-otago"), true);
  assert.equal(sameFixtureId("2026-10-31-south-western-districts-v-easterns", "2026-10-31-garden-route-badgers-v-eastern-storm"), true);
  assert.equal(sameFixtureId("2026-10-31-otago-v-central-districts", "2026-10-31-otago-v-central-stags"), true);
  assert.equal(sameFixtureId("2026-10-31-otago-v-central", "2026-10-31-otago-v-central-stags"), true);
  assert.equal(sameFixtureId("2026-11-01-eagles-v-tuskers", "2026-11-01-mashonaland-eagles-v-matabeleland-tuskers"), true);
  assert.equal(sameFixtureId("2026-11-02-dolphins-v-boland", "2026-11-01-dolphins-v-rocks"), false, "another day");
  assert.equal(sameFixtureId("2026-11-01-dolphins-v-lions", "2026-11-01-dolphins-v-rocks"), false, "another side");
  assert.equal(sameFixtureId("not-an-id", "not-an-id"), false);
});

test("sameFixture tells a series' matches apart: the same two sides, and a start within 14 hours", () => {
  const fx = { a: "New Zealand", b: "India", start: "2026-10-27T07:00Z" };
  assert.equal(sameFixture({ match: "New Zealand vs India", start_utc: "2026-10-27T07:00:00Z" }, fx), true);
  assert.equal(sameFixture({ match: "India vs New Zealand", start_utc: "2026-10-27T10:30:00Z" }, fx), true, "sides either way round, books a few hours off the schedule");
  assert.equal(sameFixture({ match: "New Zealand vs India", start_utc: "2026-10-30T07:00:00Z" }, fx), false, "the next game of the series");
  assert.equal(sameFixture({ match: "New Zealand vs Pakistan", start_utc: "2026-10-27T07:00:00Z" }, fx), false);
  assert.equal(sameFixture({ match: "New Zealand vs India", start_utc: "2026-10-30T07:00:00Z" }, { a: "New Zealand", b: "India" }), true, "no start known: the names decide");
});

test("fancyByLine puts every book's price on its line, with the best over and best under of each", () => {
  const e = (line, over, under, source) => ({ line, over, under, source });
  const lines = fancyByLine([e(13.5, 1.8, 1.91, "Ladbrokes"), e(14.5, 2.1, 1.7, "bet365"), e(13.5, 1.85, 1.86, "bet365")]);
  assert.deepEqual(lines.map((l) => l.line), [13.5, 14.5], "lowest line first, one entry per line");
  assert.deepEqual(lines[0].books.map((b) => b.source), ["bet365", "Ladbrokes"], "books in name order");
  assert.equal(lines[0].over, 1.85, "best over: bet365's");
  assert.equal(lines[0].under, 1.91, "best under: Ladbrokes'");
  assert.equal(lines[1].books.length, 1);
  assert.deepEqual(fancyByLine(undefined), []);
});

test("sameFixture knows a side the books and the schedule name differently (the Ford Trophy)", () => {
  const at = { start: "2026-10-27T21:30Z" };
  const books = [["Auckland Aces vs Canterbury Kings", "Auckland", "Canterbury"], ["Central Stags vs Northern Districts", "Central Stags", "Northern Brave"], ["Wellington Firebirds vs Otago Volts", "Wellington", "Otago"]];
  for (const [match, a, b] of books) assert.equal(sameFixture({ match, start_utc: "2026-10-27T21:30:00Z" }, { a, b, ...at }), true, match);
  assert.equal(sameFixture({ match: "Auckland Aces vs Otago Volts", start_utc: "2026-10-27T21:30:00Z" }, { a: "Auckland", b: "Canterbury", ...at }), false);
  assert.equal(teamKey("Northern Districts"), teamKey("Northern Brave"));
});

test("sameFixture folds a book's (Wom) spelling to the schedule's Women side", () => {
  const fx = { a: "New Zealand Women", b: "Bangladesh Women", start: "2026-12-17T22:00Z", fmt: "ODI" };
  const line = { match: "New Zealand (Wom) vs Bangladesh (Wom)", start_utc: "2026-12-17T22:00:00Z", fmt: "ODI", books: [{ source: "x", over: 1.9, under: 1.9 }] };
  assert.equal(teamKey("New Zealand (Wom)"), "newzealand");
  assert.equal(teamKey("Bangladesh (Wom)"), "bangladesh");
  assert.equal(sameFixture(line, fx), true);
});

test("withArchive puts a stored result on the archived line it belongs to, matched by id and stat, and leaves the others without one", () => {
  const entry = { ...ENTRY, results: [{ pid: "ab12", stat: "runs", value: 31 }, { pid: "ab12", stat: "sixes", value: 2 }, { pid: "zz99", stat: "runs", value: 5 }],
    lines: [...ENTRY.lines, { ...ENTRY.lines[0], stat: "fours", line: 2.5 }, { ...ENTRY.lines[0], pid: "cd34", line: 22.5 }] };
  const doc = withArchive({ lines: [] }, entry);
  assert.deepEqual(doc.lines.map((l) => [l.pid, l.stat, l.line, l.result]), [["ab12", "runs", 17.5, 31], ["ab12", "fours", 2.5, undefined], ["cd34", "runs", 22.5, undefined]]);
  assert.ok(!("result" in withArchive({ lines: [] }, ENTRY).lines[0]), "a file without results adds none");
});

// books as the file publishes them: bet365 1.833 / 1.833, Ladbrokes 1.83 / 1.83, LeoVegas 2.0 / 1.73
const B = (source, over, under) => ({ source, kind: "bookmaker", over, under });

test("bookQuotes lists each book's own line and over price, the lowest line first and marked best", () => {
  const doc = { lines: [L(17.5, 1.833, 1.833, { books: [B("bet365", 1.833, 1.833)] }), L(14.5, 1.83, 1.83, { books: [B("Ladbrokes", 1.83, 1.83)] })] };
  const q = bookQuotes(bookLinesFor(doc, "ab12", "runs", "T20", NOW).lines);
  assert.deepEqual(q.map((x) => [x.name, x.line, x.over, x.under, x.best]), [["Ladbrokes", 14.5, 1.83, 1.83, true], ["bet365", 17.5, 1.833, 1.833, false]]);
});

test("bookQuotes on one line: the best price wins, books tied on line and price are all best, a lone book is not marked", () => {
  const same = bookQuotes([{ line: 25.5, books: [B("bet365", 1.83, 1.83), B("Ladbrokes", 1.91, 1.77), B("LeoVegas", 1.91, 1.8)] }]);
  assert.deepEqual(same.map((x) => [x.name, x.best]), [["Ladbrokes", true], ["LeoVegas", true], ["bet365", false]], "same price: name order");
  assert.deepEqual(bookQuotes([{ line: 25.5, books: [B("bet365", 1.83, 1.83)] }]).map((x) => x.best), [false]);
});

test("bookQuotes: a lower line is the friendlier over even at a worse price, and the price stays on show", () => {
  const q = bookQuotes([{ line: 11.5, books: [B("Ladbrokes", 1.83, 1.83), B("bet365", 1.833, 1.833)] }, { line: 12.5, books: [B("LeoVegas", 2.0, 1.73)] }]);
  assert.deepEqual(q.map((x) => [x.name, x.line, x.over, x.best]), [["bet365", 11.5, 1.833, true], ["Ladbrokes", 11.5, 1.83, false], ["LeoVegas", 12.5, 2.0, false]]);
});

test("bookQuotes gives a book that lists several lines the one nearest evens, and lists a book with no over price last, as an under-only quote", () => {
  // Smarkets: 12.5 at 1.4 / 3.0 is p(over) 0.682 (0.182 from evens), 17.5 at 1.85 / 1.95 is 0.513 (0.013 from evens)
  const q = bookQuotes([{ line: 12.5, books: [B("smarkets", 1.4, 3.0)] }, { line: 17.5, books: [B("smarkets", 1.85, 1.95), B("bet365", null, 1.9), B("Ladbrokes", 1.83, null)] }]);
  assert.deepEqual(q.map((x) => [x.name, x.line, x.under]), [["Smarkets", 17.5, 1.95], ["Ladbrokes", 17.5, null], ["bet365", 17.5, 1.9]]);
  assert.deepEqual(bookQuotes([{ line: 17.5, books: [B("bet365", 1.0, 1.9)] }]).map((x) => [x.over, x.under]), [[null, 1.9]]); // 1.0 is no price
  assert.deepEqual(bookQuotes(undefined), []);
  assert.deepEqual(bookQuotes([]), []);
});

// --- a Test's innings lines: a first-innings line is a different bet from a match total, even for the same player, stat and number ---
const TNOW = Date.parse("2026-10-27T02:00:00Z");
const T = (line, over, under, extra = {}) => L(line, over, under, { fmt: "Test", match: "Bangladesh vs West Indies", start_utc: "2026-10-28T03:30:00Z", ...extra });
const TEST_DOC = { lines: [T(72.5, 1.83, 1.83), T(26.5, 2.0, 1.73, { inn: 1 }), T(36.5, 2.5, 1.5, { inn: 1 }), T(22.5, 1.9, 1.9, { inn: 2 }), T(26.5, 1.9, 1.9)] };

test("bookLinesFor gives one scope at a time: the match total by default, an innings when asked, never mixed", () => {
  assert.deepEqual(bookLinesFor(TEST_DOC, "ab12", "runs", "Test", TNOW).lines.map((x) => x.line), [26.5, 72.5], "no scope asked: the match-total lines only");
  const first = bookLinesFor(TEST_DOC, "ab12", "runs", "Test", TNOW, undefined, 1);
  assert.deepEqual(first.lines.map((x) => [x.line, x.books[0].over]), [[26.5, 2.0], [36.5, 2.5]]);
  assert.equal(first.inn, 1);
  // p(over) 2.0 / 1.73: (1/2) / (1/2 + 1/1.73) = 0.5 / 1.07803 = 0.4638; 2.5 / 1.5: 0.4 / 1.0667 = 0.375; the 26.5 is closer to evens
  assert.equal(first.main.line, 26.5);
  assert.deepEqual(bookLinesFor(TEST_DOC, "ab12", "runs", "Test", TNOW, undefined, 2).lines.map((x) => x.line), [22.5]);
  assert.equal(bookLinesFor({ lines: [T(26.5, 2.0, 1.73, { inn: 1 })] }, "ab12", "runs", "Test", TNOW), null, "only an innings priced: no match-total lines to offer");
});

test("every scope is one match's: the nearest match any scope prices", () => {
  const doc = { lines: [T(72.5, 1.83, 1.83, { start_utc: "2026-11-05T03:30:00Z", match: "later" }), T(26.5, 2.0, 1.73, { inn: 1 })] };
  assert.equal(bookLinesFor(doc, "ab12", "runs", "Test", TNOW, undefined, 1).match, "Bangladesh vs West Indies");
  assert.equal(bookLinesFor(doc, "ab12", "runs", "Test", TNOW), null, "the nearest match prices only an innings; the later match's total is not offered in its place");
  assert.deepEqual(bookScopesFor(doc, "ab12", "runs", "Test", TNOW), [1]);
});

test("bookScopesFor lists the scopes the books price, sorted, for the page's switch", () => {
  assert.deepEqual(bookScopesFor(TEST_DOC, "ab12", "runs", "Test", TNOW), [0, 1, 2]);
  assert.deepEqual(bookScopesFor({ lines: [T(72.5, 1.83, 1.83)] }, "ab12", "runs", "Test", TNOW), [0]);
  assert.deepEqual(bookScopesFor({ lines: [T(26.5, 2.0, 1.73, { inn: 1 })] }, "ab12", "runs", "Test", TNOW), [1]);
  assert.deepEqual(bookScopesFor(TEST_DOC, "ab12", "sixes", "Test", TNOW), [], "none for that stat");
  assert.deepEqual(bookScopesFor(TEST_DOC, "ab12", "runs", "T20", TNOW), []);
  assert.deepEqual(bookScopesFor(null, "ab12", "runs", "Test", TNOW), []);
  assert.deepEqual([lineScope({}), lineScope({ inn: 2 }), lineScope(null)], [0, 2, 0]);
  assert.deepEqual(SCOPE_LABEL, ["Both innings", "1st innings", "2nd innings"]);
});

test("a line with no innings reads as before: bookLinesFor and bookFormatFor on a doc without any are unchanged", () => {
  const doc = { lines: [L(12.5, 1.4, 3.0), L(17.5, 1.85, 1.95), L(22.5, 2.6, 1.45)] };
  assert.deepEqual(bookLinesFor(doc, "ab12", "runs", "T20", NOW).lines.map((x) => x.line), [12.5, 17.5, 22.5]);
  assert.equal(bookFormatFor(TEST_DOC, "ab12", "runs", TNOW), "Test");
});

test("a team's innings total is never among its match totals: fancyFor lists the whole match or one innings, not both", () => {
  const fx = { a: "Bangladesh", b: "West Indies", startMs: Date.parse("2026-10-28T03:30:00Z") };
  const f = (o) => ({ home: "Bangladesh", away: "West Indies", start_utc: "2026-10-28T03:30:00Z", key: "team_total_runs", scope: "team", team: "Bangladesh", source: "bet365", over: 1.83, under: 1.83, ...o });
  const doc = { fancy: [f({ line: 610.5 }), f({ line: 360.5, inn: 1, source: "Alpha" }), f({ line: 363.5, inn: 1, source: "Beta" }), f({ line: 280.5, inn: 2 })] };
  assert.deepEqual(fancyFor(doc, fx, "team_total_runs", "Bangladesh").map((x) => x.line), [610.5]);
  assert.deepEqual(fancyFor(doc, fx, "team_total_runs", "Bangladesh", 1).map((x) => [x.line, x.source]), [[360.5, "Alpha"], [363.5, "Beta"]]);
  assert.deepEqual(fancyFor(doc, fx, "team_total_runs", "Bangladesh", 2).map((x) => x.line), [280.5]);
  assert.deepEqual(fancyFor(doc, fx, "team_total_runs", "West Indies", 1), []);
});

test("withArchive puts each stored result on the line of its own scope", () => {
  const entry = { ...ENTRY, id: "2026-10-28-bangladesh-v-west-indies", match: "Bangladesh vs West Indies", start_utc: "2026-10-28T03:30:00Z", fixture: null,
    lines: [{ pid: "ab12", stat: "runs", fmt: "Test", line: 26.5, books: [{ source: "x", kind: "bookmaker", over: 1.9, under: 1.9 }] }, { pid: "ab12", stat: "runs", fmt: "Test", line: 26.5, inn: 1, books: [{ source: "x", kind: "bookmaker", over: 2.0, under: 1.73 }] },
      { pid: "ab12", stat: "runs", fmt: "Test", line: 26.5, inn: 2, books: [{ source: "x", kind: "bookmaker", over: 2.0, under: 1.73 }] }],
    results: [{ pid: "ab12", stat: "runs", value: 80 }, { pid: "ab12", stat: "runs", inn: 1, value: 31 }], fancy: [] };
  const doc = withArchive({ lines: [], fancy: [] }, entry);
  assert.deepEqual(doc.lines.map((l) => [lineScope(l), l.result]), [[0, 80], [1, 31], [2, undefined]]);
});

test("fancyByLine keeps a one-sided line (an exchange's Yes and No sit on lines a gap apart) with null for the side nobody quotes", () => {
  const e = (line, over, under, source) => ({ line, over, under, source });
  const lines = fancyByLine([e(315.5, 2.0, null, "x"), e(311.5, null, 2.0, "x"), e(315.5, 1.9, null, "y")]);
  assert.deepEqual(lines.map((l) => [l.line, l.over, l.under]), [[311.5, null, 2.0], [315.5, 2.0, null]]);
});

test("fancyHeadline: the first two-sided line, else the first over line and the first under line each on its own", () => {
  const L = (line, over, under) => ({ line, over, under });
  assert.deepEqual(fancyHeadline([L(11.5, null, 2.0), L(12.5, 1.9, 1.9), L(13.5, 2.0, null)]), { over: L(12.5, 1.9, 1.9), under: L(12.5, 1.9, 1.9) });
  assert.deepEqual(fancyHeadline([L(11.5, null, 2.0), L(13.5, 2.0, null)]), { over: L(13.5, 2.0, null), under: L(11.5, null, 2.0) });
  assert.deepEqual(fancyHeadline([L(11.5, null, 2.0)]), { over: null, under: L(11.5, null, 2.0) });
  assert.deepEqual(fancyHeadline([]), { over: null, under: null });
});

test("a Test is the same match on any of its days (books price it day by day), a limited-overs match only within 14 hours", () => {
  const line = { match: "Bangladesh vs West Indies", start_utc: "2026-10-29T03:30:00Z" };
  const test = { a: "Bangladesh", b: "West Indies", start: "2026-10-28T03:30Z", fmt: "Test" };
  assert.equal(sameFixture(line, test), true);
  assert.equal(sameFixture(line, { ...test, fmt: "T20" }), false);
  assert.equal(sameFixture({ ...line, fmt: "Test" }, { a: "Bangladesh", b: "West Indies", start: "2026-10-28T03:30Z" }), true, "the line's fmt is enough when the fixture page did not pass one");
  assert.equal(sameFixture({ match: "South Africa vs Australia", start_utc: "2026-10-30T08:30:00Z", fmt: "Test" }, { a: "South Africa", b: "Australia", start: "2026-10-27T08:30Z" }), true, "day-4 book start, day-1 fixture, fmt on the line");
  assert.equal(sameFixture({ match: "South Africa vs Australia", start_utc: "2026-10-30T08:30:00Z" }, { a: "South Africa", b: "Australia", start: "2026-10-27T08:30Z", fmt: "Test" }), true, "fmt on the fixture is enough");
  assert.equal(sameFixture({ ...line, start_utc: "2026-11-10T03:30:00Z" }, test), false, "a different match of the series, a week or more later");
  assert.equal(fancyFor({ fancy: [{ key: "match_fours", scope: "match", home: "Bangladesh", away: "West Indies", start_utc: "2026-10-29T03:30:00Z", line: 20.5, over: 1.9, under: 1.9, source: "x" }] }, { a: "Bangladesh", b: "West Indies", fmt: "Test", startMs: Date.parse("2026-10-28T03:30:00Z") }, "match_fours").length, 1);
});

test("a T20 in an Afghanistan Test series does not price the Test (the Test's 6-day window would otherwise take it)", () => {
  const testFx = { a: "Afghanistan", b: "Zimbabwe", start: "2026-10-20T04:00Z", fmt: "Test", startMs: Date.parse("2026-10-20T04:00:00Z") };
  const t20Fx = { a: "Afghanistan", b: "Zimbabwe", start: "2026-10-24T14:30Z", fmt: "T20", startMs: Date.parse("2026-10-24T14:30:00Z") };
  const t20 = { match: "Afghanistan vs Zimbabwe", home: "Afghanistan", away: "Zimbabwe", start_utc: "2026-10-24T14:30:00Z",
    competition: "T20 Internationals", key: "match_sixes", scope: "match", team: null, line: 11.5, over: 1.83, under: 1.83, source: "x", fmt: "T20" };
  const testLine = { ...t20, fmt: "Test", competition: "Test Matches", start_utc: "2026-10-20T04:00:00Z", key: "match_fours", line: 40.5 };
  assert.equal(sameFixture(t20, testFx), false, "T20 fancy must not attach to the Test four days earlier");
  assert.equal(sameFixture(t20, t20Fx), true);
  assert.equal(sameFixture(testLine, testFx), true);
  assert.deepEqual(fancyFor({ fancy: [t20] }, testFx, "match_sixes"), []);
  assert.deepEqual(fancyFor({ fancy: [t20] }, t20Fx, "match_sixes").map((x) => x.line), [11.5]);
  const fromComp = { ...t20 }; delete fromComp.fmt;
  assert.equal(sameFixture(fromComp, testFx), false, "competition text T20 Internationals is enough when the row has no fmt");
  const bare = { match: "Afghanistan vs Zimbabwe", home: "Afghanistan", away: "Zimbabwe", start_utc: "2026-10-24T14:30:00Z",
    key: "match_sixes", scope: "match", team: null, line: 11.5, over: 1.9, under: 1.9, source: "x" };
  const doc = { fancy: [bare], lines: [{ match: "Afghanistan vs Zimbabwe", start_utc: "2026-10-24T14:30:00Z", fmt: "T20", pid: "ab12" }] };
  assert.equal(sameFixture(bare, testFx, doc), false, "a T20 player-prop on the same kick-off tags the fancy");
  assert.equal(sameFixture(bare, t20Fx, doc), true);
});

test("sameFixture / sameFmt: bilateral tour legs (T20 / ODI / Test) stay separate; other formats never mix either", () => {
  // Multi-format tours are T20+ODI+Test bilaterals. Hundred / T10 / O60 are different tournaments — still never cross-matched.
  const startA = "2026-11-15T02:00:00Z", startB = "2026-11-19T22:00:00Z";
  const line = (fmt) => ({ match: "New Zealand vs India", start_utc: startA, fmt });
  const fx = (fmt) => ({ a: "New Zealand", b: "India", start: startB, fmt, startMs: Date.parse(startB) });
  const tour = ["T20", "ODI", "Test"];
  for (const a of tour) {
    for (const b of tour) {
      if (a === b) {
        assert.equal(sameFmt(a, b), true);
        assert.equal(sameFixture(line(a), fx(a)), a === "Test", `${a} 4.8d later: ${a === "Test" ? "day-restamp" : "next game"}`);
        continue;
      }
      assert.equal(sameFmt(a, b), false, `tour ${a} ≠ ${b}`);
      assert.equal(sameMatchWindowFor(a, b), 0);
      assert.equal(sameFixture(line(a), fx(b)), false, `tour ${a} line must not price ${b} fixture`);
      assert.equal(fancyFor({ fancy: [{ ...line(a), home: "New Zealand", away: "India", key: "match_fours", scope: "match", team: null, line: 20.5, over: 1.9, under: 1.9, source: "x" }] }, fx(b), "match_fours").length, 0);
    }
  }
  for (const other of ["Hundred", "T10", "O60"]) {
    assert.equal(sameFmt("T20", other), false, `${other} is another tournament, not a tour leg`);
    assert.equal(sameMatchWindowFor("ODI", other), 0);
    assert.equal(sameFixture(line("ODI"), fx(other)), false);
  }
});

test("an exchange's No on its own line is quoted beside its Yes, and an under-only line is never the main one", async () => {
  const { bookQuotes, bookLinesFor } = await import("@cricket/engine/lines.js");
  const fw = (line, over, under) => ({ line, books: [{ source: "FairWin247 Fancy", over, under }] });
  const lines = [fw(41.5, null, 1.95), fw(43.5, 2.0, null)];
  const q = bookQuotes(lines);
  assert.equal(q.length, 1);
  assert.deepEqual([q[0].line, q[0].over, q[0].underAt], [43.5, 2.0, { line: 41.5, price: 1.95 }]);
  const only = bookQuotes([fw(41.5, null, 1.95)]);
  assert.deepEqual([only[0].over, only[0].under, only[0].underOnly], [null, 1.95, true]);
  const doc = { lines: lines.map((l) => ({ ...l, pid: "p", stat: "points", fmt: "T20", start_utc: "2099-01-01T00:00:00Z", match: "A vs B" })) };
  assert.equal(bookLinesFor(doc, "p", "points", "T20").main.line, 43.5);
});

test("a Test line is tagged with its innings or the complete match", async () => {
  const { scopeTag } = await import("../packages/engine/lines.js");
  const { innTag } = await import("../packages/engine/fancy-edge.js");
  assert.equal(scopeTag("Test", 0), "CMM");
  assert.equal(scopeTag("Test", 1), "1st INN");
  assert.equal(scopeTag("Test", 2), "2nd INN");
  assert.equal(scopeTag("T20", 0), "");
  assert.equal(innTag(0, true, "match_runs"), "CMM");
  assert.equal(innTag(0, true, "first_innings_runs"), "");
  assert.equal(innTag(0, true, "team_total_runs"), ""); // side session: not CMM (pipeline tags 1st)
  assert.equal(innTag(0, true, "overs_10"), "");
  assert.equal(innTag(2, true, "team_total_runs"), "2nd INN");
  assert.equal(innTag(0, false, "match_runs"), "");
  assert.equal(innTag(1, true, "team_total_runs"), "1st INN");
});

test("a team line that only stands if the side bats first says so", async () => {
  const { BAT_FIRST_TAG, batFirstBooked } = await import("../packages/engine/fancy-edge.js");
  assert.equal(BAT_FIRST_TAG, "If bats first");
  assert.equal(batFirstBooked([{ bat_first: true }], 0, 1), true);
  assert.equal(batFirstBooked([{ bat_first: true }, {}], 0, 1), false);
});

test("withMoves stamps the moved line on that source's entry only, before the start, and bookQuotes / fancyFor carry it", () => {
  const mv = { t: "line", match: "India vs NZ", start_utc: "2026-10-27T07:00:00Z", pid: "ab12", stat: "runs", source: "bet365", kind: "bookmaker", open: 16.5, line: 17.5, at: "2026-10-27T04:00:00Z", n: 1 };
  const fmv = { t: "fancy", match: "India vs NZ", start_utc: "2026-10-27T07:00:00Z", key: "match_runs", scope: "match", source: "bet365", kind: "bookmaker", open: 300.5, line: 310.5, at: "x", n: 2 };
  const doc = { moves: [mv, fmv], lines: [L(17.5, 1.9, 1.9, { books: [{ source: "bet365", kind: "bookmaker", over: 1.9, under: 1.9 }, { source: "smarkets", kind: "exchange", over: 1.9, under: 1.9 }] }), L(22.5, 2.4, 1.55)],
    fancy: [{ match: "India vs NZ", start_utc: "2026-10-27T07:00:00Z", fmt: "T20", key: "match_runs", scope: "match", line: 310.5, over: 1.9, under: 1.9, source: "bet365", kind: "bookmaker" }] };
  const out = withMoves(doc, NOW);
  assert.deepEqual(out.lines[0].books.map((b) => b.moved), [{ from: 16.5, to: 17.5, at: "2026-10-27T04:00:00Z", n: 1 }, undefined]);
  assert.equal(out.lines[1].books[0].moved, undefined); // the other line of the ladder is untouched
  assert.deepEqual(bookQuotes([out.lines[0]]).find((q) => q.source === "bet365").moved, { from: 16.5, to: 17.5, at: "2026-10-27T04:00:00Z", n: 1 });
  assert.equal(bookQuotes([out.lines[0]]).find((q) => q.source === "smarkets").moved, undefined);
  const fx = { a: "India", b: "NZ", fmt: "T20", start: "2026-10-27T07:00:00Z" };
  assert.equal(fancyFor(out, fx, "match_runs")[0].moved.from, 300.5);
  assert.equal(withMoves(doc, Date.parse("2026-10-27T07:30:00Z")).lines[0].books[0].moved, undefined); // started: not a pre-match move
  assert.equal(withMoves({ lines: doc.lines }, NOW).lines, doc.lines); // no moves, the same doc
  assert.equal(fixtureMoves(doc, fx, NOW).length, 2);
});

test("tickerMoves: moves still quoted on matches to come, one per market, newest first", () => {
  const b = (from, to, at, extra = {}) => ({ source: "bet365", kind: "bookmaker", over: 1.9, under: 1.9, moved: { from, to, at, n: 1 }, ...extra });
  const doc = { lines: [
    L(17.5, 1.9, 1.9, { books: [b(16.5, 17.5, "2026-10-27T03:00:00Z"), b(15.5, 17.5, "2026-10-27T04:00:00Z")] }), // two books moved it: the later one
    L(20.5, 1.9, 1.9, { pid: "cd34", books: [b(21.5, 20.5, "2026-10-27T04:30:00Z")] }),
    L(10.5, 1.9, 1.9, { pid: "ef56", books: [b(21.5, 10.5, "2026-10-27T04:30:00Z")] }), // same run, bigger share of the old line
    L(9.5, 1.9, 1.9, { pid: "gone", start_utc: "2026-10-27T04:00:00Z", books: [b(8.5, 9.5, "2026-10-27T03:59:00Z")] }), // started
    L(9.5, 1.9, 1.9, { pid: "live", books: [b(8.5, 9.5, "2026-10-27T04:50:00Z", { live: true })] }),
    L(9.5, 1.9, 1.9, { pid: "still" }), // never moved
  ], fancy: [{ match: "India vs NZ", start_utc: "2026-10-27T07:00:00Z", fmt: "T20", key: "match_runs", scope: "match", line: 310.5, moved: { from: 300.5, to: 310.5, at: "2026-10-27T01:00:00Z" } }] };
  assert.deepEqual(tickerMoves(doc, NOW).map((m) => [m.pid || m.key, m.from, m.to]), [["ef56", 21.5, 10.5], ["cd34", 21.5, 20.5], ["ab12", 15.5, 17.5], ["match_runs", 300.5, 310.5]]);
  assert.equal(tickerMoves(doc, NOW, 2).length, 2);
  const pm = (extra) => ({ t: "line", match: "India vs NZ", start_utc: "2026-10-27T07:00:00Z", pid: "still", stat: "runs", source: "bet365", kind: "bookmaker", line: 9.5, open: 1.67, price: 1.9, at: "2026-10-27T04:40:00Z", ...extra });
  const priced = (...price_moves) => tickerMoves({ lines: doc.lines, price_moves }, NOW).filter((m) => m.what === "price").map((m) => [m.pid, m.line, m.from, m.to]);
  assert.deepEqual(priced(pm()), [["still", 9.5, 1.67, 1.9]]);
  assert.deepEqual(priced(pm({ open: 1.87 })), []); // 53.5% to 52.6%: under the step
  assert.deepEqual(priced(pm({ price: 2.1 })), []); // no longer what the book quotes
  assert.deepEqual(priced(pm({ pid: "ab12", line: 17.5 })), []); // its line moved: that is the entry
  assert.deepEqual(tickerMoves(null, NOW), []);
});

test("ODI numeric run sessions stay distinct from totals, conditional per side, and within their fixture", async () => {
  const { teamFancyKeys, marketRow } = await import("@cricket/engine/fancy-edge.js");
  const start_utc = "2026-12-13T08:30:00Z", fx = { a: "India", b: "Sri Lanka", fmt: "ODI", startMs: Date.parse(start_utc) };
  const base = { home: fx.a, away: fx.b, start_utc, fmt: "ODI", scope: "team", team: "India", bat_first: true, source: "FairWin247 Fancy", over: 2 };
  const d = { fancy: [
    { ...base, key: "team_total_runs", line: 120.5 }, // old serialized archive, counted session lost
    { ...base, key: "team_total_runs", line: 340.5, source: "Unrelated sportsbook", bat_first: false },
    { ...base, key: "overs_20", line: 120.5 },
    { ...base, key: "overs_20", line: 94.5, team: "Sri Lanka" },
    { ...base, key: "overs_25", line: 171.5 },
    { ...base, key: "overs_30", line: 191.5 },
    { ...base, key: "overs_50", line: 343.5 },
    { ...base, key: "overs_40", line: 240.5, start_utc: "2026-12-16T08:30:00Z" },
  ] };
  assert.deepEqual(teamFancyKeys(d, fx).filter(([k]) => /^overs_(?:20|25|30|40|50)/.test(k)),
    [["overs_20_bf", "20 overs"], ["overs_25_bf", "25 overs"], ["overs_30_bf", "30 overs"], ["overs_50_bf", "50 overs"]]);
  assert.deepEqual(fancyFor(d, fx, "team_total_runs_bf", "India"), []);
  assert.deepEqual(fancyFor(d, fx, "team_total_runs", "India").map(x => x.line), [340.5]);
  assert.deepEqual(fancyFor(d, fx, "overs_20_bf", "Sri Lanka").map(x => x.line), [94.5]);
  assert.deepEqual(fancyFor(d, fx, "overs_50_bf", "India").map(x => x.line), [343.5]);
  const unscored = marketRow({ store: {}, doc: d, fxInfo: fx, ms: [], scope: 0, teamName: "India", key: "overs_25_bf" });
  assert.deepEqual([unscored.line, unscored.played, unscored.edge, unscored.chance], [171.5, 0, null, null]);
});
