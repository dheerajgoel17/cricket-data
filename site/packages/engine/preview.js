// Match-preview helpers: optional XI frequency (not shown as availability on Preview), head-to-head, series squad parse.
// Pure over the store / live match. Injury / tournament squad links live in match-news.js. Never invents a probable XI (the blog's match-preview articles, match-article.js, only report the press's, attributed).

import { matchSquads, namesMatch, teamKey } from "./live.js";
import { norm } from "./util.js";

export { matchSquads };

/** Prefer stable source identity, then a unique exact label on this gender. Never pick the first initial match. */
export function squadProfileIndex(store, player, identity, gender, displayNames = {}) {
  const ids = store?.P?.id || [];
  const wanted = norm(player?.name);
  if (!wanted || !ids.length) return null;
  const visible = (i) => gender == null || store.P.g?.[i] === gender;
  const pid = identity?.pidOf?.(player.id);
  if (pid) {
    const i = ids.indexOf(pid);
    return i >= 0 && visible(i) ? i : null;
  }
  const exact = [], initial = [];
  const abbreviated = (s) => /^(?:[A-Z]\.?){1,3}\s/.test(String(s).trim());
  for (let i = 0; i < ids.length; i++) {
    if (!visible(i)) continue;
    if (player.id && identity?.sourceOf?.(ids[i]) && identity.sourceOf(ids[i]) !== player.id) continue;
    const labels = [displayNames[ids[i]], store.playerName?.(i), store.P.nm?.[i]].filter(Boolean);
    if (labels.some((label) => norm(label) === wanted)) exact.push(i);
    else if (wanted.includes(" ") && labels.some((label) =>
      (abbreviated(label) || abbreviated(player.name)) && namesMatch(label, player.name))) initial.push(i);
  }
  if (exact.length) return exact.length === 1 ? exact[0] : null;
  return initial.length === 1 ? initial[0] : null;
}


/**
 * The other side of a player's next match as the match sheet names it (the confirmed eleven once there is one, else the named squad): the profile index of
 * each of its players this data knows, by verified id first (`squadProfileIndex`). Null when no sheet names `opp`, so no squad is ever guessed.
 */
export function opponentSquad(store, match, opp, identity, gender) {
  if (!match || !opp) return null;
  const side = (match.squads?.length ? match.squads : matchSquads(match)).find((s) => teamKey(s.team) === teamKey(opp));
  const ids = new Set((side?.players || []).map((p) => squadProfileIndex(store, p, identity, gender)).filter((i) => i != null));
  return ids.size ? { team: opp, confirmed: side.kind === "confirmed", ids } : null;
}

const IR = 1, IW = 2;
const score = (inns) => (inns.length ? inns.map((i) => `${i[IR]}/${i[IW]}`).join(" & ") : null);

/** The last `n` match indices for `team` in format `fmt` (newest last). Formats are never mixed. */
export function recentTeamMatches(store, team, fmt, n = 10) {
  const M = store.M, out = [];
  for (let m = store.n - 1; m >= 0 && out.length < n; m--) {
    if (M.f[m] === fmt && (M.a[m] === team || M.b[m] === team)) out.push(m);
  }
  return out.reverse();
}

/**
 * Soft availability from how often a player was named in this team's XI over the last `n` games in `fmt`.
 * `tag`: regular (≥ n−1), rotation (≥ half), rare, or missed_last (not in the newest XI but was in ≥ half of the rest).
 * Not injury news — only history. Matches with unreliable XI lists (`xq === 0`) still count the window length but a miss there is ignored for the tag.
 */
export function availabilityTag(inCount, n, inNewest, newestReliable) {
  if (n <= 0) return "rare";
  if (newestReliable && inNewest === false && inCount >= Math.ceil((n - 1) / 2)) return "missed_last";
  if (inCount >= Math.max(1, n - 1)) return "regular";
  if (inCount >= Math.ceil(n / 2)) return "rotation";
  return "rare";
}

/**
 * Players who have been named for `team` in this format lately, with XI counts over the last `n` matches.
 * Candidates mirror the fixture Grid (profile team + recent activity). Sorted by inXi desc, then name.
 */
export async function xiFrequency(store, team, fmt, n = 10) {
  const games = recentTeamMatches(store, team, fmt, n);
  if (!games.length) return { games, players: [] };
  const cutoff = store.M.d[games[0]];
  const cand = [];
  for (let i = 0; i < store.P.id.length; i++) {
    if (store.P.tm[i] === team && store.P.last[i] >= cutoff && ((store.P.fm[i] >> fmt) & 1)) cand.push(i);
  }
  cand.sort((a, b) => store.P.n[b] - store.P.n[a]);
  const newest = games[games.length - 1];
  const newestOk = store.M.xq ? store.M.xq[newest] !== 0 : true;
  const rows = await Promise.all(cand.slice(0, 28).map(async (p) => {
    const r = await store.playerRows(p);
    let inXi = 0;
    for (const m of games) if (r.xi.has(m)) inXi += 1;
    const inNewest = r.xi.has(newest);
    return {
      p, name: store.playerName(p), inXi, n: games.length, inNewest,
      tag: availabilityTag(inXi, games.length, inNewest, newestOk),
    };
  }));
  return {
    games,
    players: rows.filter((r) => r.inXi > 0).sort((a, b) => b.inXi - a.inXi || a.name.localeCompare(b.name)).slice(0, 18),
  };
}

/**
 * Head-to-head results between two sides in one format, oldest first: { m, date, winner, resultA, aScore, bScore, event, venue }.
 * `resultA` is W/L/T/D/NR from side `a`'s view. Scraped matches without a known winner are skipped.
 */
export function headToHead(store, a, b, fmt, n = 8) {
  const M = store.M, out = [];
  for (let m = store.n - 1; m >= 0 && out.length < n; m--) {
    if (M.f[m] !== fmt) continue;
    if (!((M.a[m] === a && M.b[m] === b) || (M.a[m] === b && M.b[m] === a))) continue;
    if (M.pv[m] && M.w[m] < 0) continue;
    const r = M.r[m];
    const resultA = r === 0 ? (M.w[m] === a ? "W" : "L") : r === 1 ? "T" : r === 3 ? "D" : "NR";
    const inns = M.inn[m] || [];
    out.push({
      m, date: M.d[m], event: M.e[m], venue: M.v[m], winner: M.w[m], resultA,
      aScore: score(inns.filter((i) => i[0] === a)), bScore: score(inns.filter((i) => i[0] === b)),
    });
  }
  return out.reverse();
}

/**
 * Squad lists embedded in a Source A HTML page state (series `/team-squad` and similar). Looks for state values that
 * carry team + player name arrays; returns `[{ team, key, players, complete, kind }]`. Empty when the page has no squad block.
 * Does not invent names — only copies what the page already lists. Wired for a future feed step; Preview uses card XIs + history today.
 */
export function parseSquadPage(html, pageStateFn, stateAtFn) {
  const state = pageStateFn(html);
  if (!state || typeof state !== "object") return [];
  const out = [];
  const seen = new Set();
  const pushRow = (row, kind) => {
    if (!row || typeof row !== "object") return;
    const team = row.team || row.teamName || row.t_n || row.n || row.name || "";
    const list = row.players || row.p || row.squad || row.xi || [];
    if (!team || !Array.isArray(list) || !list.length) return;
    const key = teamKey(team);
    if (seen.has(key)) return;
    const players = list.map((p) => {
      if (typeof p === "string") return { id: "", name: p };
      return { id: String(p.f_key || p.id || p.pid || ""), name: p.n || p.name || p.player || "" };
    }).filter((p) => p.name);
    if (!players.length) return;
    seen.add(key);
    out.push({ team, key, players, complete: players.length >= 11, kind: kind || (players.length >= 11 && players.length <= 13 ? "confirmed" : "named") });
  };
  for (const [path, val] of Object.entries(state)) {
    if (!/squad|playing.?xi|team.?sheet/i.test(path)) continue;
    const rows = Array.isArray(val) ? val : [val];
    for (const row of rows) pushRow(row);
  }
  if (!out.length && typeof stateAtFn === "function") {
    const hit = stateAtFn(state, "/team/getSquad") || stateAtFn(state, "/v3/getSquad");
    if (Array.isArray(hit)) for (const row of hit) pushRow(row, "named");
  }
  return out;
}
