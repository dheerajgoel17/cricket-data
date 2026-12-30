// Hit rate per look-back window (L5, L10, ...) over a player's chart entries: the numbers behind the range pills.
// Entries are oldest -> newest; `value == null` is a DNP / VOID / N-A fixture, which never counts in a hit rate.
import { round } from "./util.js";

export const WINDOWS = [5, 10, 20, 30, 0]; // 0 = every fixture

const hit = (v, line, side) => (side === "under" ? v < line : v > line);

/** One window: how many fixtures it spans, how many were played, hits and the hit rate (null when nothing was played). */
export function windowRate(entries, n, line, side = "over") {
  const slice = n ? entries.slice(-n) : entries;
  const played = slice.filter((e) => e.value != null);
  const hits = played.filter((e) => hit(e.value, line, side)).length;
  const mean = played.length ? played.reduce((a, e) => a + e.value, 0) / played.length : null;
  return { n, label: n ? `L${n}` : "All", fixtures: slice.length, played: played.length, hits, p: played.length ? hits / played.length : null, mean };
}

/** All windows that fit the data (a window larger than the history is dropped, "All" always stays). */
export function windowRates(entries, line, side = "over", sizes = WINDOWS) {
  return sizes.filter((n) => n === 0 || n <= entries.length).map((n) => windowRate(entries, n, line, side));
}

/**
 * Of a player's games against one side (oldest first), the one that is the match starting at `startUtc`, or undefined. A game is dated by the ground's own day and matches start in
 * its daytime or evening, so that is the start's UTC day; the next one only when the start is late in the UTC day (a ground ahead: Australia, New Zealand) and the one before only
 * just after UTC midnight (a ground behind: the Americas). Never "a day either way": two sides play on consecutive days, and yesterday's game is not today's result.
 * @template {{date: string, value?: number | null}} G
 * @param {G[]} games
 * @param {string} startUtc
 * @returns {G | undefined}
 */
export function gameOfMatch(games, startUtc) {
  const start = Date.parse(startUtc);
  if (!Number.isFinite(start)) return undefined;
  const day = Math.floor(start / 864e5), hour = new Date(start).getUTCHours();
  const gap = (g) => Date.parse(String(g.date).slice(0, 10)) / 864e5 - day;
  const recent = games.slice(-3).reverse();
  return recent.find((g) => gap(g) === 0) ?? recent.find((g) => (gap(g) === 1 && hour >= 20) || (gap(g) === -1 && hour < 6));
}

/** Hours after the start by which a limited-overs match is over (a T20 takes about four). */
const OVER_MS = 5 * 3600e3;

/**
 * Where the record going into a match stops, so its own figures never count towards its own lines; null before the start (nothing in the data can be this match). `own` picks the match's own game from
 * those of the same opponent dated up to `next` (the day after the start: a ground ahead of UTC). The day before counts as it (a ground behind UTC) only once the match is over, or last night's game
 * would drop out of a match still on. With no own game, games dated up to `last` stand.
 */
export function historyEdge(startUtc, now = Date.now()) {
  const start = Date.parse(startUtc);
  if (!(start <= now)) return null;
  const iso = (t) => new Date(t).toISOString().slice(0, 10), day = iso(start), over = now - start >= OVER_MS;
  const own = (games) => { const g = gameOfMatch(games, startUtc); return g && (over || String(g.date).slice(0, 10) >= day) ? g : undefined; };
  return { next: iso(start + 864e5), last: over ? iso(start - 864e5) : day, own };
}

/** Per-fixture result for colouring a bar: "hit", "miss", "push" (exactly on the line) or the reason it has no value. */
export function barState(e, line, side = "over") {
  if (e.value == null) return e.void ? "void" : e.unknown ? "na" : "dnp";
  if (e.value === line) return "push";
  return hit(e.value, line, side) ? "hit" : "miss";
}

/**
 * Half-lines from `lo` to `hi` inclusive. When there are more than `maxPoints`, keep the ends and `focus`, then stride the rest.
 * @param {number} lo
 * @param {number} hi
 * @param {number} [step]
 * @param {number} [maxPoints]
 * @param {number} [focus]
 * @returns {number[]}
 */
export function curveLines(lo, hi, step = 0.5, maxPoints = 21, focus) {
  const s = step > 0 ? step : 0.5;
  const all = [];
  for (let i = 0; ; i++) {
    const x = round(lo + i * s, 1);
    if (x == null || x > hi + 1e-9) break;
    all.push(x);
    if (i > 400) break;
  }
  if (!all.length) return [];
  if (focus != null && Number.isFinite(focus)) {
    const f = round(focus, 1);
    if (f != null && f >= lo - 1e-9 && f <= hi + 1e-9 && !all.some((x) => Math.abs(x - f) < 1e-9)) {
      all.push(f);
      all.sort((a, b) => a - b);
    }
  }
  if (all.length <= maxPoints) return all;
  let focusIdx = 0;
  if (focus != null && Number.isFinite(focus)) {
    for (let i = 1; i < all.length; i++) if (Math.abs(all[i] - focus) < Math.abs(all[focusIdx] - focus)) focusIdx = i;
  }
  return thinIdx(all.length, maxPoints, focus != null && Number.isFinite(focus) ? focusIdx : null).map((i) => all[i]);
}

/** Evenly spaced indexes of length `n`, at most `maxPoints`, always including 0, n-1, and `focusIdx` when set. */
function thinIdx(n, maxPoints, focusIdx) {
  if (n <= maxPoints) return Array.from({ length: n }, (_, i) => i);
  const idxs = [];
  const stride = (n - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i++) idxs.push(Math.round(i * stride));
  if (focusIdx != null && !idxs.includes(focusIdx)) {
    let slot = 1;
    for (let j = 1; j < idxs.length - 1; j++) if (Math.abs(idxs[j] - focusIdx) < Math.abs(idxs[slot] - focusIdx)) slot = j;
    idxs[slot] = focusIdx;
    idxs.sort((a, b) => a - b);
  }
  return [...new Set(idxs)];
}

/**
 * Hit rate at each half-line across a window of chart entries (same DNP / VOID / push rules as `windowRate`).
 * Oldest → newest entries; `n` is the look-back (0 = all of `entries`). Each point is an exact rate — nothing is interpolated.
 * `focus` (the line on show) is always kept when it sits in range. Plateaus of equal `p` keep only their ends.
 * @param {{ value?: number | null }[]} entries
 * @param {number} n
 * @param {string} [side]
 * @param {{ focus?: number, step?: number, maxPoints?: number }} [opts]
 * @returns {{ line: number, hits: number, played: number, p: number | null }[]}
 */
export function hitRateCurve(entries, n, side = "over", { focus, step = 0.5, maxPoints = 21 } = {}) {
  const slice = n ? entries.slice(-n) : entries;
  const played = slice.filter((e) => e.value != null);
  if (!played.length) return [];
  const vals = played.map((e) => e.value);
  const lo = 0.5;
  const maxV = Math.max(...vals);
  const hiRaw = Number.isInteger(maxV) ? maxV + 0.5 : round(maxV, 1);
  const hi = Math.max(lo, hiRaw ?? lo, focus != null && Number.isFinite(focus) ? focus : lo);
  const lines = curveLines(lo, hi, step, 400, focus);
  const raw = lines.map((line) => {
    const w = windowRate(slice, 0, line, side);
    return { line, hits: w.hits, played: w.played, p: w.p };
  });
  const collapsed = [];
  for (let i = 0; i < raw.length; i++) {
    const prev = collapsed[collapsed.length - 1], cur = raw[i], next = raw[i + 1];
    if (i > 0 && i < raw.length - 1 && prev && next && cur.p === prev.p && cur.p === next.p) continue;
    collapsed.push(cur);
  }
  if (focus != null && Number.isFinite(focus) && !collapsed.some((p) => Math.abs(p.line - focus) < 1e-9)) {
    const f = raw.find((p) => Math.abs(p.line - focus) < 1e-9);
    if (f) {
      collapsed.push(f);
      collapsed.sort((a, b) => a.line - b.line);
    }
  }
  if (collapsed.length <= maxPoints) return collapsed;
  let focusIdx = 0;
  if (focus != null && Number.isFinite(focus)) {
    for (let i = 1; i < collapsed.length; i++) if (Math.abs(collapsed[i].line - focus) < Math.abs(collapsed[focusIdx].line - focus)) focusIdx = i;
  }
  return thinIdx(collapsed.length, maxPoints, focus != null && Number.isFinite(focus) ? focusIdx : null).map((i) => collapsed[i]);
}

/**
 * Nearest curve point to a 0–1 x position along the line axis (scrub / tap).
 * @template {{ line: number }} P
 * @param {P[]} points
 * @param {number} t
 * @returns {P | null}
 */
export function curveAt(points, t) {
  if (!points.length) return null;
  const lo = points[0].line, hi = points[points.length - 1].line;
  const line = hi === lo ? lo : lo + Math.min(1, Math.max(0, t)) * (hi - lo);
  let best = points[0];
  for (const p of points) if (Math.abs(p.line - line) < Math.abs(best.line - line)) best = p;
  return best;
}
