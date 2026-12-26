// Manhattan (runs per over) and worm (cumulative runs + wicket markers) from matches.json `ov` / `fow` / `fowb`.
// Pure: every figure comes from the published columns. A missing tape is null — never a fake zero.

import { teamKey } from "./lines.js";
import { sameSourceMatchId } from "./util.js";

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
  // a fixture built from the history names its own row
  if (Number.isInteger(fx.storeMatch) && fx.storeMatch >= 0 && fx.storeMatch < store.n) return fx.storeMatch;
  // No row yet for a fixture still called Upcoming: the ±1 day window would otherwise let the same sides' previous game answer for it.
  if (/^upcoming$/i.test(String(fx.status || ""))) return -1;
  const a = fx.a_ix, b = fx.b_ix;
  if (!(a >= 0) || !(b >= 0)) return -1;
  const day = String(fx.start || fx.date || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return -1;
  const fmtName = fx.fmt || "T20";
  const formats = store.index?.formats || ["T20", "ODI", "Test", "Hundred", "T10", "O60", "FC"];
  const fmt = formats.indexOf(fmtName);
  if (fmt < 0) return -1;
  // A multi-day age-group / first-class fixture may be labelled Test in the archive and FC in the store (or the other way round).
  // They are the same cricket; the unique day + sides match below still decides, and an ambiguous pair stays unmatched.
  const multiDay = [formats.indexOf("Test"), formats.indexOf("FC")].filter((i) => i >= 0);
  const fmts = multiDay.includes(fmt) ? multiDay : [fmt];
  const dayMs = Date.parse(`${day}T00:00:00Z`);
  let best = -1, bestDist = Infinity, tied = [];
  for (let m = 0; m < store.n; m++) {
    if (!fmts.includes(M.f[m])) continue;
    if (!((M.a[m] === a && M.b[m] === b) || (M.a[m] === b && M.b[m] === a))) continue;
    const dist = Math.abs(Date.parse(`${M.d[m]}T00:00:00Z`) - dayMs);
    if (dist > 36 * 3600 * 1000) continue;
    if (dist < bestDist) { best = m; bestDist = dist; tied = [m]; }
    else if (dist === bestDist) tied.push(m);
  }
  if (tied.length === 1) return best;
  // The store dates a late local game one day on; an adjacent-day meeting of the same sides can tie. The fixture's own
  // source match_id decides only when exactly one tied record carries that id — never fall back to the earlier date.
  if (tied.length > 1 && fx.match_id) {
    const named = tied.filter((m) => sameSourceMatchId(M.id?.[m], fx.match_id));
    if (named.length === 1) return named[0];
  }
  return -1;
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
 * The full batting and bowling card of a finished match, read from the stored rows of its competition (`ev/E.json`), for a fixture page whose
 * live card is gone and whose saved final has team totals only. `base` is that totals-only final (from `archivedFinalFromStore`); its innings
 * get the player rows and everything else is kept. Null when the match is not in the store, the build has no file for its competition, or no
 * row could be placed. A scraped row with no innings number (`i` 0) goes to its side's innings only when that side batted once; a scraped
 * dismissal is unknown (`k` < 0) and stays blank, never "not out". Player ids are the store's, kept apart from the source's (`pid`, not `id`).
 */
export async function storeScorecard(store, fx, base) {
  const m = matchIndexForFixture(store, fx);
  if (m < 0 || !base?.card?.length || typeof store.eventFile !== "function") return null;
  const M = store.M;
  const e = M.e?.[m];
  if (!(e >= 0)) return null;
  let d = null;
  try { d = await store.eventFile(e); } catch { return null; }
  if (!d) return null;
  const inns = M.inn?.[m] || [];
  const bpo = Number(M.bpo?.[m]) || 6;
  const kinds = store.index?.kinds || [];
  const teamOf = (ix) => store.teams?.[ix]?.n || (typeof store.teamName === "function" ? store.teamName(ix, true) : "");
  const nameOf = (p) => (typeof store.playerName === "function" ? store.playerName(p) : store.P?.nm?.[p]) || "";
  const pidOf = (p) => store.P?.id?.[p] || "";
  const only = (keep) => { const hits = inns.map((row, k) => (Array.isArray(row) && keep(row[0]) ? k : -1)).filter((k) => k >= 0); return hits.length === 1 ? hits[0] : -1; };
  // the innings (index into `inns`) a row belongs to: its own number when it has one, else the one innings that fits its side
  const batSlot = (i, t) => (i >= 1 ? (inns[i - 1]?.[0] === t ? i - 1 : -1) : only((x) => x === t));
  const bowlSlot = (i, t) => (i >= 1 ? (Array.isArray(inns[i - 1]) && inns[i - 1][0] !== t ? i - 1 : -1) : only((x) => x !== t));
  const bat = inns.map(() => []), bowl = inns.map(() => []);
  const B = d.bat || {}, W = d.bowl || {};
  for (let k = 0; k < (B.m?.length || 0); k++) {
    if (B.m[k] !== m) continue;
    const s = batSlot(B.i[k], B.t[k]), name = nameOf(B.p[k]);
    if (s < 0 || !name) continue;
    const runs = B.r[k], balls = B.b[k], kind = B.k[k];
    const how = kind > 0 ? { out: kinds[kind] !== "retired hurt", dismissal: kinds[kind] || "out" } : kind === 0 ? { out: false, dismissal: "not out" } : {};
    bat[s].push({ o: B.o?.[k] || 0, at: k, row: { pid: pidOf(B.p[k]), name, team: teamOf(B.t[k]), runs, balls, fours: B.f[k], sixes: B.s[k],
      sr: balls > 0 ? (100 * runs) / balls : null, ...how } });
  }
  for (let k = 0; k < (W.m?.length || 0); k++) {
    if (W.m[k] !== m) continue;
    const s = bowlSlot(W.i[k], W.t[k]), name = nameOf(W.p[k]);
    if (s < 0 || !name) continue;
    const n = W.n[k], conceded = W.c[k];
    bowl[s].push({ pid: pidOf(W.p[k]), name, team: teamOf(W.t[k]), overs: oversFromBalls(n, bpo), conceded, wickets: W.w[k], econ: n > 0 ? (bpo * conceded) / n : null });
  }
  let placed = false;
  const card = base.card.map((inn) => {
    const j = (inn.n || 0) - 1, row = inns[j];
    if (!Array.isArray(row) || teamKey(teamOf(row[0])) !== teamKey(inn.team)) return inn; // the saved innings is not this stored one: leave it as it was
    const batters = bat[j].sort((x, y) => (x.o && y.o ? x.o - y.o : x.at - y.at)).map((x) => x.row);
    if (batters.length || bowl[j].length) placed = true;
    const ex = row[15];
    return { ...inn, batters, bowlers: bowl[j], ...(typeof ex === "number" && ex >= 0 && !inn.extras ? { extras: { byes: 0, legByes: 0, wides: 0, noBalls: 0, penalty: 0, total: ex } } : {}) };
  });
  return placed ? { ...base, card, cardSource: "store" } : null;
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
