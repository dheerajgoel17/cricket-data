// Which saved rows belong to the one match a chart asks for. The same two sides can meet twice within a day, so "these sides, about that time" is not a match.
import { sameSourceMatchId } from "./util.js";

/** Two starts this close are the same match (`sides.py` uses the same). */
export const SAME_START_MS = 90 * 60e3;

/** A row or a start that says no time is not ruled out by it. */
export const sameStart = (a, b) => !(Math.abs(a - b) > SAME_START_MS);

/**
 * The saved price rows of the match asked for. `id` is the live source's own id of the match: rows carrying it are the match, whatever start it was listed under then. Without
 * a row of that id (an older row, an older app, the older table) the rows that start when the asked match does are, with every other row of the ids they carry.
 */
export function marketMeeting(rows, { id = "", start }) {
  const t = Date.parse(start), own = !!id && rows.some((r) => sameSourceMatchId(r.match_id, id));
  const mine = rows.filter((r) => (own ? sameSourceMatchId(r.match_id, id) : sameStart(Date.parse(r.kickoff), t)));
  const ids = [...new Set(mine.map((r) => r.match_id).filter(Boolean))], starts = new Set(mine.map((r) => Date.parse(r.kickoff)));
  return rows.filter((r) => (r.match_id && ids.length ? ids.some((x) => sameSourceMatchId(r.match_id, x)) : starts.has(Date.parse(r.kickoff))));
}

/** When a line history's points were read: `[first, last]` in unix seconds. */
const span = (row) => Object.values(row.body?.markets || {}).reduce((s, m) => (m.points || []).reduce(([a, b], p) => [Math.min(a, p[0]), Math.max(b, p[0])], s), [Infinity, -Infinity]);

/**
 * The line-history rows of the match asked for. The books now and then file one match under a second start time hours off, so the start alone does not say: a row that starts
 * at another time is the same match only if its lines moved while this match's did (two meetings of the same sides are never in play together).
 */
export function trailMeeting(rows, start) {
  const t = Date.parse(start), mine = (rows || []).filter((r) => sameStart(Date.parse(r.kickoff), t));
  const spans = mine.map(span), from = Math.min(...spans.map((s) => s[0])), to = Math.max(...spans.map((s) => s[1]));
  return (rows || []).filter((r) => { if (mine.includes(r)) return true; const [a, b] = span(r); return a <= to && b >= from; });
}
