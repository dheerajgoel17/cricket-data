import test from "node:test";
import assert from "node:assert/strict";
import { collapseLines, liveMerge, mainLine, marketId } from "../packages/engine/inplay-lines.js";
import { stepTrail, trailPoints } from "../packages/engine/inplay-trail.js";
import { createTrailer } from "../scripts/inplay-trail.mjs";

const SIDES = ["Pakistan U19", "England U19"];
const ou = (market, line, over, under, book) => ({ kind: "ou", market, line, over, under, book });

test("a market is the same whatever its line, book or wording", () => {
  assert.equal(marketId(ou("England U19 45 Over Runs", 206.5, 1.9, 1.9, "A"), SIDES), marketId(ou("England U19 45 Over Runs", 207.5, 1.9, 1.9, "B"), SIDES));
  assert.equal(marketId(ou("England U19 Runs at Fall of 2nd Wicket", 64.5), SIDES), marketId(ou("England U19 Runs at Fall of Wicket 2", 65.5), SIDES));
  assert.equal(marketId(ou("England U19 Only 6th Wkt Boundaries", 6.5), SIDES), marketId(ou("England U19 6th wkt Pship Boundaries", 7.5), SIDES));
  assert.notEqual(marketId(ou("England U19 10 Over Runs", 32.5), SIDES), marketId(ou("Pakistan U19 10 Over Runs", 32.5), SIDES));
});

test("a session quoted at two lines is one row at the line nearest evens, with every book there", () => {
  const out = collapseLines([ou("England U19 45 Over Runs", 206.5, 1.6, 2.3, "A"), ou("England U19 45 Over Runs", 207.5, 1.85, 1.95, "A"), ou("England U19 45 Over Runs", 207.5, 1.9, 1.9, "B")], SIDES);
  assert.equal(out.length, 1);
  assert.deepEqual([out[0].line, out[0].over, out[0].under, out[0].books.length], [207.5, 1.9, 1.95, 2]);
});

test("the line already shown is kept while another is only slightly nearer evens", () => {
  const quotes = [{ line: 206.5, over: 1.85, under: 1.95 }, { line: 207.5, over: 1.9, under: 1.9 }];
  assert.equal(mainLine(quotes), 207.5);
  assert.equal(mainLine(quotes, 206.5), 206.5);
});

test("the history gets a point only when the line moves, and not for a held quote", () => {
  const match = (line, held) => ({ home: SIDES[0], away: SIDES[1], lines: [{ ...ou("England U19 10 Over Runs", line, 1.9, 1.9, "A"), ...(held ? { held: true } : {}) }] });
  let markets = {};
  for (const [i, [line, held]] of [[32.5], [32.5], [33.5], [99.5, true]].entries()) markets = stepTrail(markets, match(line, held), (100 + i) * 1000).markets;
  assert.deepEqual(trailPoints({ markets }, { id: marketId(match(1).lines[0], SIDES) }), [{ t: 100000, y: 32.5 }, { t: 102000, y: 33.5 }]);
});

test("a move keeps the book's price and the score then", () => {
  const match = { home: SIDES[0], away: SIDES[1], lines: [ou("England U19 10 Over Runs", 32.5, 1.85, 1.95, "A")] };
  const live = { matches: [{ status: "live", teams: [{ name: SIDES[0] }, { name: SIDES[1], batting: true }], innings: [{ n: 1, team: SIDES[1], runs: 45, wkts: 2, overs: 6.3 }] }] };
  const { markets } = stepTrail({}, match, 100000, live);
  const [m] = Object.values(markets);
  assert.deepEqual(m.points, [[100, 32.5, 1.85, 1.95, "45/2 (6.3)", "A"]]);
  assert.deepEqual([m.kind, m.market], ["ou", "England U19 10 Over Runs"]);
});

test("two spellings of a batter are one history", () => {
  const player = (name, line, book) => ({ kind: "player_runs", player: name, line, over: 1.9, under: 1.9, book });
  const { markets } = stepTrail({}, { home: SIDES[0], away: SIDES[1], lines: [player("Farhan Yousaf", 59.5, "A"), player("F Yousaf", 59.5, "B")] }, 100000);
  assert.deepEqual(Object.keys(markets), ["player|runs|farhan yousaf"]);
});

test("the writer saves moved matches only and stamps the chosen line", async () => {
  const saved = [], trail = createTrailer({ load: async () => [], save: async (rows) => saved.push(structuredClone(rows)) });
  const matches = [{ home: SIDES[0], away: SIDES[1], kickoff: "2026-12-07T04:00:00Z", lines: [ou("England U19 10 Over Runs", 32.5, 1.9, 1.9, "A")] }];
  const out = await trail(matches, "2026-12-07T05:00:00Z");
  await trail(matches, "2026-12-07T05:00:15Z");
  assert.equal(out[0].lines[0].main, true);
  assert.equal(saved.length, 1);
});

test("a batter quoted at several lines is one in-play row; pre-match rows are untouched", () => {
  const pre = { match: "Pakistan U19 vs England U19", start_utc: "2026-12-07T04:00:00Z", fmt: "ODI", pid: "p1", player: "A Khan", stat: "runs", line: 30.5, books: [{ source: "A", over: 1.9, under: 1.9 }] };
  const player = (line, over, under, book) => ({ kind: "player_runs", player: "A Khan", line, over, under, book });
  const inplay = { matches: [{ home: SIDES[0], away: SIDES[1], kickoff: "2026-12-07T04:00:00Z", lines: [player(42.5, 1.5, 2.6, "A"), player(47.5, 1.9, 1.9, "A"), player(52.5, 2.5, 1.5, "A")] }] };
  const out = liveMerge({ lines: [pre], fancy: [] }, inplay);
  assert.deepEqual(out.lines.map((l) => l.line), [30.5, 47.5]);
  assert.equal(out.lines[0], pre);
});

test("an exchange's Yes and No a run apart are one market, each keeping its number", () => {
  const out = collapseLines([ou("England U19 45 Over Runs", 207.5, 2, null, "A"), ou("England U19 45 Over Runs", 206.5, null, 2, "A")], SIDES);
  assert.deepEqual(out.map((l) => [l.line, l.underLine, l.over, l.under]), [[207.5, 206.5, 2, 2]]);
});

test("history fallback never takes the longest namesake's market", () => {
  const doc = { markets: {
    one: { player: "Alex Smith", stat: "runs", points: [[1, 20.5]] },
    two: { player: "Adam Smith", stat: "runs", points: [[1, 38.5], [2, 40.5]] },
  } };
  assert.deepEqual(trailPoints(doc, { id: "one", player: "A Smith", stat: "runs" }), [{ t: 1000, y: 20.5 }]);
  assert.deepEqual(trailPoints(doc, { player: "Alex Smith", stat: "runs" }), [{ t: 1000, y: 20.5 }]);
  assert.deepEqual(trailPoints(doc, { player: "A Smith", stat: "runs" }), []);
  assert.deepEqual(trailPoints(doc, { player: "Arthur Smith", stat: "runs" }), []);
});

test("one abbreviated quote cannot collapse two players in the same capture round", () => {
  const line = (player) => ({ kind: "player_runs", player, line: 20.5, over: 1.9, under: 1.9, book: "A" });
  const base = { home: SIDES[0], away: SIDES[1] };
  for (const names of [["A Smith", "Alex Smith", "Adam Smith"], ["Alex Smith", "A Smith", "Adam Smith"]]) {
    const { markets } = stepTrail({}, { ...base, lines: names.map(line) }, 100000);
    assert.equal(Object.keys(markets).length, 3);
  }
});
