// Where each in-play line has stood, from the first time it was read: one history per market (`marketId`), a point only when the line moves. Pure; the snapshot job writes it
// (scripts/inplay-trail.mjs), /api/trail serves it and the match and player pages draw it. Pre-match lines never come here.
import { mainLine, marketId } from "./inplay-lines.js";
import { liveMatchOf, scoreState } from "./inplay-log.js";
import { namesMatch, teamKey, uniquePlayerName } from "./live.js";
import { norm } from "./util.js";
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
  const roundIds = (match.lines || []).filter((l) => l.kind !== "pick" && !l.held && Number.isFinite(l.line)).map((l) => marketId(l, sides));
  const publicNames = new Set([...Object.keys(markets), ...roundIds]);
  const abbreviated = (v) => /^[a-z]{1,2}\s[a-z][a-z]+$/i.test(v);
  // Two books' spellings can share a market only if the abbreviation identifies one known full name.
  const sameBatter = (id) => {
    if (!id.startsWith("player|") || markets[id]) return id;
    const [, stat, name] = id.split("|");
    const prefix = `player|${stat}|`;
    const hits = [...new Set([...Object.keys(markets), ...groups.keys()])].filter((k) => {
      if (!k.startsWith(prefix)) return false;
      const other = k.split("|")[2];
      if (norm(other) === norm(name)) return true;
      if (!(abbreviated(name) || abbreviated(other)) || !namesMatch(other, name)) return false;
      const short = abbreviated(name) ? name : other;
      const full = [...publicNames].filter((key) => key.startsWith(prefix)).map((key) => key.split("|")[2])
        .filter((v) => !abbreviated(v) && namesMatch(v, short));
      return new Set(full.map(norm)).size === 1;
    });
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

/** A market's history as chart points. Without an exact market ID, only one unambiguous player history can be shown. */
export function trailPoints(doc, { id = "", player = "", stat = "" } = {}) {
  const markets = doc?.markets || {};
  const candidate = player ? uniquePlayerName(Object.values(markets).filter((m) => m.stat === stat).map((m) => ({ name: m.player, market: m })), player) : null;
  const hit = markets[id] || candidate?.market;
  return (hit?.points || []).map(([s, y]) => ({ t: s * 1000, y }));
}


