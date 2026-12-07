// Where each in-play line has stood, from the first time it was read: one history per market (`marketId`), a point only when the line moves. Pure; the snapshot job writes it
// (scripts/inplay-trail.mjs), /api/trail serves it and the match and player pages draw it. Pre-match lines never come here.
import { mainLine, marketId } from "./inplay-lines.js";
import { liveMatchOf, scoreState } from "./inplay-log.js";
import { namesMatch, teamKey } from "./live.js";
import { thin } from "./market-series.js";

/** A safety bound on one market's points, not a time window: past it the history is thinned, its first and latest points kept. */
export const MAX_POINTS = 2000;
const LEVEL = /\s+(?:u-?\d{2}|a|xi|ii|women|w)$/i;
/** The two sides as one key, either way round and with or without a level ("India" and "India U19"; the kickoff tells the matches apart). */
export const trailPair = (a, b) => [a, b].map((n) => teamKey(String(n || "").replace(LEVEL, ""))).filter(Boolean).sort().join("|");

/** The score when a line moved, as it is shown: a batter's own "12 (9)", else the batting side's "45/2 (6.3)"; null when the match has none. */
function scoreText(live, l) {
  const s = live && scoreState(live, l).score;
  if (!s) return null;
  if (l.kind === "player_runs" && s.b_runs != null) return `${s.b_runs}${s.b_balls != null ? ` (${s.b_balls})` : ""}`;
  return s.runs == null ? null : `${s.runs}/${s.wkts ?? 0}${s.overs != null ? ` (${s.overs})` : ""}`;
}

/**
 * One read of a match's lines against its history (`markets`: id -> `{ kind, player, team, inn, market, points: [[seconds, line, over, under, score, book]] }`, the prices one book's at that line).
 * `liveDoc` is the live scores when the caller has them. Returns the lines with the chosen line of each over / under market stamped `main`,
 * the new history, and whether a point was added. Held quotes add nothing: a suspended market did not move.
 */
export function stepTrail(markets, match, atMs, liveDoc = null) {
  const sides = [match.home, match.away], groups = new Map();
  // two books' spellings of a batter ("F Yousaf", "Farhan Yousaf") are one market, when exactly one kept or already read history fits the name
  const sameBatter = (id) => {
    if (!id.startsWith("player|") || markets[id]) return id;
    const [, stat, name] = id.split("|");
    const hits = [...new Set([...Object.keys(markets), ...groups.keys()])].filter((k) => k.startsWith(`player|${stat}|`) && namesMatch(k.split("|")[2], name));
    return hits.length === 1 ? hits[0] : id;
  };
  for (const l of match.lines || []) {
    if (l.kind === "pick" || l.held || !Number.isFinite(l.line)) continue;
    const id = sameBatter(marketId(l, sides));
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(l);
  }
  const next = { ...markets }, main = new Map();
  let changed = false;
  const live = liveDoc && liveMatchOf(liveDoc, match);
  for (const [id, group] of groups) {
    const points = next[id]?.points || [], was = points.at(-1)?.[1] ?? null;
    const line = mainLine(group, was);
    main.set(id, line);
    if (line == null || line === was) continue;
    const at = group.filter((q) => q.line === line), l = at.find((q) => q.over > 1 && q.under > 1) || at.find((q) => q.over > 1) || at[0];
    const who = Object.fromEntries(["kind", "player", "team", "inn", "market"].filter((k) => l[k] != null && l[k] !== "").map((k) => [k, l[k]]));
    const point = [Math.round(atMs / 1000), line, l.over ?? null, l.under ?? null, scoreText(live, l), l.book ?? null];
    next[id] = { ...next[id], ...who, ...(id.startsWith("player|") ? { player: l.player || id.split("|")[2], stat: id.split("|")[1] } : {}), points: thin([...points, point], MAX_POINTS) };
    changed = true;
  }
  const lines = (match.lines || []).map(({ main: _was, ...l }) => (l.kind !== "pick" && !l.held && main.get(sameBatter(marketId(l, sides))) === l.line ? { ...l, main: true } : l));
  return { lines, markets: next, changed };
}

/** A market's history as chart points `[{ t, y }]`. A batter is found by name when the id (a book's spelling) is not there; of several spellings the longest history. */
export function trailPoints(doc, { id = "", player = "", stat = "" } = {}) {
  const markets = doc?.markets || {};
  const hit = markets[id] || Object.values(markets).filter((m) => player && m.stat === stat && namesMatch(m.player, player)).sort((a, b) => b.points.length - a.points.length)[0];
  return (hit?.points || []).map(([s, y]) => ({ t: s * 1000, y }));
}


