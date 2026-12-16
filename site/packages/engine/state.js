// The match-state table: one row per match with ONE phase (upcoming / live / final), written by a single job and read by the site, so the browser stops
// working the phase out again from sources of different ages. Pure helpers only (no I/O): the writer is scripts/state-sync.mjs, the reader api/state.js.
import { teamKey } from "./lines.js";
import { matchPhase } from "./next-match.js";
import { closeOverdue, isPastMaxLength } from "./live.js";

export const PHASES = ["upcoming", "live", "final"];

/**
 * The row for one match of the live feed (`api/live` body `matches[]`), or null when it has no two sides or no start. Same two sides, format and start day = same row.
 * With `now` (the writer passes it), a match past its longest length (`isPastMaxLength`) is written as the feed shows it then (`closeOverdue`: final, its score, no
 * mid-match line), whatever the feed called it.
 */
export function stateRow(match, now = null) {
  const m = now != null && isPastMaxLength(match, now) ? closeOverdue(match) : match;
  const names = (m?.teams || []).map((t) => t?.name).filter(Boolean);
  if (names.length < 2 || !m?.start || !Number.isFinite(Date.parse(m.start))) return null;
  const [a, b] = names;
  const sides = [teamKey(a), teamKey(b)].sort().join("|");
  return {
    match_key: `${sides}|${m.fmt || ""}|${String(m.start).slice(0, 10)}`, a, b, fmt: m.fmt || "", series: String(m.series || ""), venue: String(m.venue || ""),
    start_utc: new Date(m.start).toISOString(), phase: PHASES.includes(m.status) ? m.status : "upcoming", session: String(m.session || ""),
    summary: String(m.summary || "").slice(0, 160), scores: (m.teams || []).map((t) => ({ name: t.name, display: t.display || "" })),
  };
}

/**
 * The phase of a row the feed no longer lists: a match that was on stays in play for its longest length and is then over; one that never
 * started is still to come. A row already final stays final. A limited-overs match is over once its longest length has passed (6 h for a T20, 10 h for a one-day game), not
 * after 24 hours: the feed dropping a T20 three hours in kept it "in play" for the rest of the day. `listed` is the feed's rows of this run: the same two sides on the same
 * start day under another format label (Test one run, FC the next) are the same match, so this row takes that row's phase instead of staying open for six days beside it.
 */
export function settlePhase(row, now = Date.now(), listed = []) {
  if (row.phase === "final") return "final";
  const same = sameMatchRow(row, listed);
  if (same) return same.phase;
  if (row.phase === "live" && isPastMaxLength(row, now)) return "final"; // the same cap as the feed's: 6 h for a T20, 10 for a one-day game, five days for a first-class game, six for a Test
  return matchPhase(row.start_utc, now, undefined, row.fmt);
}

/** The listed row that is the same match as `row` under another format label: same two sides (the key's first part) and the same start day. */
export function sameMatchRow(row, listed = []) {
  const head = (k) => String(k || "").split("|").slice(0, 2).join("|"), day = (k) => String(k || "").split("|")[3];
  return listed.find((r) => r.match_key !== row.match_key && head(r.match_key) === head(row.match_key) && day(r.match_key) === day(row.match_key)) || null;
}

/**
 * One row per match for the reader: rows that are the same match under another format label (same two sides and start day, see `sameMatchRow`) are one, and the one
 * written last is kept. Order is kept otherwise.
 */
export function oneRowPerMatch(rows = []) {
  const head = (k) => { const p = String(k || "").split("|"); return `${p[0]}|${p[1]}|${p[3]}`; };
  const best = new Map();
  for (const r of rows) { const k = head(r.match_key), b = best.get(k); if (!b || String(r.updated_at || "") > String(b.updated_at || "")) best.set(k, r); }
  const keep = new Set(best.values());
  return rows.filter((r) => keep.has(r));
}

/** A row as the reader gives it to the browser: the same shape as one `matches[]` entry of /api/live (so `liveForFixture` finds it), with the phase as `status`. */
export function toLiveShape(row) {
  const names = [row.a, row.b];
  const scores = Array.isArray(row.scores) ? row.scores : [];
  return {
    teams: names.map((name) => ({ name, ...(scores.find((s) => teamKey(s.name) === teamKey(name))?.display ? { display: scores.find((s) => teamKey(s.name) === teamKey(name)).display } : {}) })),
    start: row.start_utc, fmt: row.fmt, status: row.phase, session: row.session || "", summary: row.summary || "", series: row.series || "", venue: row.venue || "",
  };
}
