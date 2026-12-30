// Hot props rows: one priced line scored against the player's history (hit rate over the last 5 / 10 games, this year, against the opponent, at the ground). One definition, used by the
// phone's scoring loop (mobile/src/lib/hot.ts), by the build-time script that publishes the result (site/scripts/hot-rows.mjs, docs/PROJECT_GUIDE.md 5.11) and by the phone again to read
// that file back (`seedRow`). Plain ESM, no DOM. History numbers are the engine's (`runPlan`, `windowRate`). Optional `expected` / `model_prob` are copied from the book line when the
// pipeline NB model fitted it; they are omitted otherwise and are never invented here.
import { bookLinesFor, bookName, bookQuotes, keepMsFor, lineScope, sameFixture } from "./lines.js";
import { teamKey } from "./live.js";
import { sameVenue } from "./markets.js";
import { resolvePlayerLabel } from "./player-label.js";
import { runPlan } from "./plan.js";
import { barState, windowRate, gameOfMatch } from "./windows.js";
import { WOMEN_TAG } from "./util.js";

export const norm = (n) => String(n || "").toLowerCase().replace(WOMEN_TAG, "").replace(/[^a-z0-9]/g, "");

/** One chip per match: a Test's day-by-day book starts share a chip; a limited-overs line groups by UTC date so two books a few minutes apart are one fixture, not two kick-offs. */
export function matchChipId(match, start, fmt) {
  const [a, b] = String(match).split(/\s+vs\s+/i);
  const pair = [teamKey(a), teamKey(b)].sort().join("|");
  const day = String(start || "").slice(0, 10);
  return fmt === "Test" || fmt === "FC" ? `${pair}|${fmt}` : `${pair}|${day}`;
}

/** A live line is a row of its own beside the pre-match one (that stays: it is the bet we settle). */
export const isLiveLine = (l) => !!l.books?.some((x) => x.live);
/** Every in-play quote of a row is one no book offers right now (`holdLines`): the row is marked Suspended. */
export const isHeld = (quotes) => { const live = (quotes || []).filter((q) => q.live); return live.length > 0 && live.every((q) => q.held); };

// Live totals can quote an over and an under on different thresholds. Keep each threshold with its own prices.
const separateLiveThreshold = (stat, live) => live && (stat === "balls" || stat === "boundaries");

/** One row per player, stat, match, innings scope and kind of line (pre-match or live): the key a scored row is kept under. */
export const lineKey = (l) => {
  const live = isLiveLine(l);
  return lineKeyOf(l, l.start_utc, live, lineScope(l));
};

/** Same identity as the book line, recovered from a scored row. */
export const rowLineKey = (r) => lineKeyOf(r, r.start, r.quotes?.some((q) => q.live), r.inn || 0);

function lineKeyOf(row, start, live, inn) {
  const key = [row.pid, row.stat, row.fmt, matchChipId(row.match, start, row.fmt), inn, live ? "live" : ""];
  if (separateLiveThreshold(row.stat, live)) key.push(row.line);
  return key.join("|");
}

/** Pre-match book lines only (history scoring for these is stable across the ~15 s in-play poll). */
export const prematchLines = (lines) => (lines || []).filter((l) => !isLiveLine(l));

/** Cache identity for live history: quote-only moves leave the scored threshold unchanged. */
export function liveThresholdKey(lines, now = Date.now()) {
  const byChip = groupByChip(lines);
  const unique = new Map(lines.map((l) => [lineKey(l), l]));
  return [...unique].map(([key, l]) => [key, booksOf(l, byChip, now)?.main.line ?? null])
    .sort(([a], [b]) => a.localeCompare(b));
}

/** Overlay current quotes only when they still match the scored threshold. */
export function patchHotQuotes(rows, lines, now = Date.now()) {
  const byKey = new Map(lines.map((l) => [lineKey(l), l]));
  const byChip = groupByChip(lines);
  return rows.flatMap((r) => {
    const live = r.quotes?.some((q) => q.live);
    const l = byKey.get(rowLineKey(r));
    const b = l && booksOf(l, byChip, now);
    if (!b || b.main.line !== r.line) return live ? [] : [r];
    const main = b.main;
    const over = Math.max(...main.books.map((x) => x.over || 0));
    const under = Math.max(...main.books.map((x) => x.under || 0));
    return [{ ...r, over, under, quotes: bookQuotes(b.lines), prior: main.prob ?? null, stored: l.result ?? r.stored, ...nbFit(l) }];
  });
}

/** The lines of a doc grouped by match chip, for `bookLinesFor` (a line is priced against the books of its own match only). */
export function groupByChip(lines) {
  const by = new Map();
  for (const x of lines) { const c = matchChipId(x.match, x.start_utc, x.fmt); (by.get(c) ?? by.set(c, []).get(c)).push(x); }
  return by;
}

/** The books' view of one line (`bookLinesFor`), from only the lines of its own match and kind. Null when no book has it. */
export function booksOf(l, byChip, now, graceMs = keepMsFor(l.fmt)) {
  const chip = matchChipId(l.match, l.start_utc, l.fmt);
  const live = isLiveLine(l);
  const split = separateLiveThreshold(l.stat, live);
  return bookLinesFor({ lines: (byChip.get(chip) ?? []).filter((x) => isLiveLine(x) === live && (!split || x.line === l.line)) }, l.pid, l.stat, l.fmt, now, graceMs, lineScope(l));
}

/** The opponent of the line's team in "A vs B". */
export function opponentOf(match, team) {
  const [a, c] = String(match).split(/\s+vs\s+/i);
  return teamKey(team) === teamKey(a) ? c : a;
}

/** Hours after the start by which a limited-overs match is over (a T20 takes about four). */
const OVER_MS = 5 * 3600e3;

/**
 * The player's games going into a match: neither the match's own game nor a later one, so a result never counts towards its own hit rate. The own game is the player's game of that day against this
 * side. The day before counts as it (a ground behind UTC) only once the match is over, or last night's game would drop out of a match still on. Nothing is cut before the start.
 */
export function entriesBefore(entries, startUtc, opp, now = Date.now()) {
  const start = Date.parse(startUtc);
  if (!(start <= now)) return entries;
  const dayOf = (e) => String(e.date).slice(0, 10);
  const day = new Date(start).toISOString().slice(0, 10), next = new Date(start + 864e5).toISOString().slice(0, 10), over = now - start >= OVER_MS;
  const upTo = entries.filter((e) => dayOf(e) <= next); // a ground ahead of UTC dates the game the day after the start
  const own = gameOfMatch(upTo.filter((e) => norm(e.opp) === norm(opp)), startUtc);
  if (own && (over || dayOf(own) >= day)) return upTo.slice(0, upTo.indexOf(own));
  return upTo.filter((e) => (over ? dayOf(e) < day : dayOf(e) <= day));
}

/**
 * What the history says about a line: window rates and the last ten bars going into the match (`entriesBefore`) and, once the match itself is in the data, its result. `entries` are all the
 * player's games from the plan's chart.
 */
export function historyOf({ entries: all, line, opp, venue, startUtc, year, now = Date.now() }) {
  // the result is the player's game of that day against this side: it is read here and nowhere in the record
  const settled = gameOfMatch(all.filter((e) => norm(e.opp) === norm(opp)), startUtc)?.value;
  const entries = entriesBefore(all, startUtc, opp, now);
  const l5 = windowRate(entries, 5, line), l10 = windowRate(entries, 10, line);
  const season = windowRate(entries.filter((e) => String(e.date).startsWith(year)), 0, line);
  const h2h = windowRate(entries.filter((e) => norm(e.opp) === norm(opp)), 0, line);
  const ven = windowRate(venue ? entries.filter((e) => sameVenue(e.venueName, venue)) : [], 0, line); // his games at the match's ground (the data spells a ground several ways)
  const last = entries.slice(-10).map((e) => ({ v: e.value, s: barState(e, line) }));
  return { l5, l10, season, h2h, ven, last, max: Math.max(line * 1.5, ...last.map((x) => x.v ?? 0), 1), settled };
}

/** The part of a row that comes from the player's history: what a published file keeps per line, and all a phone needs to skip scoring it. */
export const HISTORY_FIELDS = ["idx", "name", "line", "prior", "opp", "venue", "l5", "l10", "season", "h2h", "ven", "last", "max", "settled"];

/** The venue of a line's fixture, from the schedule. */
export const venueOf = (b, l, fixtures) => String((fixtures || []).find((f) => sameFixture({ match: b.match, start_utc: b.start_utc, fmt: l.fmt }, f))?.venue || "");

/**
 * Markets with a price but no scored row use the same Props row structure and identity.
 * One row per batter, stat and innings, as in play: of the numbers saved on it, the one it opened at (the earliest `at`), with every book that opened there. The saved file keeps them all.
 * @param {any[]} markets
 * @param {any} fixture
 * @param {any} store
 * @param {((name: string, sides: string[]) => any) | null} [resolve]
 */
export function propQuoteRows(markets, fixture, store, resolve = null) {
  const { a, b, start, fmt, venue = "", series = "" } = fixture;
  const match = a + " vs " + b, rows = new Map();
  for (const m of markets) {
    const originalIdx = store?.P?.id?.indexOf(m.pid) ?? -1;
    const who = originalIdx < 0 ? resolve?.(m.player, [a, b]) : null;
    const pid = who?.pid || m.pid || "";
    const idx = who ? store?.P?.id?.indexOf(pid) ?? -1 : originalIdx;
    const name = resolvePlayerLabel(idx < 0 ? m.player : store.playerName(idx), { bookName: m.player });
    const team = m.team || who?.team || "", line = m.stat === "caught" ? 0.5 : m.line;
    if (!Number.isFinite(line)) continue;
    const over = m.stat === "caught" ? m.outcomes?.find((o) => o.label === "Yes")?.price : m.over;
    const under = m.stat === "caught" ? m.outcomes?.find((o) => o.label === "No")?.price : m.under;
    const key = [pid || name.toLowerCase(), m.stat, m.inn || 0, line].join("|");
    const r = rows.get(key) || { seenAt: "\uffff", ...historyOf({ entries: [], line, opp: "", venue: "", startUtc: start, year: "" }), gender: fixture.gender === "female" ? 1 : 0, comp: series, day: 0, idx, pid, inn: m.inn || 0, name, bookName: m.book_name || m.player, team, opp: team ? opponentOf(match, team) : "", stat: m.stat, line, fmt, match, start, over: 0, under: 0, quotes: [], prior: null, edge: null, venue };
    if (m.at && String(m.at) < r.seenAt) r.seenAt = String(m.at);
    r.over = Math.max(r.over, over || 0);
    r.under = Math.max(r.under, under || 0);
    r.quotes.push({ source: m.book, name: bookName(m.book), line, over: over ?? null, under: under ?? null, best: false, live: true, held: m.held, ...(m.heldAt ? { heldAt: m.heldAt } : {}) });
    if (m.verdict != null && Number.isFinite(m.result)) r.stored = m.result;
    if (m.void) r.voided = true;
    if (m.subLines?.length > 1) r.subLines = m.subLines;
    rows.set(key, r);
  }
  const stands = new Map();
  for (const r of rows.values()) {
    const key = [r.pid || r.name.toLowerCase(), r.stat, r.inn].join("|"), was = stands.get(key);
    // read together (an exchange's Yes and No are a run apart): the Over number, then the one more books had
    const rank = (x) => [x.over > 1 ? 1 : 0, x.quotes.length];
    const [o, n] = rank(r), [wo, wn] = was ? rank(was) : [0, 0];
    if (!was || r.seenAt < was.seenAt || (r.seenAt === was.seenAt && (o > wo || (o === wo && n > wn)))) stands.set(key, r);
  }
  return [...stands.values()].map(({ seenAt: _at, ...r }) => r);
}

/**
 * The history of each saved quote row of a finished match (`propQuoteRows` leaves it blank), going into that match like every other row's (`historyOf`). One entry per row, to lay over it;
 * null where there is nothing to add (no games before it, unknown player or format). The result itself stays the saved one.
 * @param {{store: any, rz: any, rows: any[], fixtures?: any[], year: string, innings?: "first" | "second" | null, now?: number}} options
 */
export async function quoteHistory({ store, rz, rows, fixtures = [], year, innings = null, now = Date.now() }) {
  const of = async (r) => {
    if (!(r.idx >= 0) || !r.fmt) return null;
    await store.shard(store.shardOf(r.idx)).catch(() => {});
    const found = await runPlan(store, rz, { kind: "player_prop", stat: r.stat, line: r.line, side: "over", filters: { format: r.fmt, team_innings: r.inn || null, innings }, split_by: [] }, { playerIdx: r.idx });
    const entries = found?.ok ? found.chart?.entries || [] : [];
    const venue = r.venue || venueOf({ match: r.match, start_utc: r.start }, r, fixtures);
    const { l5, l10, season, h2h, ven, last, max } = historyOf({ entries, line: r.line, opp: r.opp, venue, startUtc: r.start, year, now });
    return last.length ? { venue, l5, l10, season, h2h, ven, last, max } : null;
  };
  const out = [];
  for (let i = 0; i < rows.length; i += 4) out.push(...(await Promise.all(rows.slice(i, i + 4).map(of))));
  return out;
}

/** A book identity may arrive in the lines file before the corresponding player index ships. */
export function unindexedLiveProps(doc, fixture, store) {
  if (!store?.P?.id) return [];
  return (doc?.lines || []).flatMap((l) => {
    if (!isLiveLine(l) || !sameFixture(l, fixture) || store.P.id.includes(l.pid)) return [];
    return l.books.flatMap((q) => q.live ? [{ ...l, ...q, book: q.source }] : []);
  });
}

/**
 * Saved quotes own their fixture's matching in-play markets, whatever number a snapshot row stands at. Keep other current and pre-match rows.
 * @template {{pid?: string, name?: string, stat: string, line: number, inn?: number, quotes?: {live?: boolean}[]}} T
 * @param {T[]} rows
 * @param {T[]} quotes
 */
export function withPropQuotes(rows, quotes) {
  const key = (r) => [r.pid || String(r.name).toLowerCase(), r.stat, r.inn || 0].join("|");
  const covered = new Set(quotes.map(key));
  return rows.filter((r) => !r.quotes?.some((q) => q.live) || !covered.has(key(r))).concat(quotes);
}

/** Pipeline NB mean / P(over) on a book line or grouped main line. Empty object when the model did not fit. */
export function nbFit(l) {
  const out = {};
  if (Number.isFinite(l?.expected)) out.expected = l.expected;
  if (Number.isFinite(l?.model_prob)) out.model_prob = l.model_prob;
  return out;
}

/** The row: the line's own fields (book names, quotes, prices) and a history. `day` is the viewer's, so it is not here. `names` is the optional source full-name map (names.json). */
export function rowOf({ store, l, b, idx, hist, venue, opp, names }) {
  const main = b.main;
  const over = Math.max(...main.books.map((x) => x.over || 0)), under = Math.max(...main.books.map((x) => x.under || 0));
  const raw = store.playerName(idx);
  return {
    comp: String(b.competition || l.competition || ""), idx, pid: l.pid, inn: lineScope(l),
    name: resolvePlayerLabel(raw, { bookName: l.book_name, catalogName: names?.[l.pid] }), bookName: l.book_name || "", team: l.team, opp, stat: l.stat, line: main.line,
    fmt: l.fmt, match: b.match, start: b.start_utc, over, under, quotes: bookQuotes(b.lines), l5: hist.l5, l10: hist.l10, season: hist.season, h2h: hist.h2h, ven: hist.ven, venue, prior: main.prob ?? null, edge: null,
    last: hist.last, settled: hist.settled, stored: l.result ?? null, max: hist.max, ...nbFit(main.expected != null || main.model_prob != null ? main : l),
  };
}

/**
 * Score one line from scratch after loading the player's shard.
 * @param {{store: any, rz: any, l: any, byChip: Map<any, any>, fixtures: any[], now: number, year: string, innings?: "first" | "second" | null, names?: Record<string, string> | null, graceMs?: number}} options
 */
export async function scoreLine({ store, rz, l, byChip, fixtures, now, year, innings = null, names = null, graceMs }) {
  const idx = store.P.id.indexOf(l.pid);
  const b = booksOf(l, byChip, now, graceMs);
  if (idx < 0 || !b) return null;
  const main = b.main, inn = lineScope(l);
  const r = await runPlan(store, rz, { kind: "player_prop", stat: l.stat, line: main.line, side: "over", filters: { format: l.fmt, team_innings: inn || null, innings }, split_by: [] }, { playerIdx: idx });
  const entries = r?.ok ? r.chart?.entries || [] : [];
  if (!entries.length) return null; // no history, no row, in play or not
  const opp = opponentOf(b.match, l.team), venue = venueOf(b, l, fixtures);
  return rowOf({ store, l, b, idx, venue, opp, names, hist: historyOf({ entries, line: main.line, opp, venue, startUtc: b.start_utc, year, now }) });
}

/** The history of a row, as a file keeps it. */
export const historyRecord = (row) => Object.fromEntries(HISTORY_FIELDS.map((k) => [k, row[k]]));

/**
 * A row from a published history and the line's own books, without the player's files or the plan: null when the published line is not the one the books lead with now (the price moved the
 * main line), the player is not in the phone's data or the history is for another build of the data; the caller then scores it from scratch.
 * @param {{store?: any, l: any, b: any, rec: any, names?: Record<string, string> | null}} options
 */
export function seedRow({ store, l, b, rec, names = null }) {
  if (!rec || !b || rec.line !== b.main.line) return null;
  if (store && store.P.id[rec.idx] !== l.pid) return null;
  return rowOf({ store: store ?? { playerName: () => rec.name }, l, b, idx: rec.idx, venue: rec.venue, opp: rec.opp, hist: rec, names });
}
