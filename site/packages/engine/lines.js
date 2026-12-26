// Bookmaker / exchange lines for a player (value_bets/out/book_lines.json): which line is "the" line and how the market prices it.
// Prices are decimal back prices as published. Optional `expected` / `model_prob` are the pipeline NB fit, copied through
// when present and omitted when the model did not fit that line. Pure functions, unit-tested.
import { bookDisplayName, bookLogoStem } from "./books.js";
import { SAME_SIDE, canonFmt, isMultiDay, genderClash, genderOf, WOMEN_TAG } from "./util.js";

export const BOOK_NAMES = { bet365: "bet365", smarkets: "Smarkets", betfair: "Betfair", matchbook: "Matchbook", polymarket: "Polymarket" };
/** Display name for a feed source: stem books via books.js (handles moviodds_bet365, FairWin247 Premium, …); exchanges via BOOK_NAMES. */
export const bookName = (src) => (bookLogoStem(src) ? bookDisplayName(src) : (BOOK_NAMES[src] || BOOK_NAMES[String(src || "").toLowerCase()] || src));

/** How long the player page and Hot props keep a limited-overs match after it starts (24 hours). A Test stays 6 days so a match in play is not dropped. */
export const BOOK_KEEP_MS = 24 * 3600e3;
export const TEST_KEEP_MS = 6 * 24 * 3600e3;
export const keepMsFor = (fmt) => (fmt === "Test" || fmt === "FC" ? TEST_KEEP_MS : BOOK_KEEP_MS);

/** How far a book's start may be from a fixture's or the live feed's: 14 h, but a Test is priced day by day so any day of it is the same match. */
export const BOOK_WINDOW_MS = 14 * 3600e3;
export const sameMatchWindow = (fmt) => (fmt === "Test" || fmt === "FC" ? TEST_KEEP_MS : BOOK_WINDOW_MS);
/** True when formats agree, or either is unknown. Bilateral tour legs (T20 / ODI / Test) never match each other; Hundred / T10 / O60 are other tournaments and never mix either. */
export function sameFmt(...fmts) {
  const known = fmts.map(canonFmt).filter(Boolean);
  return known.length < 2 || known.every((f) => f === known[0]);
}

/**
 * How far two starts may be and still be the same match. Distinct formats → 0 (never).
 * Same Test/FC (or Test + unknown) → 6 days for day-by-day restamps; otherwise 14 h.
 * Callers should still check `sameFmt` first; returning 0 here is the backstop for T20/ODI/Test tours.
 */
export function sameMatchWindowFor(...fmts) {
  if (!sameFmt(...fmts)) return 0;
  return sameMatchWindow(fmts.some((f) => { const c = canonFmt(f); return c === "Test" || c === "FC"; }) ? "Test" : (fmts.map(canonFmt).find(Boolean) || ""));
}

/** How much earlier than our start a listing that states no format may be dated (books have dated a tour game a day early). */
export const BOOK_EARLY_MS = 36 * 3600e3;

/**
 * Whether a book's start `bookT` can belong to the match that starts at `t`: within 14 h either side, six days for a Test or first-class match, which is priced
 * again on its later days. The six days reach back from our start only for a listing that says it is a Test / FC (a source may move a Test's start to its next
 * day): one with no format dated days before the match is the sides' earlier, shorter game, not this one (a listing of 13 December is not the game of the 17th).
 */
export function bookTimeFits(bookT, t, matchFmt, bookFmt) {
  const window = sameMatchWindowFor(matchFmt, bookFmt);
  const early = canonFmt(bookFmt) ? window : Math.min(window, BOOK_EARLY_MS);
  return bookT - t > -early && bookT - t < window;
}

/** The market's no-vig probability of the over, from one book's two prices (null if either is missing). */
export function overProb(over, under) {
  if (!(over > 1) || !(under > 1)) return null;
  const a = 1 / over, b = 1 / under;
  return a / (a + b);
}

/** Average no-vig over-probability across the books pricing a line. */
export function lineProb(books) {
  const ps = books.map((b) => overProb(b.over, b.under)).filter((p) => p != null);
  return ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : null;
}

/** The scope of a line: 0 for the whole match (every line published before innings lines existed), 1 or 2 for the player's own side's first or second innings (a Test only). */
export const lineScope = (l) => l?.inn || 0;
/** Player-page switch copy (full words). List badges use the short `SCOPE_TAG` / `scopeTag` forms. */
export const SCOPE_LABEL = ["Both innings", "1st innings", "2nd innings"];
/** Short Test scope on every list (props + fancy): CMM = complete match, 1st/2nd INN = that side innings. Empty for other formats. */
export const SCOPE_TAG = ["CMM", "1st INN", "2nd INN"];
/** The tag a Test line carries on prop/fancy lists. Empty for any other format. Same short forms as fancy `innTag`. */
export const scopeTag = (fmt, inn) => (!isMultiDay(fmt) ? "" : SCOPE_TAG[inn || 0]);

/**
 * Each book's own line and over price for one player and stat, from `bookLinesFor(...).lines`: [{ source, name, line, over, under, best }], one per book, so a row can show who
 * quotes what (books rarely agree on the line). A book that lists several lines gives the one its own prices put closest to evens (a tie goes to the lower line); a book with no
 * over price is left out. Sorted by line, then the higher over price, then name. With 2+ books `best` marks the friendliest quote for the over: the lowest line and, at that line, the
 * highest price (every book tied on both); a lower line at a worse price is still marked, the row shows both numbers.
 */
export function bookQuotes(lines) {
  const far = (q) => Math.abs((overProb(q.over, q.under) ?? 0.5) - 0.5);
  const mine = new Map(), unders = new Map();
  const liveOf = (b) => b.live ? { live: true, ...(b.held ? { held: true, ...(b.heldAt ? { heldAt: b.heldAt } : {}) } : {}), ...(b.opened != null ? { opened: b.opened } : {}) } : {};
  for (const l of lines || []) for (const b of l.books || []) {
    if (!(b.over > 1)) {
      // an exchange's No sits on its own line (under L - 0.5 where its Yes is over L' - 0.5): the friendliest under (the highest line) is shown beside the over
      if (b.under > 1 && !(unders.get(b.source)?.line >= l.line)) unders.set(b.source, { line: l.line, price: b.under, ...liveOf(b) });
      continue;
    }
    const q = { source: b.source, name: bookName(b.source), line: l.line, over: b.over, under: b.under > 1 ? b.under : null, ...liveOf(b), ...(b.moved ? { moved: b.moved } : {}) };
    const cur = mine.get(b.source);
    if (!cur || far(q) < far(cur) - 1e-9 || (Math.abs(far(q) - far(cur)) <= 1e-9 && q.line < cur.line)) mine.set(b.source, q);
  }
  for (const [source, u] of unders) {
    const q = mine.get(source);
    if (q && q.under == null) q.underAt = u;
    else if (!q) mine.set(source, { source, name: bookName(source), line: u.line, over: null, under: u.price, underOnly: true, ...(u.live ? { live: true, ...(u.held ? { held: true, ...(u.heldAt ? { heldAt: u.heldAt } : {}) } : {}) } : {}) });
  }
  const out = [...mine.values()].sort((a, b) => (a.over == null) - (b.over == null) || a.line - b.line || (b.over ?? 0) - (a.over ?? 0) || a.name.localeCompare(b.name)); // under-only quotes last
  return out.map((q) => ({ ...q, best: out.length > 1 && q.over != null && q.line === out[0].line && q.over === out[0].over }));
}

/**
 * The lines on offer for this player and stat in this format, for the match `ofBookMatch` picks (nearest open, or the one a shared link named via `prefer`), in one scope.
 * `inn` is 0 for the whole match's lines (the default: what every caller that does not chart one innings wants), 1 or 2 for a Test's first or second innings: a
 * first-innings line is a different bet from a match total and is never mixed into it. The match is the one any scope prices under that pick, so the scopes of one
 * page are always one match's. `prefer` is `{ start?, line? }` from the player URL (a fixture row's kick-off and/or the line it opened with).
 * Returns null when there are none, else { match, competition, start_utc, lines: [{line, books, prob}], main } where `main` is the line priced closest to evens
 * (the line a book hangs as "the" line), ties going to the lower line.
 * @param {{ start?: string, line?: number, stat?: string } | null} [prefer]
 */
export function bookLinesFor(doc, pid, stat, fmt, now = Date.now(), graceMs = 3 * 3600e3, inn = 0, prefer = null) {
  const all = openLines(doc, pid, stat, fmt, now, graceMs);
  if (!all.length) return null;
  const here = ofBookMatch(all, prefer).filter((l) => lineScope(l) === inn);
  if (!here.length) return null;
  const byLine = new Map();
  for (const l of here) {
    const g = byLine.get(l.line) || { line: l.line, books: [] };
    g.books.push(...(l.books || []));
    if (Number.isFinite(l.expected)) g.expected = l.expected;
    if (Number.isFinite(l.model_prob)) g.model_prob = l.model_prob;
    byLine.set(l.line, g);
  }
  const mine = [...byLine.values()].map((l) => ({ ...l, prob: lineProb(l.books) })).sort((a, b) => a.line - b.line);
  const ref = here.reduce((a, l) => (startOf(l) < startOf(a) ? l : a));
  const scored = mine.filter((l) => l.prob != null), withOver = mine.filter((l) => l.books.some((b) => b.over > 1)); // a line is "the" line by its over: an under-only line (an exchange's No) is never the main one while an over is priced
  const main = (scored.length ? scored : withOver.length ? withOver : mine).reduce((best, l) => (best == null || Math.abs((l.prob ?? 0.5) - 0.5) < Math.abs((best.prob ?? 0.5) - 0.5) - 1e-9 ? l : best), null);
  return { match: ref.match, competition: ref.competition, start_utc: ref.start_utc, team: ref.team, inn, result: ref.result ?? null, book_name: ref.book_name || "", lines: mine, main }; // `team`: the side the book files him under; `book_name`: the spelling the books print; `result`: the archive file's stored number when this line has one
}

const startOf = (l) => (l.start_utc ? Date.parse(l.start_utc) : Infinity);

/**
 * The open lines of one match: by default the soonest still in the keep window (plus any other stamp of the same two sides within the book window).
 * When a player is priced on two games of the same format at once (NZ ODI and a Ford Trophy List A), a shared link from one of them must not land on the other:
 * `prefer.start` (the fixture's kick-off) wins when it is within the book window of some open line; else `prefer.line` picks the match that prices that exact line;
 * else the soonest. Books stamp one fixture minutes apart, so those stamps stay one match via `sameBookMatch`.
 * @param {object[]} lines
 * @param {{ start?: string, line?: number, stat?: string } | null} [prefer]
 */
export function ofBookMatch(lines, prefer = null) {
  if (!lines.length) return [];
  let anchor = null;
  const preferStart = prefer?.start ? Date.parse(prefer.start) : NaN;
  if (Number.isFinite(preferStart)) {
    // exact kick-off, or another stamp of the same fixture a few minutes off — not a different game hours away
    const exact = lines.find((l) => startOf(l) === preferStart);
    if (exact) anchor = exact;
    else {
      const near = lines.reduce((best, l) => (!Number.isFinite(startOf(l)) ? best : !best || Math.abs(startOf(l) - preferStart) < Math.abs(startOf(best) - preferStart) ? l : best), null);
      if (near && Math.abs(startOf(near) - preferStart) < 2 * 3600e3) anchor = near;
    }
  }
  if (!anchor && prefer?.line != null && Number.isFinite(+prefer.line)) {
    const want = +prefer.line;
    const hit = lines.filter((l) => Math.abs(l.line - want) < 0.01);
    if (hit.length) {
      const first = Math.min(...hit.map(startOf));
      anchor = hit.find((l) => startOf(l) === first);
    }
  }
  if (!anchor) {
    const first = Math.min(...lines.map(startOf));
    anchor = lines.find((l) => startOf(l) === first);
  }
  return lines.filter((l) => sameBookMatch(l, anchor));
}

/** Same two sides, same format, starts within the book window. Falls back to an exact start when a row has no pair of names. */
function sameBookMatch(a, b) {
  if (b?.home && b?.away) return sameFixture(a, { a: b.home, b: b.away, start: b.start_utc, fmt: b.fmt });
  const [p, q] = String(b?.match || "").split(/\s+vs\s+/i);
  if (!q) return startOf(a) === startOf(b);
  return sameFixture(a, { a: p, b: q, start: b.start_utc, fmt: b.fmt });
}

/** The player's lines that are still open (the match has not started more than `graceMs` ago) in this format, every stat and scope. */
function openPlayerLines(doc, pid, fmt, now, graceMs) {
  return (doc?.lines || []).filter((l) => l.pid === pid && l.fmt === fmt && l.books?.length && (!l.start_utc || Date.parse(l.start_utc) > now - graceMs));
}

/** The player's lines that are still open for this stat and format, in every scope. */
function openLines(doc, pid, stat, fmt, now, graceMs) {
  return openPlayerLines(doc, pid, fmt, now, graceMs).filter((l) => l.stat === stat);
}

/**
 * Stats a book prices for this player in this format, on the same match `bookLinesFor` picks. Empty when none
 * (the player page then hides the prop-category chips instead of offering a median line as if it were listed).
 * `prefer` is the same `{ start?, line? }` the lines helper takes, so the prop rail and the kit stay on one match.
 * @param {{ start?: string, line?: number, stat?: string } | null} [prefer]
 */
export function bookStatsFor(doc, pid, fmt, now = Date.now(), graceMs = 3 * 3600e3, prefer = null) {
  const all = openPlayerLines(doc, pid, fmt, now, graceMs);
  if (!all.length) return [];
  return [...new Set(ofBookMatch(all, prefer).map((l) => l.stat))];
}

/**
 * The scopes the books price this player's stat in, for the same match `bookLinesFor` picks: a sorted list of 0 (the whole match), 1 and 2 (a Test's first and second
 * innings). Empty when there are no lines. The player page offers a switch between them.
 * @param {{ start?: string, line?: number, stat?: string } | null} [prefer]
 */
export function bookScopesFor(doc, pid, stat, fmt, now = Date.now(), graceMs = 3 * 3600e3, prefer = null) {
  const all = openLines(doc, pid, stat, fmt, now, graceMs);
  if (!all.length) return [];
  return [...new Set(ofBookMatch(all, prefer).map(lineScope))].sort((a, b) => a - b);
}

/**
 * The format the books have a line out for this player in (the nearest match that has not started more than `graceMs` ago; lines for `stat` first), or null.
 * A player page with no format in its link opens on this one, so a Test-priced batter is not shown in T20 where no book has a line.
 */
export function bookFormatFor(doc, pid, stat = "", now = Date.now(), graceMs = 3 * 3600e3) {
  const open = (doc?.lines || []).filter((l) => l.pid === pid && l.books?.length && (!l.start_utc || Date.parse(l.start_utc) > now - graceMs));
  const pool = stat && open.some((l) => l.stat === stat) ? open.filter((l) => l.stat === stat) : open;
  if (!pool.length) return null;
  return pool.reduce((a, l) => (startOf(l) < startOf(a) ? l : a)).fmt;
}

/** Team-name key shared by the schedule and the bookmaker feed: case, "(W)" / "Women" and punctuation ignored. */
const teamKeys = new Map(); // a name's key never changes; matching asks for it once per line per fixture
export const teamKey = (n) => {
  const s = String(n || "");
  let key = teamKeys.get(s);
  if (key !== undefined) return key;
  const k = s.toLowerCase().replace(WOMEN_TAG, "").replace(/[^a-z0-9]/g, "");
  key = SAME_SIDE[k] || k;
  if (teamKeys.size > 5000) teamKeys.clear();
  teamKeys.set(s, key);
  return key;
};

/** Are two fixture ids (`date-team-v-team`) the same match? A side the books name differently ("...-dolphins-v-boland" / "...-dolphins-v-rocks") is one side (`SAME_SIDE`), so an old link still opens the page. */
export function sameFixtureId(a, b) {
  const key = (id) => {
    const m = /^(\d{4}-\d{2}-\d{2})-(.+?)-v-(.+)$/.exec(String(id || ""));
    return m ? [m[1], ...[m[2], m[3]].map((s) => SAME_SIDE[s.replace(/-/g, "")] || s.replace(/-/g, ""))].join("|") : null;
  };
  return !!key(a) && key(a) === key(b);
}

/** How far a book's start may be from a fixture's: 14 h, but a Test is priced day by day (each day's list carries that day's start), so any day of it is the same match. */
export const bookWindow = (fixture) => sameMatchWindow(fixture?.fmt);

function startMs(fixture) {
  if (Number.isFinite(fixture?.startMs)) return fixture.startMs;
  return fixture?.start ? Date.parse(fixture.start) : NaN;
}

function fmtFromText(t) {
  const s = String(t || "").toLowerCase();
  if (/\bt10\b/.test(s) || (/\b10[- ]overs?\b/.test(s) && !/t20/.test(s))) return "T10";
  if (/\bthe hundred\b|\b100[- ]?balls?\b/.test(s)) return "Hundred";
  if (/\b60[- ]overs?\b/.test(s)) return "O60";
  if (/\b40[- ]overs?\b/.test(s)) return "O40";
  if (/\btest\b|first class|first-class/.test(s)) return "Test";
  if (/\bt20\b|twenty20/.test(s)) return "T20";
  if (/\bodi\b|one-day|one day|list a|50[- ]over/.test(s)) return "ODI";
  return "";
}

function sidesOf(line) {
  if (line?.home && line?.away) return [teamKey(line.home), teamKey(line.away)];
  const [p, q] = String(line?.match || "").split(/\s+vs\s+/i);
  return q ? [teamKey(p), teamKey(q)] : ["", ""];
}

/** Format on the line, or inferred from competition text / a player-prop on the same kick-off (fancy rows did not always carry fmt). */
export function lineFmt(line, doc) {
  if (line?.fmt) return canonFmt(line.fmt);
  const fromText = fmtFromText(`${line?.competition || ""} ${line?.league || ""} ${line?.match || ""}`);
  if (fromText) return fromText;
  const start = line?.start_utc, [home] = sidesOf(line);
  if (!start || !home) return "";
  const peer = (doc?.lines || []).find((l) => l.fmt && l.start_utc === start && sidesOf(l).includes(home));
  return peer ? canonFmt(peer.fmt) : "";
}

// New Zealand's men and women play the same six sides on the same day and the books do mark the women, so there an unmarked line is the men's.
const NZ_SIDES = new Set(["auckland", "wellington", "otago", "canterbury", "centralstags", "northernbrave"]);

/** Same two sides, same format, starts within the book window. A T20 in a Test series must not price the Test. */
export function sameFixture(line, fixture, doc) {
  const a = teamKey(fixture?.a), b = teamKey(fixture?.b);
  if (!a || !b) return false;
  const [x, y] = sidesOf(line);
  if (!x || !y || !((x === a && y === b) || (x === b && y === a))) return false;
  if (fixture.gender && (genderClash(fixture, line) || (NZ_SIDES.has(a) && NZ_SIDES.has(b) && (genderOf(line) === "female") !== (fixture.gender === "female")))) return false;
  const lf = lineFmt(line, doc), ff = canonFmt(fixture?.fmt);
  if (!sameFmt(lf, ff)) return false;
  const t = startMs(fixture), u = line?.start_utc ? Date.parse(line.start_utc) : NaN;
  if (!Number.isFinite(t) || !Number.isFinite(u)) return true;
  return bookTimeFits(u, t, ff, lf);
}

// Older F/G snapshots and archived closing lines lost the stated overs; never score them as innings totals.
const LEGACY_SESSION_TOTAL_SOURCES = new Set(["feedf_f", "feedg_f", "fairwin247 fancy", "bc.game"]);
export const trustedFancyScope = (line) => !(line?.key === "team_total_runs" && line.scope === "team" && line.bat_first
  && LEGACY_SESSION_TOTAL_SOURCES.has(String(line.source || "").toLowerCase()));

/** Which bookmaker sections this fixture can show. `props` = two-sided player lines; `fancy` = match/team totals. */
export function fixtureBooks(doc, fixture) {
  const props = (doc?.lines || []).some((l) => l.books?.length && sameFixture(l, fixture, doc));
  const fancy = (doc?.fancy || []).some((l) => trustedFancyScope(l) && sameFixture(l, fixture, doc));
  return { props, fancy };
}

/** `fixtureBooks` counting only pre-match rows: an in-play row (`live`) of a started match is no reason to skip the archive, which holds the lines priced before the start. */
export function preMatchBooks(doc, fixture) {
  return fixtureBooks(doc && { ...doc, lines: (doc.lines || []).filter((l) => !l.books?.every((b) => b.live)), fancy: (doc.fancy || []).filter((l) => !l.live) }, fixture);
}

/**
 * The bookmaker's over/under line(s) for a match fancy market (`doc.fancy`, see src/value_bets/fancy.py) on a fixture: same two teams,
 * same format, start times within the book window. `team` picks a team-total market; omit it for whole-match markets. `inn` is 0 for the whole match
 * (the lines a team's match total is charted against) or 1 / 2 for one innings of a Test: a team's first-innings total is not its match total and never appears among them.
 * Returns [{ line, over, under, source, bat_first }] sorted by line. `bat_first` is a fancy side run line that voids if that side bowls first (premium fours / sixes are not tagged).
 */
export function fancyFor(doc, fixture, key, team = null, inn = 0, live = null) {
  const bf = key.endsWith("_bf"), base = bf ? key.slice(0, -3) : key; // `team_total_runs_bf`: only the lines that void when the side bowls first; the plain key: only those that stand either way
  return (doc?.fancy || []).filter((l) => {
    if (!trustedFancyScope(l) || l.key !== base || !!l.bat_first !== bf || lineScope(l) !== inn || (team ? teamKey(l.team) !== teamKey(team) : l.scope !== "match")) return false;
    if (live !== null && !!l.live !== live) return false; // true: only the live lines, false: only the pre-match ones, null: both
    return sameFixture(l, fixture, doc);
  }).map((l) => ({ line: l.line, over: l.over, under: l.under, source: l.source, bat_first: !!l.bat_first, ...(l.live ? { live: true, ...(l.opened != null ? { opened: l.opened } : {}) } : {}), ...(l.moved ? { moved: l.moved } : {}) })).sort((x, y) => x.line - y.line);
}

/**
 * The doc with each pre-match line a source moved (`doc.moves`, written by `track_moves` in src/value_bets/booklines.py) stamped `moved: { from, to, at, n }` on that source's entry:
 * `books[i]` of a player line, the row itself for a fancy line. Only the line the source quotes now carries it, and only before the match starts (a started match's lines are held and in-play
 * ones are not moves). Nothing is priced or changed: the rows read `moved` to show "was 16.5".
 */
export function withMoves(doc, now = Date.now()) {
  const moves = (doc?.moves || []).filter((m) => m && m.line != null && m.open != null && m.start_utc && Date.parse(m.start_utc) > now);
  if (!moves.length) return doc;
  const lineKey = (m, src, kind, line) => [m.match, m.pid, m.stat, m.inn || 0, src, kind, line].join("|");
  const fancyKey = (m, src, kind, line) => [m.match, m.key, m.scope, m.team || "", m.inn || 0, src, kind, line].join("|");
  const by = new Map(moves.map((m) => [m.t === "fancy" ? fancyKey(m, m.source, m.kind, m.line) : lineKey(m, m.source, m.kind, m.line), { from: m.open, to: m.line, at: m.at, n: m.n }]));
  const lines = (doc.lines || []).map((l) => {
    if (!l.books?.some((b) => by.has(lineKey({ match: l.match, pid: l.pid || l.player, stat: l.stat, inn: l.inn }, b.source, b.kind, l.line)))) return l;
    return { ...l, books: l.books.map((b) => { const m = by.get(lineKey({ match: l.match, pid: l.pid || l.player, stat: l.stat, inn: l.inn }, b.source, b.kind, l.line)); return m ? { ...b, moved: m } : b; }) };
  });
  const fancy = (doc.fancy || []).map((l) => { const m = by.get(fancyKey({ match: l.match, key: l.key, scope: l.scope, team: l.team, inn: l.inn }, l.source, l.kind, l.line)); return m && !l.live ? { ...l, moved: m } : l; });
  return { ...doc, lines, fancy };
}

/** The moves that belong to a fixture (`sameFixture`), for a card's "lines moved" mark; each `{ ..., open, line }`, newest first. */
export function fixtureMoves(doc, fixture, now = Date.now()) {
  return (doc?.moves || []).filter((m) => m && m.open != null && m.line != null && Date.parse(m.start_utc) > now && sameFixture(m, fixture, doc)).sort((a, b) => (b.at || "").localeCompare(a.at || ""));
}

/** "H Kerr fours" / "NZ total sixes": the market a move is on, in words (`statLabel` names a player stat). */
export function moveLabel(m, statLabel = (k) => k) {
  const words = (k) => k.replace(/_bf$/, "").replace(/^(team|match)_/, "").replace(/_/g, " ");
  return (m.t === "line" ? `${m.player ?? ""} ${String(statLabel(m.stat || "") || "").toLowerCase()}` : `${m.team ? `${m.team} ` : ""}${words(m.key || "")}`).trim();
}

/** One market, however many sources moved it: the first (latest) move of each, so a line two books moved shows once. */
export function distinctMoves(moves) {
  const seen = new Set(), out = [];
  for (const m of moves) {
    const k = `${m.t}|${m.player ?? m.key}|${m.stat ?? ""}|${m.team ?? ""}`;
    if (!seen.has(k)) { seen.add(k); out.push(m); }
  }
  return out;
}

/** A price counts as moved on the tape once its implied chance changed by 3 points (1.67 to 1.76); less is a book's own noise. */
const PRICE_STEP = 0.03;
/**
 * The site-wide tape of moves, from a doc that `withMoves` stamped: `what: "line"` where a source's line moved, `what: "price"` where its over price did at the same line (`doc.price_moves`, by
 * `PRICE_STEP` or more). Only while that source still quotes it and before the match starts, one per market (a line move before a price move, then the latest), newest first (the bigger share of
 * the old number first among those of one run). `{ what, t, match, start_utc, ..., line, from, to, at }`.
 */
export function tickerMoves(doc, now = Date.now(), max = 24) {
  const by = new Map(), quoted = new Set();
  const market = (t, l) => [t, l.match, l.start_utc, l.pid || l.player || l.key, l.stat || l.scope, l.team || "", l.inn || 0].join("|");
  const add = (what, t, l, moved) => {
    if (!moved || moved.from === moved.to || !(Date.parse(l.start_utc) > now)) return;
    const k = market(t, l), had = by.get(k);
    if (had && (had.what !== what || (moved.at || "") <= (had.at || ""))) return; // line moves are added first
    const { pid, player, stat, key, team, inn, fmt, match, start_utc, line } = l;
    by.set(k, { what, t, pid, player, stat, key, team, inn, fmt, match, start_utc, line, from: moved.from, to: moved.to, at: moved.at });
  };
  const see = (t, l, b) => { if (b.live || l.live) return; quoted.add([market(t, l), b.source, b.kind, l.line, b.over].join("|")); add("line", t, l, b.moved); };
  for (const l of doc?.lines || []) for (const b of l.books || []) see("line", l, b);
  for (const l of doc?.fancy || []) see("fancy", l, l);
  for (const m of doc?.price_moves || []) {
    if (!(m?.open > 1 && m.price > 1) || Math.abs(1 / m.open - 1 / m.price) < PRICE_STEP) continue;
    if (quoted.has([market(m.t, m), m.source, m.kind, m.line, m.price].join("|"))) add("price", m.t, m, { from: m.open, to: m.price, at: m.at });
  }
  const share = (m) => Math.abs(m.to - m.from) / Math.max(1, Math.abs(m.from));
  return [...by.values()].sort((a, b) => (b.at || "").localeCompare(a.at || "") || share(b) - share(a)).slice(0, max);
}

/** The best price of a side among the books quoting it, or null when none does (an exchange quotes Yes and No on lines a gap apart, so a line can be one-sided). */
const bestPrice = (books, side) => { const p = books.map((b) => b[side]).filter((x) => x > 1); return p.length ? Math.max(...p) : null; };

/** The lines of a market (from `fancyFor`) as {line, books}: every book that prices it, lowest line first, and per line the best over and the best under among them. */
export function fancyByLine(entries) {
  const by = new Map();
  for (const e of entries || []) by.set(e.line, [...(by.get(e.line) || []), e]);
  return [...by.entries()].sort((x, y) => x[0] - y[0]).map(([line, books]) => ({
    line, books: [...books].sort((x, y) => bookName(x.source).localeCompare(bookName(y.source))),
    over: bestPrice(books, "over"), under: bestPrice(books, "under"),
  }));
}

/**
 * The lines a fancy market's headline shows, from `fancyByLine`: the first line priced on both sides; else, where an exchange quotes Yes and No on lines a gap apart, the first line
 * with an over price and the first with an under price, each on its own line. Either can be null.
 */
export function fancyHeadline(lines) {
  const all = lines || [];
  const two = all.find((l) => l.over != null && l.under != null);
  return { over: two ?? all.find((l) => l.over != null) ?? null, under: two ?? all.find((l) => l.under != null) ?? null };
}

const EVEN = [0.42, 0.58], GAP = { runs: 15, boundaries: 3, fours: 3, sixes: 2, wickets: 2, points: 20 }, RATIO = 1.8, MAX_INNINGS_WICKETS = 4.5;
const OLD_WHOLE_STATS = ["sixes", "wickets"], OLD_WHOLE_BEFORE = "2026-12-27";
function oldWhole(lines, start) {
  const old = (x) => x.inn === 1 && OLD_WHOLE_STATS.includes(x.stat) && !!(x.start_utc || start) && String(x.start_utc || start).slice(0, 10) < OLD_WHOLE_BEFORE;
  if (!lines.some(old)) return lines;
  const out = [], at = new Map();
  for (let x of lines) {
    if (old(x)) { const { inn: _inn, ...rest } = x; x = { ...rest, whole: true }; }
    if (x.inn || !OLD_WHOLE_STATS.includes(x.stat)) { out.push(x); continue; }
    const k = `${x.match}|${x.start_utc}|${x.pid || x.player}|${x.stat}|${x.line}`;
    if (!at.has(k)) { at.set(k, out.length); out.push(x); continue; }
    const y = out[at.get(k)], have = new Set((y.books || []).map((b) => `${b.source}|${b.kind}`));
    out[at.get(k)] = { ...y, books: [...(y.books || []), ...(x.books || []).filter((b) => !have.has(`${b.source}|${b.kind}`))] };
  }
  return out;
}
const evenMoney = (b) => { if (!b.over || !b.under) return false; const p = (1 / b.over) / (1 / b.over + 1 / b.under); return p >= EVEN[0] && p <= EVEN[1]; };

/** An archive file's lines without whole-match numbers filed under an innings (`scoped` in src/cricket_site/linescope.py, same rule and the reasons for it). */
export function scopedLines(all = [], start = null) {
  const lines = oldWhole(all, start);
  const who = (x) => `${x.match}|${x.start_utc}|${x.pid || x.player}|${x.stat}`, middle = new Map(), whole = new Map();
  const least = (map, k, v) => map.set(k, Math.min(map.get(k) ?? v, v));
  for (const x of lines) for (const b of x.books || []) {
    if (x.inn && evenMoney(b)) least(middle, `${who(x)}|${x.inn}`, x.line);
    if (x.whole) least(whole, `${who(x)}|${b.source}`, x.line);
  }
  const wrong = (x, b) => {
    const full = whole.get(`${who(x)}|${b.source}`);
    if (x.inn === 1 && full != null && x.line >= 0.8 * full) return true;
    if (!evenMoney(b)) return false;
    if (x.stat === "wickets" && x.line >= MAX_INNINGS_WICKETS) return true;
    const low = middle.get(`${who(x)}|${x.inn}`) ?? x.line;
    return x.line >= RATIO * low && x.line - low >= (GAP[x.stat] ?? 3);
  };
  return lines.flatMap((x) => {
    const books = x.books || [], keep = x.inn ? books.filter((b) => !wrong(x, b)) : books;
    if (keep.length === books.length) return [x];
    return keep.length ? [{ ...x, books: keep }] : [];
  });
}

/** A fixture id as the schedule makes it (start date + team slugs): the only thing the archive is asked for, so a link cannot name another path. */
export const isFixtureId = (id) => /^\d{4}-\d{2}-\d{2}-[a-z0-9]+(-[a-z0-9]+)*$/.test(String(id));

/**
 * The fixture an archive file (value_bets/archive, see src/value_bets/archive.py) stands for: the schedule row it was filed with, else one made from the books' own names.
 * `teamIx(name, gender)` gives the data's index for a team (-1 if unknown). A match that began long ago (24 h; 6 days for a Test) is Completed; one that began within the keep window is
 * Started (the archive holds no word that play is on, so never Live: same as the builder's stop-gap rows).
 */
export function archiveFixture(entry, teamIx, now = Date.now()) {
  if (!entry?.id) return null;
  const [pa, pb] = String(entry.match || "").split(/\s+vs\s+/i);
  const f = entry.fixture || { start: entry.start_utc, fmt: entry.lines?.[0]?.fmt || "", gender: [entry, ...(entry.lines || []), ...(entry.fancy || [])].some((r) => genderOf(r) === "female") ? "female" : "male", a: pa, b: pb, venue: "", series: entry.competition || "" };
  const age = now - Date.parse(f.start);
  return { ...f, id: entry.id, a_ix: teamIx?.(f.a, f.gender) ?? -1, b_ix: teamIx?.(f.b, f.gender) ?? -1, status: age > keepMsFor(f.fmt) ? "Completed" : age > 0 ? "Started" : "", result: "", source: "archive" };
}

/**
 * The book doc with an archived match's lines and fancy lines added, for the sections that match has none of in the doc (the live file lets a match go a day and a half
 * after the start; the archive keeps it for good). Lines come back with the match, competition and start the file holds once, and with `result` when the file stored what
 * the player did (`results`, written by the server once the match was over): an old fixture page then needs no live feed and no name matching. `events` are left out: they
 * decide which fixtures the home page lists, and an old match must not come back there.
 */
export function withArchive(doc, entry) {
  const fx = archiveFixture(entry);
  if (!fx) return doc;
  const have = preMatchBooks(doc, fx), shared = { match: entry.match, competition: entry.competition, start_utc: entry.start_utc };
  const rkey = (x) => `${x.pid}|${x.stat}|${lineScope(x)}`; // a first-innings result is not the match total's
  const done = new Map((entry.results || []).map((r) => [rkey(r), r.value]));
  const archived = (l) => (done.has(rkey(l)) ? { ...l, ...shared, result: done.get(rkey(l)) } : { ...l, ...shared });
  // a match the price file still holds keeps its own lines, with the stored results put on them
  const settled = (l) => (done.has(rkey(l)) && sameFixture(l, fx, doc) ? { ...l, result: done.get(rkey(l)) } : l);
  return { ...doc, lines: have.props ? (done.size ? doc.lines.map(settled) : doc.lines) : [...(doc?.lines || []), ...scopedLines(entry.lines, entry.start_utc).map(archived)], fancy: have.fancy ? doc?.fancy : [...(doc?.fancy || []), ...(entry.fancy || [])] };
}
