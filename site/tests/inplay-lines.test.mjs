import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { FIRST_GRACE_MS, SKIP_MARKET, mergeMatches, parseInplayFeed, parseQuotes, stampFirst, inPlayFirst } from "@cricket/engine/inplay-lines.js";

// The shape the feed gave for a match that had started (probed from a workflow run): one quote per side per line.
const q = (group_name, label, handicap, odds_dec, extra = {}) => ({ group_name, label, line: handicap, side: label, handicap, odds_dec, ...extra });
const QUOTES = [
  q("M Rahim Innings Runs", "Over", "33.5", 1.8333333), q("M Rahim Innings Runs", "Under", "33.5", 1.8333333),
  q("M Rahim Innings Runs", "Over", "43.5", 2.6), q("M Rahim Innings Runs", "Under", "43.5", 1.45),
  q("Bangladesh 1st Inns Runs", "Over", "250.5", 1.9), q("Bangladesh 1st Inns Runs", "Under", "250.5", 1.8),
  q("Bangladesh 1st Inns Runs", "Over", "250.5", 1.95), // a second listing of the same line: the better price wins
  q("M Rahim Milestones", "50+", null, 2.1), // not read
  q("Runs in First 20 Overs", "Under", "68.5", 1.83), // not read
  q("Method of Dismissal 6-Way", "Caught", null, 2),
  q("Towhid Hridoy Innings Runs", "Under", "37.5", 1.8333), // one side only: kept, the other is null
];

test("a market line is one row with the best price each side; the other markets come as over/under lines or picks", () => {
  const rows = parseQuotes(QUOTES);
  assert.deepEqual(rows.map((r) => [r.kind, r.player || r.team || r.market, r.line ?? null, r.over ?? null, r.under ?? null]), [
    ["team_runs", "Bangladesh", 250.5, 1.95, 1.8],
    ["player_runs", "M Rahim", 33.5, 1.833, 1.833],
    ["player_runs", "M Rahim", 43.5, 2.6, 1.45],
    ["player_runs", "Towhid Hridoy", 37.5, null, 1.833],
    ["ou", "Runs in First 20 Overs", 68.5, null, 1.83],
    ["pick", "M Rahim Milestones", null, null, null],
    ["pick", "Method of Dismissal 6-Way", null, null, null],
  ]);
  assert.equal(rows.find((r) => r.kind === "team_runs").inn, 1);
  assert.deepEqual(rows.find((r) => r.market === "M Rahim Milestones").outcomes, [{ label: "50+", price: 2.1 }]);
});

test("a pick keeps its outcomes with the best price each and the sub-label, at most twelve of them", () => {
  const rows = parseQuotes([
    { group_name: "To Score Most Runs", label: "A", odds_dec: 2 }, { group_name: "To Score Most Runs", label: "A", odds_dec: 2.2 }, { group_name: "To Score Most Runs", label: "B", n2: "Pakistan", odds_dec: 3 },
    ...Array.from({ length: 20 }, (_, i) => ({ group_name: "Many", label: `p${i}`, odds_dec: 5 })),
  ]);
  assert.deepEqual(rows.find((r) => r.market === "To Score Most Runs").outcomes, [{ label: "A", price: 2.2 }, { label: "B", price: 3, sub: "Pakistan" }]);
  assert.equal(rows.find((r) => r.market === "Many").outcomes.length, 12);
});

test("a price is decimal above 1 and rounds to three places; a quote with no price or no name is ignored", () => {
  assert.equal(parseQuotes([q("A Innings Runs", "Over", "10.5", 1.8333333333)])[0].over, 1.833);
  assert.equal(parseQuotes([q("A Innings Runs", "Over", "10.5", 1)]).length, 0); // 1.00 is no price
  assert.equal(parseQuotes([q("", "Over", "10.5", 2)]).length, 0);
  assert.equal(parseQuotes([{ group_name: "A Innings Runs", side: "Over", handicap: "x", odds_dec: 2 }]).length, 0); // no line and no label
  assert.deepEqual(parseQuotes([q("A Innings Runs", "Over", null, 2)]).map((r) => r.kind), ["pick"]); // no line: it is a pick
});

test("only matches that have started are kept, and one with no line at all is dropped", () => {
  const doc = { matches: [
    { home: "Bangladesh", away: "West Indies", league: "2nd Test", in_play: true, kickoff_utc: "2026-11-05T03:30:00Z", quotes: QUOTES },
    { home: "India", away: "Australia", in_play: false, quotes: QUOTES },
    { home: "Pakistan", away: "Sri Lanka", in_play: true, quotes: [] },
  ] };
  const ms = parseInplayFeed(doc);
  assert.equal(ms.length, 1);
  assert.deepEqual([ms[0].home, ms[0].away, ms[0].kickoff], ["Bangladesh", "West Indies", "2026-11-05T03:30:00Z"]);
  assert.deepEqual(parseInplayFeed(null), []);
});

test("match winner style markets are not kept, whichever book lists them", () => {
  assert.ok(["Match Winner (Incl. Draw)", "Match Odds", "Draw No Bet - Match Odds", "Double Chance", "2-Way Match Betting", "Team to Lead after 1st Innings"].every((n) => SKIP_MARKET.test(n)));
  assert.equal(parseQuotes([q("Match Winner (Incl. Draw)", "Bangladesh", null, 51), q("Double Chance", "Draw or Bangladesh", null, 3)]).length, 0);
  assert.equal(parseQuotes([q("Next Batter Out", "A", null, 3)]).length, 1);
});

test("two fixtures between the same sides keep separate in-play quotes", () => {
  const match = { home: "Pakistan U19", away: "England U19",
    lines: [{ kind: "ou", market: "Pakistan U19 20 Over Runs", line: 100.5, over: 1.9 }] };
  const today = { ...match, kickoff: "2026-12-05T04:00:00Z" };
  const later = { ...match, kickoff: "2026-12-07T04:00:00Z" };
  assert.deepEqual(mergeMatches([today, later]).map((m) => m.kickoff), [today.kickoff, later.kickoff]);
});

test("the readers' matches are one list: a match once, its lines joined, the same line from the same book kept once", () => {
  const a = [{ home: "Bangladesh", away: "West Indies", league: "", kickoff: null, lines: [{ kind: "team_runs", team: "Bangladesh", inn: 1, line: 250.5, over: 1.9, under: 1.8 }] }];
  const b = [{ home: "West Indies", away: "Bangladesh", league: "2nd Test", kickoff: "2026-11-05T03:30:00Z", lines: [
    { kind: "team_runs", team: "Bangladesh", inn: 1, line: 250.5, over: 1.9, under: 1.8, book: "BookK" },
    { kind: "team_runs", team: "Bangladesh", inn: 1, line: 250.5, over: 1.9, under: 1.8, book: "BookK" },
    { kind: "pick", market: "Next Batter Out", outcomes: [], book: "BookK" },
  ] }, { home: "", away: "", lines: [] }];
  const m = mergeMatches(a, b);
  assert.equal(m.length, 1);
  assert.equal(m[0].league, "2nd Test");
  assert.equal(m[0].lines.length, 3); // the feed's own, BookK's innings line once, its pick
  assert.deepEqual(mergeMatches([], undefined), []);
});

test("the route serves the Supabase row while it is fresh, an empty list when it is stale or there is none, and reads once per window", async () => {
  let hits = 0, row = null;
  const server = createServer((req, res) => { hits++; assert.equal(req.headers.apikey, "anon-key"); assert.match(req.url, /^\/rest\/v1\/inplay_lines\?select=as_of,body&id=eq\.1$/); res.setHeader("content-type", "application/json"); res.end(JSON.stringify(row ? [row] : [])); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { default: handler, fromRow, snapshot, STALE_MS } = await import("../api/inplay.js");
  const call = async (method = "GET") => { let out; await handler({ method }, { setHeader() {}, status(c) { return { json(b) { out = { c, b }; } }; } }); return out; };
  const wrapKey = process.env.DATA_WRAP_KEY; // CI sets one; the route wraps its body with it, and this test reads the plain body
  delete process.env.DATA_WRAP_KEY;
  const saved = { u: process.env.SUPABASE_URL, k: process.env.SUPABASE_ANON_KEY };
  try {
    delete process.env.SUPABASE_URL; delete process.env.SUPABASE_ANON_KEY;
    assert.deepEqual((await call()).b.matches, []); // not configured: empty, not an error
    process.env.SUPABASE_URL = `http://127.0.0.1:${server.address().port}`; process.env.SUPABASE_ANON_KEY = "anon-key";
    const t0 = Date.now() + 600e6; // past the empty body's window
    row = { as_of: new Date(t0 - 10_000).toISOString(), body: { matches: [{ home: "Bangladesh", away: "West Indies", lines: [{ kind: "player_runs", player: "M Rahim", line: 33.5, over: 1.833, under: 1.833 }] }] } };
    const a = await snapshot(t0);
    assert.equal(a.matches.length, 1);
    assert.equal(a.matches[0].lines[0].line, 33.5);
    await snapshot(t0 + 5_000);
    assert.equal(hits, 1); // inside 15 s: no second request
    row = { as_of: new Date(t0 - STALE_MS - 1000).toISOString(), body: { matches: a.matches } };
    assert.deepEqual((await snapshot(t0 + 20_000)).matches, []); // the writer stopped: an old price is not shown
    assert.equal(hits, 2);
    assert.deepEqual(fromRow(null).matches, []);
    assert.deepEqual(fromRow({ as_of: "not a date", body: { matches: [{}] } }).matches, []);
    assert.deepEqual(fromRow({ as_of: new Date().toISOString(), body: {} }).matches, []);
    const r = await call();
    assert.equal(r.c, 200);
    assert.equal(r.b.source, "inplay");
    assert.equal((await call("POST")).c, 405);
  } finally {
    server.close();
    for (const [k, v] of [["SUPABASE_URL", saved.u], ["SUPABASE_ANON_KEY", saved.k], ["DATA_WRAP_KEY", wrapKey]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});

// ---- folding the live lines into the lines data the tables read
import { keepLiveOu, liveMerge, milestoneRows, parseLiveOu } from "@cricket/engine/inplay-lines.js";

const prematch = () => ({
  generated_at_utc: "2026-11-09T05:00:00Z",
  lines: [
    { pid: "p-rahim", player: "Mushfiqur Rahim", team: "Bangladesh", fmt: "Test", stat: "runs", line: 25.5, match: "Bangladesh vs West Indies", competition: "2nd Test", start_utc: "2026-11-05T03:00:00Z", books: [{ source: "bet365", kind: "bookmaker", over: 1.8, under: 1.9 }, { source: "Dafabet", kind: "bookmaker", over: 1.85, under: 1.85 }] },
    { pid: "p-rahim", player: "Mushfiqur Rahim", team: "Bangladesh", fmt: "Test", stat: "fours", line: 2.5, match: "Bangladesh vs West Indies", competition: "2nd Test", start_utc: "2026-11-05T03:00:00Z", books: [{ source: "bet365", kind: "bookmaker", over: 1.8, under: 1.9 }] },
    { pid: "p-other", player: "Other", team: "India", fmt: "T20", stat: "runs", line: 10.5, match: "India vs Australia", competition: "T20", start_utc: "2026-11-09T10:00:00Z", books: [] },
  ],
  fancy: [
    { match: "Bangladesh vs West Indies", home: "Bangladesh", away: "West Indies", start_utc: "2026-11-05T03:00:00Z", fmt: "Test", competition: "2nd Test", key: "team_total_runs", scope: "team", team: "Bangladesh", inn: 1, line: 200.5, over: 1.9, under: 1.9, source: "bet365", kind: "bookmaker" },
    { match: "Bangladesh vs West Indies", home: "Bangladesh", away: "West Indies", start_utc: "2026-11-05T03:00:00Z", fmt: "Test", competition: "2nd Test", key: "team_total_runs", scope: "team", team: "West Indies", inn: 1, line: 300.5, over: 1.9, under: 1.9, source: "bet365", kind: "bookmaker" },
  ],
});
const resolveRahim = (name) => (/rahim/i.test(name) ? { pid: "p-rahim", name: "Mushfiqur Rahim", team: "Bangladesh" } : null);
const inplayDoc = () => ({ matches: parseInplayFeed({ matches: [
  { home: "Bangladesh", away: "West Indies", in_play: true, quotes: [...QUOTES, q("Litton Das Innings Runs", "Over", "20.5", 1.9), q("Litton Das Innings Runs", "Under", "20.5", 1.9)] },
  { home: "Pakistan", away: "Sri Lanka", in_play: true, quotes: [q("Babar Innings Runs", "Over", "40.5", 1.9)] }, // never priced before the start: left out
] }) });

test("live player runs join the pre-match rows; dual team totals keep pre-match and add the live quote", () => {
  const out = liveMerge(prematch(), inplayDoc(), resolveRahim);
  const rahim = out.lines.filter((l) => l.pid === "p-rahim" && l.stat === "runs");
  assert.deepEqual(rahim.map((l) => [l.line, l.books[0].over, l.books[0].under, l.books[0].live, l.books.length, l.books[0].source]), [[25.5, 1.8, 1.9, undefined, 2, "bet365"], [33.5, 1.833, 1.833, true, 1, "bet365"], [49.5, 2.1, null, true, 1, "bet365"]]);
  assert.equal(rahim[0].match, "Bangladesh vs West Indies");
  assert.equal(rahim[0].start_utc, "2026-11-05T03:00:00Z");
  assert.equal(rahim[0].fmt, "Test");
  assert.equal(out.lines.filter((l) => l.stat === "fours").length, 1); // other stats untouched
  assert.equal(out.lines.filter((l) => l.pid === "p-other").length, 1); // other matches untouched
  const bd = out.fancy.filter((f) => f.team === "Bangladesh");
  // dual: frozen pre-match + live walked line (In-play tab is price-only; Pre-match settles)
  assert.deepEqual(bd.map((f) => [f.key, f.inn, f.line, f.over, f.under, f.live, f.source]), [
    ["team_total_runs", 1, 200.5, 1.9, 1.9, undefined, "bet365"],
    ["team_total_runs", 1, 250.5, 1.95, 1.8, true, "bet365"],
  ]);
  assert.equal(out.fancy.filter((f) => f.team === "West Indies").length, 1); // the other side's line stays
  assert.equal(out.fancy.find((f) => f.team === "West Indies").line, 300.5);
});

test("unlinked batters and session runs stay visible, and full dismissal markets are hidden", () => {
  const out = liveMerge(prematch(), inplayDoc(), resolveRahim);
  assert.equal(out.live.length, 1);
  assert.deepEqual([out.live[0].home, out.live[0].away, out.live[0].fmt], ["Bangladesh", "West Indies", "Test"]);
  const names = out.live[0].markets.map((x) => x.market);
  assert.ok(names.includes("Litton Das innings runs")); // not linked: shown as a row of its own
  assert.ok(names.includes("Runs in First 20 Overs"));
  assert.ok(!names.includes("Method of Dismissal 6-Way"));
  assert.ok(!names.includes("M Rahim Milestones")); // the milestone is in his props
  assert.equal(out.live[0].markets.find((x) => x.market === "Litton Das innings runs").line, 20.5);
  assert.ok(!out.live.some((m) => m.home === "Pakistan"));
});

test("with nothing live the data is returned as it is", () => {
  const doc = prematch();
  assert.equal(liveMerge(doc, { matches: [] }, resolveRahim), doc);
  assert.equal(liveMerge(doc, null, resolveRahim), doc);
  assert.equal(liveMerge(null, inplayDoc(), resolveRahim), null);
  // the resolver knows nobody: a batter the books priced before the start is still linked through those earlier lines (the same spelling), so nothing is half-linked
  const out = liveMerge(prematch(), inplayDoc(), () => null);
  assert.deepEqual(out.lines.filter((l) => l.stat === "runs" && l.pid === "p-rahim").map((l) => l.books[0].live), [undefined, true, true]);
  // a batter with no earlier line and no link goes to the live rows
  assert.ok(out.live[0].markets.some((x) => x.market === "Litton Das innings runs" && x.line === 20.5));
});

import { liveRows } from "@cricket/engine/inplay-lines.js";

test("a fixture's other live markets, either way round, and none for another match", () => {
  const out = liveMerge(prematch(), inplayDoc(), resolveRahim);
  assert.deepEqual(liveRows(out, { a: "West Indies", b: "Bangladesh" }).map((x) => x.market), ["Runs in First 20 Overs"]);
  assert.deepEqual(liveRows(out, { a: "India", b: "Australia" }), []);
  assert.deepEqual(liveRows(prematch(), { a: "West Indies", b: "Bangladesh" }), []);
  assert.deepEqual(liveRows(out, {}), []);
});

test("two books' lines for the same batter and line are one entry with both quotes, and a side total quoted at two lines is one market", () => {
  const doc = prematch();
  doc.lines = doc.lines.filter((l) => l.pid !== "p-rahim"); // no pre-match runs: live lines may show
  doc.fancy = doc.fancy.filter((f) => !(f.team === "Bangladesh" && f.key === "team_total_runs")); // no pre-match BD total
  const inplay = { matches: [{ home: "Bangladesh", away: "West Indies", lines: [
    { kind: "player_runs", player: "M Rahim", line: 33.5, over: 1.8, under: 1.9 },
    { kind: "player_runs", player: "M Rahim", line: 33.5, over: 1.85, under: 1.85, book: "BookK" },
    { kind: "team_runs", team: "Bangladesh", inn: 1, line: 250.5, over: 1.9, under: 1.8 },
    { kind: "team_runs", team: "Bangladesh", inn: 1, line: 255.5, over: 1.9, under: 1.8, book: "BookE" },
  ] }] };
  const out = liveMerge(doc, inplay, resolveRahim);
  const r = out.lines.filter((l) => l.pid === "p-rahim" && l.stat === "runs" && l.books.some((b) => b.live));
  assert.equal(r.length, 1);
  assert.deepEqual(r[0].books.map((b) => b.source), ["bet365", "BookK"]);
  assert.deepEqual(out.fancy.filter((f) => f.team === "Bangladesh" && f.live).map((f) => [f.source, f.line]), [["bet365", 250.5]]);
});

test("the match's 1st innings score takes the live line too while only one side has a 1st-innings line, and every live market names its book", () => {
  const doc = prematch();
  doc.fancy = doc.fancy.filter((f) => !(f.team === "Bangladesh" && f.key === "team_total_runs")); // no pre-match BD total so the live one can show
  doc.fancy.push({ match: "Bangladesh vs West Indies", home: "Bangladesh", away: "West Indies", start_utc: "2026-11-05T03:00:00Z", fmt: "Test", competition: "2nd Test", key: "first_innings_runs", scope: "match", team: null, line: 325.5, over: 1.83, under: 1.83, source: "bet365", kind: "bookmaker" });
  const one = { matches: [{ home: "Bangladesh", away: "West Indies", lines: [{ kind: "team_runs", team: "Bangladesh", inn: 1, line: 250.5, over: 1.9, under: 1.8 }, { kind: "ou", market: "Runs in First 20 Overs", line: 68.5, over: 1.9, under: 1.8, book: "BookK" }, { kind: "ou", market: "Other", line: 1.5, over: 1.9, under: 1.8 }] }] }; // "Other" cannot be scored and is listed all the same, under the feed's book
  const out = liveMerge(doc, one, resolveRahim);
  const first = out.fancy.filter((f) => f.key === "first_innings_runs");
  assert.deepEqual(first.map((f) => [f.line, f.scope, f.team, f.live]), [[325.5, "match", null, undefined], [250.5, "match", null, true]]); // pre-match match-total stays; live copy from the new BD team line
  assert.deepEqual(out.live[0].markets.map((x) => x.book), ["BookK", "bet365"]);
  // both sides have a 1st-innings line (WI still has its pre-match total): the match's market is left as it was
  const two = { matches: [{ home: "Bangladesh", away: "West Indies", lines: [{ kind: "team_runs", team: "Bangladesh", inn: 1, line: 250.5, over: 1.9, under: 1.8 }, { kind: "team_runs", team: "West Indies", inn: 1, line: 300.5, over: 1.9, under: 1.8 }] }] };
  assert.equal(liveMerge(doc, two, resolveRahim).fancy.filter((f) => f.key === "first_innings_runs")[0].line, 325.5);
});

test("a live line records where it first stood when there was no pre-match market, and a batter is linked through the same book's own earlier spelling", () => {
  const doc = prematch();
  doc.lines = doc.lines.filter((l) => l.pid !== "p-rahim"); // no pre-match runs
  doc.fancy = doc.fancy.filter((f) => !(f.team === "Bangladesh" && f.key === "team_total_runs"));
  // a fours line alone still links him by book spelling (runs market absent)
  doc.lines.push({ pid: "p-rahim", player: "Mushfiqur Rahim", book_name: "M Rahim", team: "Bangladesh", fmt: "Test", stat: "fours", line: 2.5, match: "Bangladesh vs West Indies", competition: "2nd Test", start_utc: "2026-11-05T03:00:00Z", books: [{ source: "bet365", kind: "bookmaker", over: 1.8, under: 1.9 }] });
  const feed = [{ home: "Bangladesh", away: "West Indies", lines: [
    { kind: "player_runs", player: "M Rahim", line: 33.5, over: 1.8, under: 1.9, first: 24.5 },
    { kind: "team_runs", team: "Bangladesh", inn: 1, line: 250.5, over: 1.9, under: 1.8, first: 200.5 },
  ] }];
  const out = liveMerge(doc, { matches: feed }, () => null); // the resolver knows nobody: the earlier lines do the linking
  const r = out.lines.filter((l) => l.pid === "p-rahim" && l.stat === "runs" && l.books.some((b) => b.live));
  assert.equal(r.length, 1);
  assert.equal(r[0].books[0].opened, 24.5);
  assert.equal(r[0].player, "Mushfiqur Rahim");
  assert.equal(out.fancy.find((f) => f.key === "team_total_runs" && f.team === "Bangladesh" && f.live).opened, 200.5);
  assert.equal(out.live?.length ?? 0, 0); // nothing fell through to the generic rows
});

test("the merged data says which live player lines it holds and the minute, so a cache keyed on the file's timestamp is not reused", () => {
  const at = (iso) => ({ asOf: iso, matches: inplayDoc().matches });
  const a = liveMerge(prematch(), at("2026-11-09T09:30:10.000Z"), resolveRahim), b = liveMerge(prematch(), at("2026-11-09T09:30:50.000Z"), resolveRahim), c = liveMerge(prematch(), at("2026-11-09T09:31:05.000Z"), resolveRahim);
  assert.equal(a.live_sig, "p-rahim|runs|0|33.5,p-rahim|runs|0|49.5@" + Math.floor(Date.parse("2026-11-09T09:30:00Z") / 60000));
  assert.equal(a.live_sig, b.live_sig); // the same minute: one scoring
  assert.notEqual(a.live_sig, c.live_sig); // the next minute: scored again
  assert.equal(liveMerge(prematch(), { asOf: "2026-11-09T09:30:00Z", matches: [] }, resolveRahim).live_sig, undefined); // nothing live: the plain data
});

// ---- matches the books name differently, and live matches no book priced
import { sameTeam } from "@cricket/engine/inplay-lines.js";

test("a side with a level left off matches (Bangladesh / Bangladesh U19, India / India A), others do not", () => {
  assert.ok(sameTeam("Bangladesh", "Bangladesh U19") && sameTeam("India A", "India") && sameTeam("Pakistan", "Pakistan"));
  assert.ok(!sameTeam("Bangladesh", "India") && !sameTeam("Bangladesh U19", "Bangladesh A") && !sameTeam("", "India"));
});

test("a live match the books name without the level finds its priced match by the start, and the wrong start does not match", () => {
  const doc = prematch();
  doc.lines.push({ pid: "p-x", player: "Some Player", team: "Bangladesh U19", fmt: "ODI", stat: "runs", line: 20.5, match: "Bangladesh U19 vs Malaysia U19", competition: "U19", start_utc: "2026-11-09T05:00:00Z", books: [{ source: "bet365", kind: "bookmaker", over: 1.9, under: 1.9 }] });
  const lines = [{ kind: "ou", market: "Runs in First 6 Overs", line: 8.5, over: 1.9, under: 1.8 }];
  const ok = liveMerge(doc, { matches: [{ home: "Bangladesh", away: "Malaysia", kickoff: "2026-11-09T05:30:00Z", lines }] }, () => null);
  assert.deepEqual([ok.live[0].home, ok.live[0].away], ["Bangladesh U19", "Malaysia U19"]); // the site's names
  const later = liveMerge(doc, { matches: [{ home: "Bangladesh", away: "Malaysia", kickoff: "2026-11-12T05:30:00Z", lines }] }, () => null);
  assert.equal((later.live || []).length, 0); // another day's match is not this one
});

test("a live match no book priced takes its fixture from the site's list, a finished or other one does not", () => {
  const fixtures = [{ a: "Sri Lanka U19", b: "Afghanistan U19", start: "2026-11-09T05:00Z", fmt: "ODI", series: "U19 Asia Cup" }];
  const inplay = { matches: [{ home: "Sri Lanka", away: "Afghanistan", kickoff: "2026-11-09T05:00:00Z", lines: [{ kind: "player_runs", player: "A Batter", line: 20.5, over: 1.9, under: 1.9 }, { kind: "team_runs", team: "Sri Lanka", inn: 1, line: 250.5, over: 1.9, under: 1.8 }, { kind: "ou", market: "Runs in First 6 Overs", line: 8.5, over: 1.9, under: 1.8 }] }] };
  const out = liveMerge(prematch(), inplay, () => ({ pid: "p-batter", name: "A Batter", team: "Sri Lanka U19" }), fixtures);
  assert.deepEqual(out.lines.filter((l) => l.pid === "p-batter").map((l) => [l.fmt, l.match, l.books[0].live]), [["ODI", "Sri Lanka U19 vs Afghanistan U19", true]]);
  assert.deepEqual(out.fancy.filter((f) => f.live && f.key === "team_total_runs").map((f) => [f.team, f.fmt, f.home]), [["Sri Lanka U19", "ODI", "Sri Lanka U19"]]); // the site's name for the side
  assert.equal(out.live[0].markets.length, 1);
  assert.deepEqual(liveRows(out, { a: "Afghanistan U19", b: "Sri Lanka U19" }).map((x) => x.market), ["Runs in First 6 Overs"]);
  assert.deepEqual(liveMerge(prematch(), inplay, () => null, []).live, []); // no fixture, no priced match: nothing to attach to
});

// ---- what is shown of the live markets: only what can be judged

test("runs over a stretch of overs are kept; ambiguous overs, individual deliveries, wickets lost and dismissals are dropped", () => {
  for (const m of ["Runs in First 20 Overs", "Runs in First 6 Overs", "Overs 0-10 Over/Under 70.5 Runs", "Overs 1-45 Runs", "0-5 Over Runs", "6 Over Runs", "10 over runs", "Powerplay Runs"]) assert.ok(keepLiveOu(m), m);
  for (const m of ["Runs in over 3", "Over/Under 7.5 Runs In Over 12", "Runs Off Delivery 4", "Runs off 3rd ball", "Runs at Fall of 3rd Wicket", "Fall of Wicket 1 Runs", "Wickets Lost for 100 Runs", "Wicket in an over", "Runs In Over 5 odd or even", "Next Over Runs", "Method of Dismissal", "Other", ""]) assert.ok(!keepLiveOu(m), m);
});

test("parseLiveOu maps stretch-of-overs names onto overs_N (+ side / innings when named)", () => {
  const sides = ["South Africa", "Bangladesh"];
  assert.deepEqual(parseLiveOu("Runs in First 50 Overs", sides), { key: "overs_50", n: 50, team: null, inn: 0 });
  assert.deepEqual(parseLiveOu("Total Runs - Bangladesh, Innings 1, Overs 1-50", sides), { key: "overs_50", n: 50, team: "Bangladesh", inn: 1 });
  assert.deepEqual(parseLiveOu("Bangladesh Overs 0-50 Runs 1st innings", sides), { key: "overs_50", n: 50, team: "Bangladesh", inn: 1 });
  assert.deepEqual(parseLiveOu("Bangladesh Overs 0-55 Runs 1st innings", sides), { key: "overs_55", n: 55, team: "Bangladesh", inn: 1 });
  assert.deepEqual(parseLiveOu("Powerplay Runs", sides), { key: "overs_6", n: 6, team: null, inn: 0 });
  assert.equal(parseLiveOu("Runs in over 3", sides), null);
  // the book spells England A as England Lions; the session is still that side's
  assert.deepEqual(parseLiveOu("England Lions 6 Over Runs", ["South Africa A", "England A"]), { key: "overs_6", n: 6, team: "England A", inn: 0 });
  assert.deepEqual(parseLiveOu("England Lions Runs in First 10 Overs", ["South Africa A", "England A"]), { key: "overs_10", n: 10, team: "England A", inn: 0 });
});

test("a batter's milestone becomes rows of his own: a named market with Yes / No, a generic one with the batters as outcomes", () => {
  const out = (market, outcomes) => milestoneRows({ kind: "pick", market, outcomes }).map((r) => [r.player, r.rung, r.line, r.over, r.under]);
  assert.deepEqual(out("Saud Shakeel To Score 50+ Runs", [{ label: "Yes", price: 2.2 }, { label: "No", price: 1.65 }]), [["Saud Shakeel", 50, 49.5, 2.2, 1.65]]);
  assert.deepEqual(out("M Rahim Milestones", [{ label: "50+", price: 2.1 }, { label: "100+", price: 6 }]), [["M Rahim", 50, 49.5, 2.1, null], ["M Rahim", 100, 99.5, 6, null]]);
  assert.deepEqual(out("To Score a Century", [{ label: "Babar Azam", price: 5 }, { label: "Saud Shakeel", price: 7.5 }, { label: "Any Other", price: 2 }]), [["Babar Azam", 100, 99.5, 5, null], ["Saud Shakeel", 100, 99.5, 7.5, null]]);
  assert.deepEqual(out("Batter Milestones", [{ label: "Babar Azam 50+", price: 2.4 }, { label: "Babar Azam 100+", price: 7 }]), [["Babar Azam", 50, 49.5, 2.4, null], ["Babar Azam", 100, 99.5, 7, null]]);
  for (const m of ["To Score Most Runs", "Top Batter", "Method of Dismissal 6-Way", "Next Batter Out", "Fastest Fifty", "Team to score 50+ in powerplay"]) assert.deepEqual(out(m, [{ label: "A B", price: 3 }]), [], m);
});

test("a linked batter's milestone is a live line in his props (replacing the earlier one at that line), an unlinked one's market stays listed, as other picks do", () => {
  const doc = prematch();
  doc.lines.push({ pid: "p-rahim", player: "Mushfiqur Rahim", team: "Bangladesh", fmt: "Test", stat: "runs", line: 49.5, match: "Bangladesh vs West Indies", competition: "2nd Test", start_utc: "2026-11-05T03:00:00Z", books: [{ source: "bet365", kind: "bookmaker", over: 3, under: null }] });
  const inplay = { matches: [{ home: "Bangladesh", away: "West Indies", lines: [
    { kind: "pick", market: "To Score a Century", outcomes: [{ label: "M Rahim", price: 5 }, { label: "Nobody Known", price: 9 }] },
    { kind: "pick", market: "M Rahim To Score 50+ Runs", outcomes: [{ label: "Yes", price: 2.2 }, { label: "No", price: 1.65 }] },
    { kind: "pick", market: "Method of Dismissal", outcomes: [{ label: "Caught", price: 2 }] },
  ] }] };
  const out = liveMerge(doc, inplay, resolveRahim);
  const rahim = out.lines.filter((l) => l.pid === "p-rahim" && l.stat === "runs");
  // 50 was priced pre-match: no live 49.5; 100 was not: live 99.5 shows; pre-match 25.5 / 49.5 stay
  assert.deepEqual(rahim.map((l) => [l.line, l.books[0].over, l.books[0].under, l.books[0].live]).sort((a, b) => a[0] - b[0]), [[25.5, 1.8, 1.9, undefined], [49.5, 3, null, undefined], [99.5, 5, null, true]]);
  assert.equal(out.lines.filter((l) => l.pid !== "p-rahim" && l.pid !== "p-other").length, 0); // the unlinked batter has no row
  assert.deepEqual(liveRows(out, { a: "Bangladesh", b: "West Indies" }).map((x) => x.market), ["To Score a Century"]);
});

test("a Test's live batter line follows his side's current innings alongside pre-match rows", () => {
  const doc = prematch();
  const base = { player: "Mushfiqur Rahim", team: "Bangladesh", fmt: "Test", stat: "runs", match: "Bangladesh vs West Indies", competition: "2nd Test", start_utc: "2026-11-05T03:00:00Z", pid: "p-rahim" };
  doc.lines = doc.lines.filter((l) => l.pid !== "p-rahim"); // start from his lines only
  doc.lines.push(
    { ...base, line: 31.5, inn: 1, books: [{ source: "bet365", kind: "bookmaker", over: 1.85, under: 1.85 }] }, // his 1st innings
    { ...base, line: 69.5, books: [{ source: "bet365", kind: "bookmaker", over: 1.8, under: 1.9 }] }, // his match total
  );
  const inplay = { matches: [{ home: "Bangladesh", away: "West Indies", lines: [
    { kind: "player_runs", player: "M Rahim", line: 95.5, over: 1.83, under: 1.83 },
    { kind: "pick", market: "M Rahim To Score 100+ Runs", outcomes: [{ label: "Yes", price: 3 }] },
  ] }] };
  const first = liveMerge(doc, inplay, resolveRahim, [], () => 1).lines.filter((l) => l.pid === "p-rahim");
  assert.deepEqual(first.map((l) => [l.line, l.inn || 0, !!l.books[0].live]).sort((a, b) => a[0] - b[0]), [[31.5, 1, false], [69.5, 0, false], [95.5, 1, true], [99.5, 1, true]]);
  const second = liveMerge(doc, inplay, resolveRahim, [], () => 2).lines.filter((l) => l.pid === "p-rahim");
  assert.deepEqual(second.map((l) => [l.line, l.inn || 0, !!l.books[0].live]).sort((a, b) => a[0] - b[0] || (a[1] || 0) - (b[1] || 0)), [[31.5, 1, false], [69.5, 0, false], [95.5, 2, true], [99.5, 2, true]]); // 2nd innings had no pre-match runs
  assert.equal(second.find((l) => l.line === 95.5).books[0].opened, undefined);
  const plain = liveMerge(doc, inplay, resolveRahim).lines.filter((l) => l.pid === "p-rahim");
  assert.ok(plain.some((l) => l.line === 95.5 && !l.inn && l.books[0].live));
  assert.ok(plain.some((l) => l.line === 99.5 && !l.inn && l.books[0].live));
});

test("live player runs show alongside pre-match lines whatever the current score", () => {
  const doc = prematch();
  const base = { player: "Mushfiqur Rahim", team: "Bangladesh", fmt: "Test", stat: "runs", match: "Bangladesh vs West Indies", competition: "2nd Test", start_utc: "2026-11-05T03:00:00Z", pid: "p-rahim", inn: 1 };
  doc.lines = doc.lines.filter((l) => l.pid !== "p-rahim");
  doc.lines.push({ ...base, line: 31.5, books: [{ source: "bet365", kind: "bookmaker", over: 1.85, under: 1.85 }] }, { ...base, line: 41.5, books: [{ source: "bet365", kind: "bookmaker", over: 2.4, under: 1.5 }] });
  const inplay = { matches: [{ home: "Bangladesh", away: "West Indies", lines: [{ kind: "player_runs", player: "M Rahim", line: 95.5, over: 1.83, under: 1.83 }] }] };
  const runs = (r) => liveMerge(doc, inplay, resolveRahim, [], () => 1, () => r).lines.filter((l) => l.pid === "p-rahim").map((l) => [l.line, !!l.books[0].live]).sort((a, b) => a[0] - b[0]);
  assert.deepEqual(runs(20), [[31.5, false], [41.5, false], [95.5, true]]);
  assert.deepEqual(runs(95), [[31.5, false], [41.5, false], [95.5, true]]);
  assert.deepEqual(runs(null), [[31.5, false], [41.5, false], [95.5, true]]);
  assert.deepEqual(liveMerge(doc, inplay, resolveRahim, [], () => 1).lines.filter((l) => l.pid === "p-rahim").map((l) => l.line), [31.5, 41.5, 95.5]);
  const second = liveMerge(doc, inplay, resolveRahim, [], () => 2, () => 3).lines.filter((l) => l.pid === "p-rahim").map((l) => [l.line, l.inn, !!l.books[0].live]); // 2nd innings: nothing pre-match in that scope
  assert.deepEqual(second.sort((a, b) => a[0] - b[0] || (a[1] || 0) - (b[1] || 0)), [[31.5, 1, false], [41.5, 1, false], [95.5, 2, true]]);
});

test("team totals dual with pre-match; milestones stay pre-match-only when that rung was priced", () => {
  const doc = prematch(); // Bangladesh 1st innings 200.5 (fancy), West Indies 300.5
  const base = { player: "Mushfiqur Rahim", team: "Bangladesh", fmt: "Test", stat: "runs", match: "Bangladesh vs West Indies", competition: "2nd Test", start_utc: "2026-11-05T03:00:00Z", pid: "p-rahim", inn: 1 };
  doc.lines = doc.lines.filter((l) => l.pid !== "p-rahim");
  doc.lines.push({ ...base, line: 49.5, books: [{ source: "bet365", kind: "bookmaker", over: 2.2, under: null }] }); // "to score 50", priced before the start
  const inplay = { matches: [{ home: "Bangladesh", away: "West Indies", lines: [
    { kind: "team_runs", team: "Bangladesh", inn: 1, line: 250.5, over: 1.9, under: 1.8 },
    { kind: "pick", market: "M Rahim To Score 50+ Runs", outcomes: [{ label: "Yes", price: 2 }] },
    { kind: "pick", market: "M Rahim To Score 100+ Runs", outcomes: [{ label: "Yes", price: 6 }] },
  ] }] };
  const at = (team, runs) => liveMerge(doc, inplay, resolveRahim, [], () => 1, () => runs, () => team);
  const bd = (out) => out.fancy.filter((f) => f.team === "Bangladesh").map((f) => [f.line, !!f.live]);
  const ml = (out) => out.lines.filter((l) => l.pid === "p-rahim").map((l) => [l.line, !!l.books[0].live]).sort((a, b) => a[0] - b[0]);
  assert.deepEqual(bd(at(150, 30)), [[200.5, false], [250.5, true]]); // dual: pre-match + live
  assert.deepEqual(bd(at(250, 30)), [[200.5, false], [250.5, true]]);
  assert.deepEqual(bd(liveMerge(doc, inplay, resolveRahim, [], () => 1, () => 30)), [[200.5, false], [250.5, true]]);
  assert.deepEqual(ml(at(0, 30)), [[49.5, false], [99.5, true]]); // 50 was priced: stay; 100 was not: show live
  assert.deepEqual(ml(at(0, 50)), [[49.5, false], [99.5, true]]); // past 49.5 still does not add a live 49.5
});

test("live player runs and new team totals retain their first live threshold", () => {
  const doc = prematch();
  doc.lines = doc.lines.filter((l) => l.pid !== "p-rahim");
  const feed = (line, over = 1.85, under = 1.85) => [{ home: "Bangladesh", away: "West Indies", lines: [
    { kind: "player_runs", player: "M Rahim", line, over, under },
    { kind: "team_runs", team: "Bangladesh", inn: 2, line: line * 4, over, under },
  ] }];
  const t0 = Date.parse("2026-11-10T07:00:00Z");
  let s = stampFirst(feed(24.5), {}, t0);
  assert.equal(s.matches[0].lines[0].first, 24.5);
  assert.equal(s.matches[0].lines[1].first, 98);
  s = stampFirst(feed(33.5), s.firsts, t0 + 60_000); // the line moved up with his score: the first stays
  assert.equal(s.matches[0].lines[0].first, 24.5);
  const out = liveMerge(doc, { matches: s.matches }, resolveRahim, [], () => 0, () => 30);
  const live = out.lines.find((l) => l.pid === "p-rahim" && l.books[0].live);
  assert.equal(live.line, 33.5);
  assert.equal(live.books[0].opened, 24.5); // no pre-match line: opened is the first live line
  assert.equal(out.fancy.find((f) => f.key === "team_total_runs" && f.live && f.inn === 2).opened, 98);
  const withPre = prematch();
  assert.equal(liveMerge(withPre, { matches: s.matches }, resolveRahim, [], () => 0, () => 99).lines.find((l) => l.pid === "p-rahim" && l.books[0].live)?.books[0].opened, 24.5);
});

test("the first line is the one nearest evens when several are listed at once, a row that is not a batter's or side's innings is left alone, and a line not listed for a while is forgotten", () => {
  const m = [{ home: "A", away: "B", lines: [
    { kind: "player_runs", player: "J Smith", line: 45.5, over: 2.6, under: 1.45 },
    { kind: "player_runs", player: "J Smith", line: 25.5, over: 1.8, under: 1.9 },
    { kind: "ou", market: "Runs in First 6 Overs", line: 40.5, over: 1.9, under: 1.9 },
  ] }];
  const t0 = 1_000_000;
  const s = stampFirst(m, {}, t0);
  assert.deepEqual(s.matches[0].lines.map((l) => l.first), [25.5, 25.5, undefined]);
  assert.equal(m[0].lines[0].first, undefined); // the input is not changed
  const gone = stampFirst([], s.firsts, t0 + FIRST_GRACE_MS - 1); // not listed for a round: remembered
  assert.equal(Object.keys(gone.firsts).length, 1);
  assert.equal(Object.keys(stampFirst([], s.firsts, t0 + FIRST_GRACE_MS + 1).firsts).length, 0); // long gone (a new innings): forgotten
  const back = stampFirst([{ home: "A", away: "B", lines: [{ kind: "player_runs", player: "J Smith", line: 80.5, over: 1.9, under: 1.9 }] }], s.firsts, t0 + FIRST_GRACE_MS + 1);
  assert.equal(back.matches[0].lines[0].first, 80.5);
});

test("inPlayFirst puts in-play rows before pre-match ones and keeps the order inside each group", () => {
  const rows = [{ id: "a" }, { id: "b", live: true }, { id: "c" }, { id: "d", live: true }];
  assert.deepEqual(inPlayFirst(rows).map((r) => r.id), ["b", "d", "a", "c"]);
  assert.deepEqual(inPlayFirst(undefined), []);
});

test("named single-over and fall-of-wicket runs stay on the correct team and innings", () => {
  const sides = ["Bangladesh", "South Africa"];
  assert.deepEqual(parseLiveOu("Bangladesh Runs In Over 36 1st innings", sides), { key: "over_runs_36", n: 36, team: "Bangladesh", inn: 1 });
  assert.deepEqual(parseLiveOu("Bangladesh Runs At Fall Of Wicket 7", sides), { key: "fall_runs_7", n: 7, team: "Bangladesh", inn: 0 });
  assert.deepEqual(parseLiveOu("South Africa Runs at the Fall of 3rd Wicket 2nd innings", sides), { key: "fall_runs_3", n: 3, team: "South Africa", inn: 2 });
  for (const market of ["Bangladesh Runs In Over 36 Odd or Even", "Bangladesh Runs In Over 36 Delivery 5", "Bangladesh Runs at Fall Of Wicket 11", "Unknown Runs In Over 36", "Bangladesh Runs In Over 36 3rd innings"]) {
    assert.equal(parseLiveOu(market, sides), null, market);
  }
});

import { liveMarketSide, shownLive } from "@cricket/engine/inplay-lines.js";
import { liveOnScope } from "@cricket/engine/fancy-edge.js";

test("generic markets stay visible except match winners, single balls and non-binary dismissals", () => {
  const ou = (market) => ({ kind: "ou", market, line: 5.5, over: 1.9, under: 1.8 });
  for (const m of ["Pakistan U19 5th wkt Pship Boundaries", "Huzaifa Ahsan Boundaries", "1st Over, Pakistan U19 - Wicket"]) assert.equal(shownLive(ou(m)), true, m);
  for (const m of ["Match Winner", "Run 34.3 Ball", "Next Ball", "Over 12 Delivery 3", "Pakistan U19 5th wkt Caught Out"]) assert.equal(shownLive(ou(m)), false, m);
  assert.equal(shownLive({ kind: "pick", market: "Method of Dismissal", outcomes: [{ label: "Caught", price: 2 }] }), false);
  assert.equal(shownLive({ kind: "pick", market: "Method of Dismissal", outcomes: [] }), false);
});

test("a name that counts something other than a first-N-overs total is never scored as one", () => {
  const sides = ["Pakistan U19", "England U19"];
  for (const m of ["Pakistan U19 First 10 Overs Boundaries", "Pakistan U19 6 Over Runs Fours", "Pakistan U19 Only 10 Over Runs", "Pakistan U19 11 to 15 Over Runs", "Pakistan U19 Overs 11-20 Runs", "Pakistan U19 5th Wkt 10 Over Runs", "Pakistan U19 First 6 Overs Extras"]) assert.equal(parseLiveOu(m, sides), null, m);
  assert.equal(parseLiveOu("Pakistan U19 45 Over Runs", sides).key, "overs_45");
});

test("a market that names one side goes on that side's chip", () => {
  const sides = ["Pakistan U19", "England U19"];
  assert.equal(liveMarketSide("Pakistan U19 5th wkt Caught Out", sides), "Pakistan U19");
  assert.equal(liveMarketSide("Huzaifa Ahsan Boundaries", sides), null);
  assert.equal(liveMarketSide("Pakistan U19 v England U19 Highest Over", sides), null);
  assert.equal(liveOnScope("Pakistan U19 5th wkt Caught Out", sides, "Pakistan U19", null), true);
  assert.equal(liveOnScope("Pakistan U19 5th wkt Caught Out", sides, null, null), false);
  assert.equal(liveOnScope("Huzaifa Ahsan Boundaries", sides, null, null), true);
});

import { livePropRows, savedRows } from "@cricket/engine/inplay-lines.js";

test("a batter in play whom no player of ours matches is listed for the Props tab, once per name and line", () => {
  const doc = { lines: [], fancy: [] };
  const inplay = { matches: [{ home: "Pakistan U19", away: "England U19", lines: [
    { kind: "player_runs", player: "Huzaifa Ahsan", line: 98.5, over: 1.82, under: 1.82, book: "BookA" },
    { kind: "player_runs", player: "Huzaifa Ahsan", line: 98.5, over: 1.85, under: 1.85, book: "BookB" },
    { kind: "ou", market: "Pakistan U19 45 Over Runs", line: 290.5, over: 2, book: "BookC" },
  ] }] };
  const fixture = { a: "Pakistan U19", b: "England U19", start: "2026-12-05T04:00Z", fmt: "ODI" };
  const out = liveMerge(doc, inplay, () => null, [fixture]);
  assert.deepEqual(livePropRows(out, fixture).map((m) => [m.market, m.player, m.line]), [["Huzaifa Ahsan innings runs", "Huzaifa Ahsan", 98.5]]);
});

import { FORMATS, fmtIndex, isMultiDay } from "@cricket/engine/util.js";

test("first-class is a format of its own, played over two innings a side like a Test", () => {
  assert.notEqual(fmtIndex("FC"), fmtIndex("Test"));
  assert.equal(FORMATS[fmtIndex("FC")], "FC");
  assert.deepEqual(["Test", "FC", "ODI", "T20", fmtIndex("FC"), fmtIndex("ODI")].map(isMultiDay), [true, true, false, false, true, false]);
});

import { HOLD_MS, holdLines } from "@cricket/engine/inplay-lines.js";
import { isHeld } from "@cricket/engine/hot-rows.js";

test("a scraped line stays, marked held, while books have it suspended, and gives way when it is offered again", () => {
  const t0 = "2026-12-05T06:50:00Z", now = Date.parse(t0) + 60e3;
  const match = (lines) => ({ home: "Pakistan U19", away: "England U19", kickoff: "2026-12-05T04:00:00Z", lines });
  const player = { kind: "player_runs", player: "Hasnain Dar", line: 66.5, over: 1.85, under: 1.85, book: "BookA" };
  const over = { kind: "ou", market: "Pakistan U19 Runs in Over 39", line: 7.5, over: 1.9, under: 1.8, book: "BookA" };
  // rain: the match is gone from every reader
  const rain = holdLines([match([player, over])], [], t0, now);
  assert.deepEqual(rain[0].lines.map((l) => [l.line, l.held, l.heldAt]), [[66.5, true, t0], [7.5, true, t0]]);
  // play again: the batter is offered at a new line by another book, the old over stays held with its first time
  const back = holdLines(rain, [match([{ ...player, line: 70.5, book: "BookB" }])], "2026-12-05T07:30:00Z", now + 40 * 60e3);
  assert.deepEqual(back[0].lines.map((l) => [l.line, !!l.held, l.heldAt ?? null]), [[70.5, false, null], [7.5, true, t0]]);
  assert.deepEqual(holdLines(rain, [], t0, Date.parse(t0) + HOLD_MS + 1), []);
  const doc = liveMerge({ lines: [], fancy: [] }, { matches: rain }, () => ({ pid: "p1", name: "Hasnain Abbas Dar", team: "Pakistan U19" }), [{ a: "Pakistan U19", b: "England U19", start: t0, fmt: "ODI" }]);
  assert.equal(isHeld(doc.lines[0].books), true);
  assert.equal(doc.live[0].markets[0].held, true);
});

test("player balls and boundaries go to Props while team markets and quoted binary catches stay on their own scope", () => {
  const fixture = { a: "South Africa A", b: "England A", start: "2026-12-06T08:00Z", fmt: "ODI" };
  const ou = (market, line, over, under) => ({ kind: "ou", market, line, over, under, book: "BookA" });
  const pick = (market, prices) => ({ kind: "pick", market, outcomes: prices.map(([label, price]) => ({ label, price })) });
  const lines = [
    ou("M Litheko Balls", 74.5, 1.9, null),
    ou("C Esterhuizen Boundaries", 10.5, 2, null),
    ou("C Esterhuizen Boundaries", 9.5, null, 2),
    ou("South Africa A 1st wkt Pship Boundaries", 4.5, 1.9, 1.9),
    ou("England A 2nd wkt Caught Out", 0.5, 1.4, 2.667),
    pick("Modiri Litheko Dismissal Method", [["Fielder Catch", 1.8], ["Keeper Catch", 6], ["Bowled", 4.5]]),
    pick("South Africa A 1st Dismissal Method 6-Way", [["Caught", 1.4], ["Bowled", 4.5], ["LBW", 6]]),
    pick("South Africa A 1st Dismissal Method 2-Way", [["Caught", 1.4], ["Not Caught", 2.667]]),
  ];
  const merged = liveMerge({ lines: [], fancy: [] }, { matches: [{ home: fixture.a, away: fixture.b, lines }] }, null, [fixture]);
  assert.deepEqual(livePropRows(merged, fixture).map((l) => [l.player, l.stat, l.line, l.over, l.under]), [
    ["M Litheko", "balls", 74.5, 1.9, null],
    ["C Esterhuizen", "boundaries", 10.5, 2, null],
  ]);
  assert.deepEqual(livePropRows(merged, fixture, "balls").map((l) => l.line), [74.5]);
  assert.deepEqual(livePropRows(merged, { ...fixture, start: "2026-12-07T08:00Z" }), []);
  const fancy = liveRows(merged, fixture);
  assert.deepEqual(fancy.map((l) => l.market), ["South Africa A 1st wkt Pship Boundaries", "England A 2nd Wicket Caught", "South Africa A 1st Wicket Caught"]);
  for (const row of fancy.slice(1)) {
    assert.deepEqual(row.outcomes, [{ label: "Yes", price: 1.4 }, { label: "No", price: 2.667 }]);
  }
  const sides = [fixture.a, fixture.b];
  // the exchange's Yes 10.5 and No 9.5 are one market, as in play
  assert.deepEqual(savedRows({ lines }, sides, "props").map((r) => r.line), [10.5, 74.5]); // C Esterhuizen, M Litheko
  assert.equal(savedRows({ lines }, sides, "fancy").length, 3);
  assert.equal(savedRows({ lines }, sides, "fancy").filter((r) => /Caught$/.test(r.label)).length, 2);
  assert.ok(savedRows({ lines }).every((r) => !/Dismissal Method/i.test(r.label)));
});

test("player fours sixes wickets points promote to Props with explicit innings scope", async () => {
  const { cleanPlayerScope, liveMerge, livePropRows } = await import("@cricket/engine/inplay-lines.js");
  assert.deepEqual(cleanPlayerScope("2nd Inning S Luus"), { player: "S Luus", inn: 2 });
  assert.deepEqual(cleanPlayerScope("Annerie Dercksen"), { player: "Annerie Dercksen", inn: null });
  const fixture = { a: "South Africa Women", b: "India Women", start: "2026-12-09T08:00Z", fmt: "Test" };
  const resolve = (name) => {
    const n = String(name || "").toLowerCase();
    if (n.includes("dercksen")) return { pid: "p-derck", name: "A Dercksen", team: "South Africa Women" };
    if (n.includes("luus")) return { pid: "p-luus", name: "S Luus", team: "South Africa Women" };
    return null;
  };
  const lines = [
    { kind: "ou", market: "Annerie Dercksen · Fours", line: 2.5, over: 1.83, under: 1.87, book: "Dafabet", inn: 2 },
    { kind: "ou", market: "Annerie Dercksen · Fours", line: 2.5, over: 1.9, under: 1.8, book: "1xBet", inn: 1 },
    { kind: "ou", market: "Sune Luus · Sixes", line: 0.5, over: 1.9, under: 1.8, book: "Dafabet", inn: 2 },
    { kind: "ou", market: "Sune Luus · Wickets", line: 1.5, over: 2.0, under: 1.7, book: "BookK", inn: 2 },
    { kind: "ou", market: "Sune Luus · Points", line: 40.5, over: 1.85, under: 1.85, book: "BookK", inn: 1 },
    { kind: "player_runs", player: "2nd Inning S Luus", line: 53.5, over: 1.85, under: 1.85, book: "VBET" },
  ];
  const merged = liveMerge({ lines: [], fancy: [] }, { matches: [{ home: fixture.a, away: fixture.b, kickoff: fixture.start, lines }] }, resolve, [fixture]);
  const props = merged.lines.map((l) => [l.pid, l.stat, l.inn || 0, l.line, l.books.map((b) => b.source).sort().join(",")]);
  assert.deepEqual(props.sort((a, b) => String(a).localeCompare(String(b))), [
    ["p-derck", "fours", 1, 2.5, "1xBet"],
    ["p-derck", "fours", 2, 2.5, "Dafabet"],
    ["p-luus", "points", 1, 40.5, "BookK"],
    ["p-luus", "runs", 2, 53.5, "VBET"],
    ["p-luus", "sixes", 2, 0.5, "Dafabet"],
    ["p-luus", "wickets", 2, 1.5, "BookK"],
  ]);
  assert.deepEqual(livePropRows(merged, fixture, "fours").map((l) => [l.player, l.inn, l.line]), []);
  // linked props sit on doc.lines, not livePropRows (those are unlinked quoted markets)
  assert.equal(merged.lines.filter((l) => l.stat === "fours" && l.inn === 2)[0].books[0].source, "Dafabet");
});

test("linked balls faced and boundaries join the normal Props lines using this fixture's identity", () => {
  const fixture = { a: "South Africa A", b: "England A", start: "2026-12-06T08:00Z", fmt: "ODI" };
  const base = { match: "South Africa A vs England A", team: fixture.a, fmt: fixture.fmt, stat: "runs", player: "Connor Esterhuizen", book_name: "C Esterhuizen", books: [] };
  const earlier = { ...base, pid: "other", start_utc: "2026-12-04T08:00Z" };
  const current = { ...base, pid: "correct", start_utc: fixture.start };
  const match = { home: fixture.a, away: fixture.b, kickoff: fixture.start, lines: [
    { kind: "ou", market: "C Esterhuizen Balls", line: 66.5, over: 1.9 },
    { kind: "ou", market: "C Esterhuizen Boundaries", line: 10.5, over: 2 },
    { kind: "ou", market: "C Esterhuizen Boundaries", line: 9.5, under: 2 },
    { kind: "ou", market: "South Africa A 1st wkt Pship Boundaries", line: 4.5, over: 1.9 },
  ] };
  const doc = liveMerge({ lines: [earlier, current] }, { matches: [match] }, null, [fixture]);
  assert.deepEqual(doc.lines.slice(2).map((l) => [l.pid, l.stat, l.line, l.fmt]), [
    ["correct", "balls", 66.5, "ODI"], ["correct", "boundaries", 10.5, "ODI"],
  ]);
  assert.deepEqual(livePropRows(doc, fixture), []);
  assert.deepEqual(liveRows(doc, fixture).map((m) => m.market), ["South Africa A 1st wkt Pship Boundaries"]);
});

test("saved rows drop ball-by-ball lines; team-named markets scope to that side, unnamed ones to the match", async () => {
  const { liveOnScope } = await import("@cricket/engine/fancy-edge.js");
  const sides = ["South Africa A", "England A"];
  const doc = { lines: [
    { kind: "ou", market: "South Africa A Over 1 Delivery 4 Runs", line: 0.5, over: 1.9, under: 1.9, book: "B" },
    { kind: "ou", market: "Total Runs - South Africa A, Over 1, Delivery 2", line: 0.5, over: 1.9, under: 1.9, book: "B" },
    { kind: "pick", market: "South Africa A Runs In Over 10 odd or even", outcomes: [{ label: "Odd", price: 1.9 }, { label: "Even", price: 1.9 }], book: "B" },
    { kind: "pick", market: "1st Over Total Runs Odd/Even", outcomes: [{ label: "Odd", price: 1.9 }, { label: "Even", price: 1.9 }], book: "B" },
  ] };
  assert.deepEqual(savedRows(doc, sides, "fancy").map((r) => r.label).sort(), ["1st Over Total Runs Odd/Even", "South Africa A Runs In Over 10 odd or even"]);
  assert.equal(liveOnScope("South Africa A Runs In Over 10 odd or even", sides, "South Africa A", null), true);
  assert.equal(liveOnScope("South Africa A Runs In Over 10 odd or even", sides, null, null), false);
  assert.equal(liveOnScope("1st Over Total Runs Odd/Even", sides, null, null), true);
  assert.equal(liveOnScope("South Africa A 1st Wicket Caught", sides, "South Africa A", null), true);
});

test("live market titles share one house style and picks read in a fixed order", async () => {
  const { liveMarketTitle, liveOutcomesLine } = await import("@cricket/engine/inplay-lines.js");
  const sides = ["Baroda", "Andhra"];
  assert.equal(liveMarketTitle("Andhra Runs In Over 2 odd or even", sides, "Andhra"), "Over 2 · Odd / Even");
  assert.equal(liveMarketTitle("2nd Over, Andhra - Total Runs Odd/Even", sides, "Andhra"), "2nd over · Odd / Even");
  assert.equal(liveMarketTitle("Saud Shakeel · Fours", sides), "Saud Shakeel · Fours"); // a player's name keeps its capitals
  assert.equal(liveMarketTitle("Andhra Total Runs", sides, "Andhra"), "Total runs");
  assert.equal(liveMarketTitle("Andhra Top Runscorer", sides, "Andhra"), "Top runscorer");
  assert.equal(liveMarketTitle("To Score Most Runs", sides), "To score most runs");
  assert.equal(liveOutcomesLine([{ label: "even", price: 1.83 }, { label: "odd", price: 1.83 }]), "Odd 1.83 · Even 1.83");
  assert.equal(liveOutcomesLine([{ label: "A", price: 34 }, { label: "B", price: 4.5 }, { label: "C", price: 9 }, { label: "D", price: 2.87 }]), "D 2.87 · B 4.5 · C 9 · +1");
});

test("a player page reads the in-play line where no pre-match line is, and where the link opened it", async () => {
  const { playerLines } = await import("@cricket/engine/inplay-lines.js");
  const at = "2026-12-06T04:00:00Z", of = (line, extra = {}) => ({ pid: "p1", stat: "runs", line, match: "North vs South", start_utc: at, books: [{ source: "A", over: 1.9, under: 1.9 }], ...extra });
  const live = (line) => of(line, { home: "North", away: "South", books: [{ source: "B", over: 1.85, under: 1.85, live: true }] });
  const none = { lines: [] }, pre = { lines: [of(40.5)] };
  assert.deepEqual(playerLines(none, { lines: [live(63.5)] }, "p1").lines.map((l) => l.line), [63.5]);
  assert.equal(playerLines(pre, { lines: [of(40.5), live(63.5)] }, "p1"), pre); // priced before the start: unchanged
  assert.equal(playerLines(pre, { lines: [live(63.5)] }, "p1", { stat: "runs", line: 40.5 }), pre);
  assert.deepEqual(playerLines(pre, { lines: [live(63.5)] }, "p1", { stat: "runs", line: 62.5 }).lines.map((l) => l.line), [63.5]); // the in-play row's link, after the line moved by one
  assert.equal(playerLines(pre, { lines: [live(63.5)] }, "p2"), pre);
  assert.equal(playerLines(pre, pre, "p1"), pre);
});

test("a line that moved (21.5 to 22.5) leaves nothing suspended behind; only a market no book offers is held", async () => {
  const { holdLines, collapseLines } = await import("@cricket/engine/inplay-lines.js");
  const at = "2026-12-07T09:00:00Z", now = Date.parse(at) + 15_000, sides = ["North", "South"];
  const match = (lines) => [{ home: "North", away: "South", kickoff: at, lines }];
  for (const of of [
    (line) => ({ kind: "player_runs", player: "A Batter", line, over: 1.85, under: 1.85 }),
    (line) => ({ kind: "ou", market: "North 6 Overs Runs", line, over: 1.85, under: 1.85 }),
    (line) => ({ kind: "team_runs", team: "North", inn: 1, line, over: 1.85, under: 1.85 }),
  ]) {
    const [moved] = holdLines(match([of(21.5)]), match([of(22.5)]), at, now);
    assert.deepEqual(collapseLines(moved.lines, sides).map((l) => [l.line, !!l.held]), [[22.5, false]]);
    const [pulled] = holdLines(match([of(22.5)]), match([]), at, now);
    assert.deepEqual(collapseLines(pulled.lines, sides).map((l) => [l.line, !!l.held]), [[22.5, true]]);
  }
});

test("a live market is listed only when we hold history for it", async () => {
  const { scoreLiveRow } = await import("@cricket/engine/fancy-edge.js");
  const pick = (market) => ({ kind: "pick", market, outcomes: [{ label: "Odd", price: 1.85 }, { label: "Even", price: 1.85 }] });
  for (const market of ["North 4th wicket caught", "Top runscorer", "5th Over, North - Total Runs Odd/Even"]) {
    assert.equal(scoreLiveRow({ store: null, m: pick(market), sides: ["North", "South"], teams: [["North", 0], ["South", 1]], fmt: 0, gender: 0 }), null);
  }
});

test("a batter held as a side total is read back as his runs, not kept beside the corrected line", async () => {
  const { holdLines, collapseLines } = await import("@cricket/engine/inplay-lines.js");
  const at = "2026-12-07T09:00:00Z", now = Date.parse(at) + 15_000;
  const match = (lines) => [{ home: "North", away: "South", kickoff: at, lines }];
  const wrong = { kind: "team_runs", team: "A Batter -", inn: 1, line: 24.5, over: 1.85, under: 1.85, book: "BookA" };
  const [pulled] = holdLines(match([wrong]), match([]), at, now);
  assert.deepEqual(pulled.lines.map((l) => [l.kind, l.player, l.team, !!l.held]), [["player_runs", "A Batter", undefined, true]]);
  const [offered] = holdLines(match([wrong]), match([{ kind: "player_runs", player: "A Batter", line: 25.5, over: 1.85, under: 1.85, book: "BookA" }]), at, now);
  assert.deepEqual(offered.lines.map((l) => [l.kind, l.line]), [["player_runs", 25.5]]);
  assert.equal(collapseLines([wrong], ["North", "South"])[0].kind, "player_runs");
});

import { savedPropMarkets } from "@cricket/engine/inplay-lines.js";

test("a saved line that moved with the score is judged at the number it opened at, with that number's grade", () => {
  // opened 28.5, chased the innings to 92.5; he made 41: over the opening line, under the last one
  const record = { book: "BookA", kind: "player_runs", player: "A Batter", line: 92.5, over: 1.84, under: 1.84, at: "2026-12-07T05:12:00Z", result: 41, verdict: "under", opened: { line: 28.5, over: 1.9, under: 1.8, at: "2026-12-07T03:34:00Z", result: 41, verdict: "over" } };
  const [row] = savedRows({ lines: [record] }, ["A", "B"]);
  assert.deepEqual([row.line, row.outcome], [28.5, "41 · Over"]);
  assert.deepEqual(savedPropMarkets({ lines: [record] }, ["A", "B"]).map((l) => [l.line, l.over, l.verdict, l.result]), [[28.5, 1.9, "over", 41]]);
  // the opening number not graded yet: no result, never the last number's
  const { result: _r, verdict: _v, ...opened } = record.opened;
  assert.equal(savedRows({ lines: [{ ...record, opened }] }, ["A", "B"])[0].outcome, "No result");
});

test("a tracked market is one saved row at its first line, with every line it moved through", () => {
  const record = { book: "A", kind: "player_runs", player: "A Khan", line: 57.5, over: 2.1, under: 1.65, opened: { line: 57.5, over: 2.1, under: 1.65, at: "2026-12-07T06:00:00Z" } };
  const doc = { lines: [record], moves: { "player|runs|a khan": { kind: "player_runs", player: "A Khan", points: [
    { at: "2026-12-07T05:00:00Z", line: 22.5, over: 1.85, under: 1.85, score: "0 (0)", book: "A", result: 41, verdict: "over" },
    { at: "2026-12-07T05:20:00Z", line: 52.5, over: 1.9, under: 1.8, score: "30 (21)", book: "A", result: 41, verdict: "under" },
  ] } } };
  const [row, extra] = savedRows(doc, ["Pakistan", "England"], "props");
  assert.equal(extra, undefined);
  assert.deepEqual([row.line, row.outcome], [22.5, "41 · Over"]);
  assert.deepEqual(row.subLines.map((s) => [s.line, s.score, s.outcome]), [[22.5, "0 (0)", "41 · Over"], [52.5, "30 (21)", "41 · Under"]]);
  const [quote] = savedPropMarkets(doc, ["Pakistan", "England"]);
  assert.deepEqual([quote.line, quote.over, quote.book, quote.subLines.length], [22.5, 1.85, "A", 2]);
});

import {
  UI_HOLD_MS, keepLiveRow, filterLiveForTables, isDualLiveProp, isDualLiveFancy,
  partitionPropRows, partitionFancyRows, propOpened,
} from "@cricket/engine/inplay-lines.js";

test("keepLiveRow: dual drops on out/final/void or held ≥ 10m; solo keeps through settlement", () => {
  const now = Date.parse("2026-12-09T12:00:00Z");
  const heldAt = new Date(now - 5 * 60e3).toISOString();
  const heldOld = new Date(now - UI_HOLD_MS - 1).toISOString();
  assert.equal(keepLiveRow({ dual: true, state: "live", held: false, heldAt: null, now }), true);
  assert.equal(keepLiveRow({ dual: true, state: "out", held: false, heldAt: null, now }), false);
  assert.equal(keepLiveRow({ dual: true, state: "final", held: false, heldAt: null, now }), false);
  assert.equal(keepLiveRow({ dual: true, state: "live", held: true, heldAt, now }), true);
  assert.equal(keepLiveRow({ dual: true, state: "live", held: true, heldAt: heldOld, now }), false);
  assert.equal(keepLiveRow({ dual: false, state: "out", held: false, heldAt: null, now }), true);
  assert.equal(keepLiveRow({ dual: false, state: "final", held: false, heldAt: null, now }), true);
  assert.equal(keepLiveRow({ dual: false, state: "void", held: false, heldAt: null, now }), false);
  assert.equal(keepLiveRow({ dual: false, state: "live", held: true, heldAt: heldOld, now }), false);
  assert.equal(keepLiveRow({ dual: false, state: "out", held: true, heldAt: heldOld, now }), true);
});

test("filterLiveForTables drops dual live on out and keeps solo live through out", () => {
  const now = Date.parse("2026-12-09T12:00:00Z");
  const pre = { pid: "p1", player: "A", team: "T", stat: "runs", line: 30.5, inn: 0, match: "A vs B", home: "A", away: "B", start_utc: "2026-12-09T10:00:00Z", books: [{ source: "b", over: 1.9, under: 1.8 }] };
  const dualLive = { ...pre, line: 42.5, books: [{ source: "b", over: 1.9, under: 1.8, live: true, opened: 30.5 }] };
  const solo = { pid: "p2", player: "C", team: "T", stat: "runs", line: 25.5, inn: 0, match: "A vs B", home: "A", away: "B", start_utc: "2026-12-09T10:00:00Z", books: [{ source: "b", over: 2.0, under: 1.7, live: true, opened: 18.5 }] };
  const doc = { lines: [pre, dualLive, solo], fancy: [] };
  assert.equal(isDualLiveProp(doc.lines, dualLive), true);
  assert.equal(isDualLiveProp(doc.lines, solo), false);
  const out = filterLiveForTables(doc, (l) => ({ state: l.pid === "p1" || l.pid === "p2" ? "out" : "live" }), null, now);
  assert.ok(out.lines.some((l) => l.pid === "p1" && !l.books.some((b) => b.live))); // pre-match kept
  assert.ok(!out.lines.some((l) => l.pid === "p1" && l.books.some((b) => b.live))); // dual live dropped
  assert.ok(out.lines.some((l) => l.pid === "p2")); // solo kept for grade vs opened
});

test("filterLiveForTables drops dual fancy held past UI_HOLD_MS", () => {
  const now = Date.parse("2026-12-09T12:00:00Z");
  const heldAt = new Date(now - UI_HOLD_MS - 1000).toISOString();
  const pre = { key: "team_total_runs", team: "A", inn: 1, line: 160.5, over: 1.9, under: 1.8, home: "A", away: "B", start_utc: "2026-12-09T10:00:00Z" };
  const live = { ...pre, line: 180.5, live: true, held: true, heldAt, opened: 160.5 };
  const doc = { lines: [], fancy: [pre, live] };
  assert.equal(isDualLiveFancy(doc.fancy, live), true);
  const out = filterLiveForTables(doc, null, () => ({ state: "live" }), now);
  assert.equal(out.fancy.filter((f) => f.live).length, 0);
  assert.equal(out.fancy.filter((f) => !f.live).length, 1);
});

test("partitionPropRows / partitionFancyRows split by live", () => {
  assert.deepEqual(partitionPropRows([
    { quotes: [{ live: true }] },
    { quotes: [{ live: false }] },
    { quotes: [{ live: true }, { live: false }] },
  ]).inplay.length, 2);
  assert.deepEqual(partitionFancyRows([{ live: true }, { live: false }, {}]).pre.length, 2);
});

test("propOpened reads the live book's opened stamp", () => {
  assert.equal(propOpened({ books: [{ live: true, opened: 22.5 }, { live: true, opened: 30.5 }] }), 22.5);
  assert.equal(propOpened({ books: [{ over: 1.9 }] }), null);
});
