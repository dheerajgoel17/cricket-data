// Hit rate per look-back window (L5, L10, ...) over a player's chart entries: the numbers behind the range pills.
// Entries are oldest -> newest; `value == null` is a DNP / VOID / N-A fixture, which never counts in a hit rate.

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

/** Per-fixture result for colouring a bar: "hit", "miss", "push" (exactly on the line) or the reason it has no value. */
export function barState(e, line, side = "over") {
  if (e.value == null) return e.void ? "void" : e.unknown ? "na" : "dnp";
  if (e.value === line) return "push";
  return hit(e.value, line, side) ? "hit" : "miss";
}
