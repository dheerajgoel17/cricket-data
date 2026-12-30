import test from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { booksOf, groupByChip, entriesBefore, historyOf, historyRecord, isLiveLine, lineKey, matchChipId, liveThresholdKey, nbFit, patchHotQuotes, prematchLines, propQuoteRows, quoteHistory, rowLineKey, scoreLine, seedRow, unindexedLiveProps, withPropQuotes } from "@cricket/engine/hot-rows.js";
import { buildDoc, wantedLines } from "../scripts/hot-rows.mjs";
import { fixtureDir, loadFixture } from "./helpers.mjs";
import { modelSide } from "@cricket/engine/props-view.js";
import { gameOfMatch } from "@cricket/engine/windows.js";
import { Store } from "@cricket/engine/store.js";
import { collectOverview, fancyInputs } from "@cricket/engine/fancy-edge.js";

const NOW = Date.parse("2026-11-03T05:00:00Z");
const KOHLI = "3e808d3b";
const line = (o = {}) => ({ pid: KOHLI, stat: "runs", fmt: "T20", line: 20.5, match: "Alpha vs Beta", competition: "T20I", team: "Alpha", start_utc: "2026-11-03T09:00:00Z", books: [{ source: "bet365", kind: "bookmaker", over: 1.85, under: 1.95 }], ...o });
const FIXTURE = { id: "2026-11-03-alpha-v-beta", a: "Alpha", b: "Beta", start: "2026-11-03T09:00Z", fmt: "T20", venue: "Test Ground, Town" };

async function dataDir(lines) {
  const dir = await mkdtemp(join(tmpdir(), "hot-rows-"));
  await cp(join(fixtureDir, "data"), join(dir, "data"), { recursive: true });
  await writeFile(join(dir, "data", "fixtures.json"), JSON.stringify([FIXTURE]));
  await writeFile(join(dir, "book_lines.json"), JSON.stringify({ generated_at_utc: "2026-11-03T04:50:00Z", lines }));
  return { data: join(dir, "data"), lines: join(dir, "book_lines.json") };
}

test("nbFit copies pipeline expected / model_prob and omits both when the model did not fit", () => {
  assert.deepEqual(nbFit({ expected: 22.4, model_prob: 0.41 }), { expected: 22.4, model_prob: 0.41 });
  assert.deepEqual(nbFit({}), {});
  assert.deepEqual(nbFit({ expected: null, model_prob: undefined }), {});
});

test("a book line's NB expected and model_prob are copied onto the scored row and omitted when missing", async () => {
  const { store, rz } = await loadFixture();
  const fitted = line({ expected: 22.4, model_prob: 0.41 }), byChip = groupByChip([fitted]), year = "2026";
  await store.shard(store.shardOf(store.P.id.indexOf(KOHLI)));
  const row = await scoreLine({ store, rz, l: fitted, byChip, fixtures: [FIXTURE], now: NOW, year });
  assert.equal(row.expected, 22.4);
  assert.equal(row.model_prob, 0.41);
  const rec = historyRecord(row);
  assert.equal("expected" in rec, false, "published history is still history-only");
  const seeded = seedRow({ store, l: fitted, b: booksOf(fitted, byChip, NOW), rec });
  assert.equal(seeded.expected, 22.4);
  const plain = await scoreLine({ store, rz, l: line(), byChip: groupByChip([line()]), fixtures: [FIXTURE], now: NOW, year });
  assert.equal("expected" in plain, false);
  assert.equal("model_prob" in plain, false);
});

test("the published history, read back with the line's own books, is the row scored from scratch", async () => {
  const { store, rz } = await loadFixture();
  const l = line(), byChip = groupByChip([l]), year = "2026";
  await store.shard(store.shardOf(store.P.id.indexOf(KOHLI)));
  const row = await scoreLine({ store, rz, l, byChip, fixtures: [FIXTURE], now: NOW, year });
  assert.ok(row && row.l10.played > 0, "the fixture player has games");
  assert.equal(row.venue, "Test Ground, Town");
  const rec = JSON.parse(JSON.stringify(historyRecord(row)));
  const b = booksOf(l, byChip, NOW);
  assert.deepEqual(seedRow({ store, l, b, rec }), row);
  assert.deepEqual(seedRow({ store: null, l, b, rec }), row, "without the player's data, from the record alone");
});

test("a seed is not used when the books' main line moved, when it is for another player, or when there is none", async () => {
  const { store, rz } = await loadFixture();
  const l = line(), byChip = groupByChip([l]);
  await store.shard(store.shardOf(store.P.id.indexOf(KOHLI)));
  const rec = historyRecord(await scoreLine({ store, rz, l, byChip, fixtures: [FIXTURE], now: NOW, year: "2026" }));
  const moved = line({ line: 25.5 });
  assert.equal(seedRow({ store, l: moved, b: booksOf(moved, groupByChip([moved]), NOW), rec }), null);
  assert.equal(seedRow({ store, l, b: booksOf(l, byChip, NOW), rec: { ...rec, idx: rec.idx + 1 } }), null);
  assert.equal(seedRow({ store, l, b: booksOf(l, byChip, NOW), rec: undefined }), null);
});

test("a live line is a row of its own and is not published", () => {
  const live = line({ books: [{ source: "bet365", kind: "bookmaker", over: 1.9, under: 1.9, live: true }] });
  assert.equal(isLiveLine(live), true);
  assert.notEqual(lineKey(live), lineKey(line()));
  assert.match(lineKey(line()), /\|$/);
  assert.deepEqual(wantedLines([line(), live], NOW).map(lineKey), [lineKey(line())]);
  // a Test is one chip whatever day it is priced for; a limited-overs line groups by UTC date
  assert.equal(matchChipId("A vs B", "2026-11-03T09:00:00Z", "Test"), matchChipId("A vs B", "2026-11-04T09:00:00Z", "Test"));
  assert.notEqual(matchChipId("A vs B", "2026-11-03T09:00:00Z", "T20"), matchChipId("A vs B", "2026-11-04T09:00:00Z", "T20"));
});

test("live poll helpers: prematch filter, missing live rows, quote patch without rescoring history", () => {
  const pre = line(), live = line({ books: [{ source: "bet365", kind: "bookmaker", over: 1.9, under: 1.9, live: true, opened: 20.5 }] });
  const moved = line({ line: 22.5, books: [{ source: "bet365", kind: "bookmaker", over: 2.1, under: 1.7, live: true, opened: 20.5 }] });
  assert.deepEqual(prematchLines([pre, live]).map(lineKey), [lineKey(pre)]);
  const scored = [{ pid: KOHLI, stat: "runs", fmt: "T20", match: "Alpha vs Beta", start: "2026-11-03T09:00:00Z", inn: 0, line: 20.5, over: 1.9, under: 1.9, quotes: [{ source: "bet365", over: 1.9, under: 1.9, live: true }], l10: { hit: 4, played: 10 }, prior: 0.5 }];
  assert.equal(rowLineKey(scored[0]), lineKey(live));
  const repriced = { ...live, books: [{ ...live.books[0], over: 2.1 }] };
  assert.deepEqual(liveThresholdKey([live], NOW), liveThresholdKey([repriced], NOW));
  assert.notDeepEqual(liveThresholdKey([live], NOW), liveThresholdKey([moved], NOW));
  const patched = patchHotQuotes(scored, [pre, repriced], NOW);
  assert.equal(patched[0].line, 20.5);
  assert.equal(patched[0].over, 2.1);
  assert.equal(patched[0].l10.hit, 4);
  assert.deepEqual(patchHotQuotes(scored, [pre, moved], NOW), []);
  assert.deepEqual(patchHotQuotes(scored, [pre], NOW), []);
  assert.deepEqual(patchHotQuotes(scored, [], NOW), []);
});

test("wantedLines keeps priced pre-match lines inside the window and nothing else", () => {
  const keep = line(), old = line({ pid: "x1", start_utc: "2026-10-30T09:00:00Z" }), far = line({ pid: "x2", start_utc: "2026-11-20T09:00:00Z" }), bare = line({ pid: "x3", books: [] });
  assert.deepEqual(wantedLines([keep, old, far, bare], NOW), [keep]);
});

test("the script writes the history of each priced line under its key, and fails on an empty build", async () => {
  const { data, lines } = await dataDir([line(), line({ line: 25.5 }), line({ stat: "fours", line: 1.5 }), line({ pid: "unknown0", stat: "runs" })]);
  const doc = await buildDoc({ dataDir: data, linesPath: lines, now: NOW });
  assert.equal(doc.v, 1);
  assert.equal(doc.generated_at_utc, "2026-11-03T05:00:00Z");
  assert.equal(doc.lines_generated_at_utc, "2026-11-03T04:50:00Z");
  assert.equal(doc.build, "2026-11-03T07:21Z");
  assert.ok(doc.rows[lineKey(line())], "the runs line is there");
  assert.ok(!doc.rows[lineKey(line({ pid: "unknown0" }))], "a player not in the data has no row");
  assert.equal(doc.scored, Object.keys(doc.rows).length);
  assert.equal(doc.scored + doc.skipped, doc.lines);
  assert.equal(doc.lines, 3, "two lines of one player and stat are one key, one row");
  assert.equal(JSON.parse(JSON.stringify(doc.rows)) && Object.values(JSON.parse(JSON.stringify(doc.rows))).every((r) => ["idx", "name", "line", "prior", "opp", "venue", "l5", "l10", "season", "h2h", "ven", "last", "max"].every((f) => f in r)), true, "every row keeps the fields the guard asks for once written as JSON");
  assert.deepEqual(Object.keys(doc.rows[lineKey(line())]).sort(), ["h2h", "idx", "l10", "l5", "last", "line", "max", "name", "opp", "prior", "season", "settled", "ven", "venue"].sort());
  await writeFile(join(data, "fixtures.json"), "[]");
  await assert.rejects(buildDoc({ dataDir: data, linesPath: lines, now: NOW }), /no fixtures/);
  assert.match(await readFile(lines, "utf8"), /Alpha vs Beta/);
});

test("a compact home sample reproduces scores after the odds change", async () => {
  const { store } = await loadFixture();
  const f = { ...FIXTURE, a_ix: store.teams.findIndex((t) => t.n === FIXTURE.a), b_ix: store.teams.findIndex((t) => t.n === FIXTURE.b) };
  const { data, lines } = await dataDir([line()]);
  await writeFile(join(data, "fixtures.json"), JSON.stringify([f]));
  const original = { lines: [], fancy: [{ match: "Alpha vs Beta", start_utc: line().start_utc, fmt: "T20", key: "match_sixes", scope: "match", line: 4.5, over: 1.8, under: 2.1, source: "bet365" }] };
  await writeFile(join(data, "lines.json"), JSON.stringify(original));
  const fancyOut = join(data, "home-fancy.json");
  await buildDoc({ dataDir: data, linesPath: lines, fancyOut, now: NOW });
  const packed = JSON.parse(await readFile(fancyOut, "utf8"));
  const card = packed.cards[f.id];
  const compact = new Store(store.meta, store.index, packed.matches, store.get);
  const fxInfo = { a: f.a, b: f.b, fmt: f.fmt, startMs: Date.parse(f.start) };
  const doc = { ...original, fancy: [{ ...original.fancy[0], over: 1.95 }] };
  const full = collectOverview({ store, doc, fxInfo, ...fancyInputs(store, f) });
  assert.ok(full.length, "fixture has a priced overview");
  assert.deepEqual(collectOverview({ store: compact, doc, fxInfo, ms: card.ms, ground: card.ground, teams: [[f.a, f.a_ix], [f.b, f.b_ix]] }), full);
});

test("live batter totals retain both distinct thresholds, including a suspended under-only quote", async () => {
  const { store, rz } = await loadFixture();
  const upper = line({ stat: "boundaries", line: 10.5, books: [{ source: "Book", over: 2, under: null, live: true }] });
  const lower = line({ stat: "boundaries", line: 9.5, books: [{ source: "Book", over: null, under: 2, live: true, held: true }] });
  const lines = [upper, lower], byChip = groupByChip(lines);
  const rows = await Promise.all(lines.map((l) => scoreLine({ store, rz, l, byChip, fixtures: [FIXTURE], now: NOW, year: "2026" })));
  assert.deepEqual(rows.map((r) => [r.pid, r.line, r.over, r.under, r.quotes[0].live, !!r.quotes[0].held]), [
    [KOHLI, 10.5, 2, 0, true, false], [KOHLI, 9.5, 0, 2, true, true],
  ]);
  assert.equal(modelSide(rows[1].l10, rows[1].prior, rows[1].over, rows[1].under).side, "under");
  assert.deepEqual(patchHotQuotes(rows, [upper, { ...lower, books: [{ ...lower.books[0], under: 1.91 }] }], NOW).map((r) => r.under), [0, 1.91]);
  assert.ok(rows.every((r) => r.last.some(({ v }) => v != null)), "history uses actual boundary counts");
});

test("quoted-only players use player identities and saved grades with missing history", async () => {
  const { store } = await loadFixture();
  const [known, unknown] = propQuoteRows([
    { player: "V Kohli", stat: "caught", outcomes: [{ label: "Yes", price: 1.8 }, { label: "No", price: 2 }], book: "Book" },
    { player: "Unknown Player", stat: "balls", line: 24.5, over: 1.9, result: 28, verdict: "over", book: "Book" },
  ], FIXTURE, store, (name) => name === "V Kohli" ? { pid: KOHLI, team: "Alpha" } : null);
  assert.equal(known.idx, store.P.id.indexOf(KOHLI));
  assert.deepEqual([known.team, known.over, known.under, known.l10.played], ["Alpha", 1.8, 2, 0]);
  assert.deepEqual([unknown.idx, unknown.name, unknown.stored, unknown.quotes[0].live], [-1, "Unknown Player", 28, true]);
  const [firstQuote] = unindexedLiveProps({ lines: [line({ pid: "missing", player: "New Player", books: [{ source: "Book", under: 1.9, live: true }] })] }, FIXTURE, store);
  const [pending] = propQuoteRows([firstQuote], FIXTURE, store);
  assert.deepEqual([pending.idx, pending.name, pending.under, pending.quotes[0].live], [-1, "New Player", 1.9, true]);
});

test("a batter's saved quotes are one row: the number it opened at, and it replaces the snapshot's row at another number", () => {
  const q = (book, line, at) => ({ player: "A Batter", stat: "runs", book, line, at, over: 1.84, under: 1.84 });
  const rows = propQuoteRows([q("early", 28.5, "2026-12-07T03:34:00Z"), q("late", 92.5, "2026-12-07T05:12:00Z")], { a: "A", b: "B", start: "2026-12-07T03:15:00Z", fmt: "ODI" }, null);
  assert.deepEqual(rows.map((r) => [r.line, r.quotes.map((x) => x.source)]), [[28.5, ["early"]]]);
  const live = { name: rows[0].name, stat: "runs", line: 90.5, inn: 0, quotes: [{ live: true }] };
  const before = { name: rows[0].name, stat: "runs", line: 22.5, inn: 0, quotes: [{}] };
  assert.deepEqual(withPropQuotes([live, before], rows).map((r) => r.line), [22.5, 28.5]);
});

// the player's T20 games in the test data: 30 each time, on 2024-01-10/11/12, 02-13/14/15, 03-16/17/18, 04-19 and 06-01
test("a priced row's record stops before its own match: the result is shown, never counted", () => {
  const games = [["2026-12-20", 40, "Beta"], ["2026-12-28", 10, "Beta"], ["2026-12-29", 33, "Gamma"], ["2026-12-29", 27, "Beta"], ["2027-01-02", 50, "Gamma"]].map(([date, value, opp]) => ({ date, value, opp }));
  const at = (startUtc, now) => entriesBefore(games, startUtc, "Beta", Date.parse(now)).map((e) => e.value);
  const later = "2027-02-01T00:00Z";
  // over: 40, 10 and the earlier game of that day stand; neither this match's 27 nor a later game
  assert.deepEqual(at("2026-12-29T14:00Z", later), [40, 10, 33]);
  const row = historyOf({ entries: games, line: 26.5, opp: "Beta", venue: "", startUtc: "2026-12-29T14:00Z", year: "2026", now: Date.parse(later) });
  assert.deepEqual([row.l10.hits, row.l10.played, row.h2h.hits, row.h2h.played, row.settled], [2, 3, 1, 2, 27]);
  assert.deepEqual(at("2026-12-29T14:00Z", "2026-12-29T13:00Z"), [40, 10, 33, 27, 50]); // not started: nothing is this match
  assert.deepEqual(at("2026-12-29T14:00Z", "2026-12-29T15:00Z"), [40, 10, 33]); // just in the data: already left out
  // a ground behind UTC dates the game the 29th for a start on the 30th: taken as this match's once it is over, not while it is on
  assert.deepEqual(at("2026-12-30T00:30Z", later), [40, 10, 33]);
  assert.deepEqual(at("2026-12-30T00:30Z", "2026-12-30T01:30Z"), [40, 10, 33, 27]);
  // the side spelled another way: once over, the whole day of the start goes
  assert.deepEqual(entriesBefore(games, "2026-12-29T14:00Z", "Other", Date.parse(later)).map((e) => e.value), [40, 10]);
});

test("a finished match's saved quote rows take the player's record from before that match only", async () => {
  const { store, rz } = await loadFixture();
  const quote = { player: "V Kohli", stat: "runs", line: 20.5, over: 1.9, under: 1.9, result: 30, verdict: "over", book: "Book" };
  const past = async (start, extra = {}) => {
    const rows = propQuoteRows([quote], { ...FIXTURE, start, ...extra }, store, () => ({ pid: KOHLI, team: "Beta" })); // the test data names the side played "Alpha"
    return (await quoteHistory({ store, rz, rows, year: "2024" }))[0];
  };
  const own = await past("2024-03-17T14:00Z"); // the game of 03-17 is this match: the seven before it count, neither it nor later ones
  assert.deepEqual([own.l10.played, own.l10.hits, own.l5.played, own.season.played, own.last.length, own.venue], [7, 7, 5, 7, 7, "Test Ground, Town"]);
  assert.equal("settled" in own, false);
  assert.equal((await past("2024-04-18T22:00Z")).l10.played, 9); // a ground ahead dates it the 19th
  assert.equal((await past("2024-03-19T00:30Z")).l10.played, 8); // a ground behind still has the 18th
  assert.equal((await past("2024-05-01T10:00Z")).l10.played, 10); // the player sat this one out: everything before the day
  assert.equal(await past("2024-01-10T10:00Z"), null); // the first game has nothing before it
  assert.equal(await past("2024-03-17T14:00Z", { fmt: undefined }), null); // never a mix of formats
  assert.deepEqual(await quoteHistory({ store, rz, rows: propQuoteRows([{ ...quote, player: "Unknown Player" }], FIXTURE, store), year: "2024" }), [null]);
});

test("yesterday's game against the same side is not today's result", () => {
  const first = { date: "2026-12-12", value: 14 }, second = { date: "2026-12-13", value: 31 };
  assert.equal(gameOfMatch([first], "2026-12-13T16:00:00Z"), undefined);
  assert.equal(gameOfMatch([first], "2026-12-12T16:00:00Z"), first);
  assert.equal(gameOfMatch([first, second], "2026-12-12T16:00:00Z"), first); // both in the data: each match takes its own
  assert.equal(gameOfMatch([first, second], "2026-12-13T16:00:00Z"), second);
  // a ground on another day than UTC
  assert.equal(gameOfMatch([second], "2026-12-12T21:00:00Z"), second); // New Zealand, already the 13th there
  assert.equal(gameOfMatch([first], "2026-12-13T00:30:00Z"), first); // the West Indies, still the 12th there
  assert.equal(gameOfMatch([second], "2026-12-12T09:00:00Z"), undefined);
  assert.equal(gameOfMatch([first], ""), undefined);
  assert.equal(historyOf({ entries: [{ ...first, opp: "Bangladesh" }], line: 24.5, opp: "Bangladesh", venue: "", startUtc: "2026-12-13T16:00:00Z", year: "2026" }).settled, undefined);
});

test("a match's own page reads a line older than the home keeps it", () => {
  const old = line({ start_utc: "2026-11-02T04:00:00Z" }), byChip = groupByChip([old]); // 25 h before NOW
  assert.equal(booksOf(old, byChip, NOW), null);
  assert.equal(booksOf(old, byChip, NOW, Infinity).main.line, 20.5);
});
