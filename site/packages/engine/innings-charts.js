// Manhattan (runs per over) and worm (cumulative runs + wicket markers) from matches.json `ov` / `fow` / `fowb`.
// Pure: every figure comes from the published columns. A missing tape is null — never a fake zero.

import { teamKey } from "./lines.js";

const RESULT_WORD = { 0: "won", 1: "Tie", 2: "No Result", 3: "Draw" };

function oversFromBalls(balls, bpo = 6) {
  if (balls === null || balls === undefined || balls === "") return null; // no ball count recorded: blank, never "0 ov" (Number(null) is 0)
  const n = Number(balls), bp = Number(bpo) || 6;
  if (!Number.isFinite(n) || n < 0 || bp < 1) return null;
  return Math.floor(n / bp) + (n % bp) / 10;
}

/**
 * Runs scored in each completed over from a cumulative over tape.
 * `ov[i]` = total runs after over i+1; bar[i] = ov[i] - (ov[i-1] ?? 0).
 * Empty / missing tape → null (caller shows “not recorded”).
 */
export function manhattanBars(ov) {
  if (!Array.isArray(ov) || !ov.length) return null;
  const bars = [];
  for (let i = 0; i < ov.length; i++) {
    const cur = Number(ov[i]);
    if (!Number.isFinite(cur)) return null;
    const prev = i ? Number(ov[i - 1]) : 0;
    bars.push({ over: i + 1, runs: cur - (Number.isFinite(prev) ? prev : 0), cum: cur });
  }
  return bars;
}

/**
 * Worm points: one per completed over — `{ over, runs }` cumulative.
 */
export function wormSeries(ov) {
  if (!Array.isArray(ov) || !ov.length) return null;
  return ov.map((runs, i) => ({ over: i + 1, runs: Number(runs) })).filter((p) => Number.isFinite(p.runs));
}

/**
 * Exact over index (1-based, fractional) from legal balls at the fall, using balls-per-over.
 * e.g. 7 legal balls at bpo 6 → over 2.1 (second over, first ball).
 */
export function overFromBalls(balls, bpo = 6) {
  const n = Number(balls), bp = Number(bpo) || 6;
  if (!Number.isFinite(n) || n < 0 || bp < 1) return null;
  if (n === 0) return 0;
  const completed = Math.floor((n - 1) / bp);
  const ballInOver = ((n - 1) % bp) + 1;
  return completed + ballInOver / 10;
}

/**
 * Approximate wicket over from the tape alone: first completed over whose cumulative ≥ fall score.
 * Mid-over wickets snap forward (audit: exact only ~44% without fowb).
 */
export function approxOverFromTape(ov, score) {
  if (!Array.isArray(ov) || !ov.length || !Number.isFinite(Number(score))) return null;
  const s = Number(score);
  for (let i = 0; i < ov.length; i++) {
    if (Number(ov[i]) >= s) return i + 1;
  }
  return ov.length;
}

/**
 * Wicket markers for a worm: `{ wicket, runs, over, exact }`.
 * Prefer `fowb` (legal balls) for exact placement; else approximate from `ov` and set exact=false.
 */
export function wicketMarks(fow, fowb, ov, bpo = 6) {
  if (!Array.isArray(fow) || !fow.length) return [];
  const out = [];
  for (let i = 0; i < fow.length; i++) {
    const runs = Number(fow[i]);
    if (!Number.isFinite(runs)) continue;
    const balls = Array.isArray(fowb) && fowb[i] != null ? Number(fowb[i]) : null;
    let over = balls != null && Number.isFinite(balls) ? overFromBalls(balls, bpo) : null;
    let exact = over != null;
    if (over == null) over = approxOverFromTape(ov, runs);
    if (over == null) continue;
    out.push({ wicket: i + 1, runs, over, exact });
  }
  return out;
}

/**
 * Full chart payload for one innings row of a match: bars, worm, markers, and whether markers are exact.
 * Returns null when there is no over tape (provisional totals-only / not yet published).
 */
export function inningsChart(ov, fow = [], fowb = [], bpo = 6) {
  const bars = manhattanBars(ov);
  if (!bars) return null;
  const worm = wormSeries(ov) || [];
  const marks = wicketMarks(fow, fowb, ov, bpo);
  return {
    bars,
    worm,
    marks,
    exactMarks: marks.length > 0 && marks.every((m) => m.exact),
    approxMarks: marks.some((m) => !m.exact),
  };
}

/**
 * Find the matches.json index for a schedule fixture (same sides, format, start day ±1).
 * Returns -1 when the history has not landed yet (upcoming, or not in the build).
 */
export function matchIndexForFixture(store, fx) {
  const M = store?.M;
  if (!M?.id || !fx) return -1;
  const a = fx.a_ix, b = fx.b_ix;
  if (!(a >= 0) || !(b >= 0)) return -1;
  const day = String(fx.start || fx.date || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return -1;
  const fmtName = fx.fmt || "T20";
  const formats = store.index?.formats || ["T20", "ODI", "Test", "Hundred", "T10", "O60", "FC"];
  const fmt = formats.indexOf(fmtName);
  if (fmt < 0) return -1;
  const dayMs = Date.parse(`${day}T00:00:00Z`);
  let best = -1, bestDist = Infinity, ambiguous = false;
  for (let m = 0; m < store.n; m++) {
    if (M.f[m] !== fmt) continue;
    if (!((M.a[m] === a && M.b[m] === b) || (M.a[m] === b && M.b[m] === a))) continue;
    const dist = Math.abs(Date.parse(`${M.d[m]}T00:00:00Z`) - dayMs);
    if (dist > 36 * 3600 * 1000) continue;
    if (dist < bestDist) { best = m; bestDist = dist; ambiguous = false; }
    else if (dist === bestDist) ambiguous = true;
  }
  return ambiguous ? -1 : best;
}

/**
 * A finished-match scoreboard built from matches.json when the schedule row (and its
 * `archivedFinal`) has aged off. Team totals only — player rows live in the player shards.
 * Null when the fixture is not in the store or has no usable innings totals.
 */
export function archivedFinalFromStore(store, fx) {
  const m = matchIndexForFixture(store, fx);
  if (m < 0) return null;
  const M = store.M;
  const inns = M.inn?.[m];
  if (!Array.isArray(inns) || !inns.length) return null;
  const bpo = Number(M.bpo?.[m]) || 6;
  const nameOf = (ix) => {
    if (!(ix >= 0)) return "";
    const t = store.teams?.[ix];
    return t?.n || (typeof store.teamName === "function" ? store.teamName(ix, true) : "");
  };
  const card = [];
  const byTeam = new Map();
  for (let i = 0; i < inns.length; i++) {
    const row = inns[i];
    if (!Array.isArray(row) || row.length < 4) continue;
    const tix = row[0], runs = row[1], wkts = row[2], balls = row[3];
    if (!(tix >= 0) || typeof runs !== "number" || runs < 0) continue;
    const team = nameOf(tix);
    if (!team) continue;
    const overs = oversFromBalls(balls, bpo);
    const part = typeof wkts === "number" ? `${runs}/${wkts}` : String(runs);
    card.push({ n: i + 1, team, runs, wkts: typeof wkts === "number" ? wkts : null, overs, batters: [], bowlers: [], xi: [] });
    const prev = byTeam.get(tix);
    if (!prev) byTeam.set(tix, { name: team, runs, wkts: typeof wkts === "number" ? wkts : null, overs, display: part });
    else byTeam.set(tix, { name: team, runs: null, wkts: null, overs: null, display: `${prev.display} & ${part}` });
  }
  if (!card.length) return null;
  const teams = [];
  const seen = new Set();
  for (const [name, ix] of [[fx.a, fx.a_ix], [fx.b, fx.b_ix]]) {
    let hit = ix >= 0 ? byTeam.get(ix) : null;
    if (!hit && name) hit = [...byTeam.values()].find((t) => teamKey(t.name) === teamKey(name));
    if (hit && !seen.has(hit.name)) { teams.push(hit); seen.add(hit.name); }
  }
  for (const hit of byTeam.values()) {
    if (!seen.has(hit.name)) { teams.push(hit); seen.add(hit.name); }
  }
  let summary = String(fx.result || "").trim();
  if (!summary) {
    const r = M.r?.[m], w = M.w?.[m], winner = w >= 0 ? nameOf(w) : "";
    // no name for the winner index: leave the result line empty rather than publish the bare word "won"
    if (r === 0) { if (winner) summary = `${winner} won`; }
    else if (RESULT_WORD[r]) summary = RESULT_WORD[r];
  }
  return {
    status: "final",
    archivedSummary: true,
    archiveSource: "store",
    start: fx.start,
    fmt: fx.fmt,
    teams,
    card,
    summary,
  };
}

/**
 * Every innings chart for a match index, labelled by batting side name when possible.
 * `bpo` defaults from `M.bpo[m]` or 6.
 */
export function matchInningsCharts(store, m) {
  const M = store?.M;
  if (m == null || m < 0 || !M?.ov?.[m]) return [];
  const bpo = Number(M.bpo?.[m]) || 6;
  const inns = M.inn?.[m] || [];
  const out = [];
  for (let k = 0; k < (M.ov[m] || []).length; k++) {
    const chart = inningsChart(M.ov[m][k], M.fow?.[m]?.[k] || [], M.fowb?.[m]?.[k] || [], bpo);
    if (!chart) continue;
    const teamIx = inns[k]?.[0];
    out.push({
      i: k,
      teamIx: teamIx ?? -1,
      team: teamIx >= 0 ? store.teamName(teamIx, true) : `Innings ${k + 1}`,
      ...chart,
    });
  }
  return out;
}
