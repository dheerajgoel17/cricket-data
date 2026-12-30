// What a prop row and the Home teaser say and which rows they list: one copy for the web site and the app (they used to keep their own). Plain ESM, no DOM.
import { STATS } from "./rules.js";
import { MIN_EDGE_GAMES, sideEdge } from "./stats.js";

/**
 * The model's projection for a row: the edge of the over and of the under, each priced at the best any book offers for that side against the market's own no-vig chance for it, and the
 * better of the two. `rate` is the player's record over the window shown (`{hits, played}`, hits = games that cleared the line, so the under's record is the rest: pushes are not told apart
 * and a line at a whole number counts them as unders). With no edge on either side (under 10 games, no market chance, no price) the row shows a quoted side.
 * @returns {{edge: number | null, side: "over" | "under"}}
 */
export function modelSide(rate, prior, over, under) {
  const { hits, played } = rate;
  const o = sideEdge(hits, played, prior, over);
  const u = sideEdge(played - hits, played, prior == null ? null : 1 - prior, under);
  if (o == null && u == null) return { edge: null, side: !(over > 1) && under > 1 ? "under" : "over" };
  const useUnder = u != null && (o == null || u > o);
  return { edge: useUnder ? u : o, side: useUnder ? "under" : "over" };
}

export const propStatLabel = (stat) => stat === "caught" ? "Caught" : STATS[stat]?.label || stat;
const ROW_STAT_LABEL = { points: "Perf pts" };
/** The stat's name on a scan or table row (site and app): a long label gets a short twin, so the price and the result mark are not cut off. Chips and pages keep the full name. */
export const rowStatLabel = (stat) => ROW_STAT_LABEL[stat] ?? propStatLabel(stat);
export const propSideLabel = (stat, under) => stat === "caught" ? (under ? "No" : "Yes") : under ? "U" : "O";

/** The hit rate on the side the model leans to: an under ranks by how often the line was NOT cleared. */
export const sideRate = (p, side) => (p == null ? null : side === "under" ? 1 - p : p);

/** Fewest games before a hit rate is coloured: with fewer, one game moves it 25 points or more, so it is shown as a figure, not a verdict. */
export const MIN_TONE_GAMES = 5;

/**
 * What the colour of a hit rate `p` (0 to 1) over `n` games may say: "good" from `high`, "bad" up to `low`, "mid" between and on a thin sample. Null without a rate.
 * @returns {"good" | "bad" | "mid" | null}
 */
export function rateBand(p, n, high = 0.7, low = 0.4) {
  if (p == null) return null;
  if (n != null && n < MIN_TONE_GAMES) return "mid";
  return p >= high ? "good" : p <= low ? "bad" : "mid";
}

/**
 * How a hit rate `p` (0 to 1) over `n` games is written (site and app): a percent, or under `MIN_TONE_GAMES` the count itself ("1/1"), where "100%" would rest on one match.
 * @returns {string}
 */
export function rateText(p, n) {
  if (p == null) return "–";
  return n != null && n > 0 && n < MIN_TONE_GAMES ? `${Math.round(p * n)}/${n}` : `${Math.round(p * 100)}%`;
}

/**
 * The small line under a phone row's hit rate (site and app): the model edge in points, or, where there are too few games for one, the games held (nothing where the figure is already a count). `out` leaves the edge off
 * (another line of the market leads). `band` is its colour: "good", "bad" or "mid"; null when there is nothing to say.
 * @returns {{ text: string, band: "good" | "bad" | "mid" } | null}
 */
export function figureNote(p, n, edge, out) {
  if (!out && edge != null) return { text: `${edge > 0 ? "+" : ""}${(edge * 100).toFixed(0)} edge`, band: edge > 0 ? "good" : "bad" };
  return p != null && n >= MIN_TONE_GAMES && n < MIN_EDGE_GAMES ? { text: `of ${n}`, band: "mid" } : null;
}

/** What the label under a model edge says: the side when there is an edge, "No edge" when even the better side is below the price, nothing without a figure. */
export const edgeTag = (edge, side) => (edge == null ? "" : edge > 0 ? (side === "under" ? "Under" : "Over") : "No edge");

/** Pipeline NB mean on a prop row. Empty when that line has no fit. Distinct from hit-rate `edgeTag` / "Model edge". */
export const expectedLabel = (expected) => (Number.isFinite(expected) ? String(expected) : "");
/** Pipeline NB P(over the listed line), as a percent. Empty when that line has no fit. */
export const modelProbLabel = (p) => (Number.isFinite(p) ? `${Math.round(p * 100)}%` : "");
/** Compact caption: "Expected 21.4 · NB p 48%". Empty when both fields are missing. */
export function nbFitTag(expected, modelProb) {
  const exp = expectedLabel(expected), p = modelProbLabel(modelProb);
  if (!exp && !p) return "";
  if (exp && p) return `Expected ${exp} · NB p ${p}`;
  return exp ? `Expected ${exp}` : `NB p ${p}`;
}

/** His record at the match's ground, as a note: from `GROUND_MIN_GAMES`, with a tone when it is lopsided (75% or better: `good`, 25% or worse: `bad`). Null before then. */
export const GROUND_MIN_GAMES = 2;
export function groundNote(ven) {
  if (!ven || !(ven.played >= GROUND_MIN_GAMES)) return null;
  const p = ven.p ?? ven.hits / ven.played;
  return { hits: ven.hits, played: ven.played, tone: p >= 0.75 ? "good" : p <= 0.25 ? "bad" : "plain" };
}

/** How long a match lasts from its start, rounded up (a Test's line is priced day by day, so a Test is one day's play). */
const LENGTH_MS = { T10: 3 * 3600e3, T20: 4 * 3600e3, Hundred: 4 * 3600e3, ODI: 8 * 3600e3, O60: 8 * 3600e3, Test: 9 * 3600e3, FC: 9 * 3600e3 };
export const expectedEnd = (r) => Date.parse(r.start) + (LENGTH_MS[r.fmt] ?? 4 * 3600e3);

/** The Home teaser: rows shown at least, at most, and how long a line that has resulted stays after its match is expected to be over. */
export const HOME_BASE = 4, HOME_MAX = 10, RESULTED_KEEP_MS = 12 * 3600e3;

/**
 * The prop rows the Home teaser lists. `rows` are in Home order, each with its model `edge`. Undecided rows come first and keep their order; a resulted row (`standingOf(r).state === "final"`)
 * follows and stays only until `keepMs` after its match is expected to have finished. The first `base` are shown, and past them any further undecided row that has an edge (more than the
 * price asks) is shown too, up to `max`.
 */
export function homeProps(rows, standingOf, { now = Date.now(), base = HOME_BASE, max = HOME_MAX, keepMs = RESULTED_KEEP_MS } = {}) {
  const pending = [], resulted = [];
  for (const r of rows) {
    if (standingOf(r)?.state !== "final") pending.push(r);
    else if (now < expectedEnd(r) + keepMs) resulted.push(r);
  }
  const ordered = pending.concat(resulted), isPending = new Set(pending);
  const extra = ordered.slice(base).filter((r) => isPending.has(r) && (r.edge ?? 0) > 0);
  return ordered.slice(0, base).concat(extra).slice(0, max);
}

/**
 * The series chips for the matches under a bucket, as `[name, matches]`: a series the books price comes before one with no props, then the one with more priced matches, then the one with
 * more matches listed, then by name. `priced(item)` says whether the books price that match.
 */
export function seriesChips(items, nameOf, priced) {
  const total = new Map(), pr = new Map();
  for (const i of items) {
    const n = nameOf(i);
    total.set(n, (total.get(n) || 0) + 1);
    if (priced(i)) pr.set(n, (pr.get(n) || 0) + 1);
  }
  return [...total.entries()].sort((a, b) => (pr.get(b[0]) || 0) - (pr.get(a[0]) || 0) || b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** The parts of a player's profile line from `profiles.json` (`{ l: { r, b, w: code -> label }, p: { id: { r?, b?, w? } } }`): role label, batting hand code, bowling-style label, each only when the source gave it. */
export function profileParts(doc, pid) {
  const p = pid ? doc?.p?.[pid] : null;
  if (!p) return [];
  const l = doc?.l || {}, parts = [];
  if (p.r) parts.push(l.r?.[p.r] || p.r);
  if (p.b) parts.push(p.b);
  if (p.w) parts.push(l.w?.[p.w] || p.w);
  return parts;
}
