// Chase state vector from matches.json `ov` / `fow` / `tg` for a future win-probability chart.
// Pure: missing tape or target → null (never invent zeros). Wickets-at-over uses FOW runs vs over totals
// (exact ball markers need `fowb` when present).
import { FORMATS, SAME_SIDE, WOMEN_TAG } from "./util.js";

function teamKey(n) {
  const k = String(n || "").toLowerCase().replace(WOMEN_TAG, "").replace(/[^a-z0-9]/g, "");
  return SAME_SIDE[k] || k;
}

/** History-match index for a schedule fixture (same sides, format, start day ±1). -1 when absent. */
export function matchIndexForFixture(store, fx) {
  const M = store?.M;
  if (!M?.id || !fx) return -1;
  // No row yet for a fixture still called Upcoming: the ±1 day window would otherwise let the same sides' previous game answer for it.
  if (/^upcoming$/i.test(String(fx.status || ""))) return -1;
  let a = fx.a_ix, b = fx.b_ix;
  if (!(a >= 0) || !(b >= 0)) {
    const teams = store.teams || [];
    const ix = (name) => teams.findIndex((t) => teamKey(t?.n) === teamKey(name));
    if (!(a >= 0)) a = ix(fx.a);
    if (!(b >= 0)) b = ix(fx.b);
  }
  if (!(a >= 0) || !(b >= 0)) return -1;
  const day = String(fx.start || fx.date || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return -1;
  const fmtName = fx.fmt || "T20";
  const formats = store.index?.formats || FORMATS;
  const fmt = formats.indexOf(fmtName);
  if (fmt < 0) return -1;
  const dayMs = Date.parse(`${day}T00:00:00Z`);
  let best = -1, bestAbs = Infinity;
  for (let m = 0; m < M.id.length; m++) {
    if (M.f[m] !== fmt) continue;
    const sides = new Set([M.a[m], M.b[m]]);
    if (!sides.has(a) || !sides.has(b)) continue;
    const d = String(M.d[m] || "").slice(0, 10);
    const abs = Math.abs(Date.parse(`${d}T00:00:00Z`) - dayMs);
    if (abs <= 86400000 && abs < bestAbs) {
      best = m;
      bestAbs = abs;
    }
  }
  return best;
}

/** Wickets fallen by the end of over `over` (1-based) from parallel `ov` + `fow` (runs at each wicket). */
export function wicketsAtOver(ov, fow, over) {
  if (!Array.isArray(ov) || !ov.length || !(over >= 1)) return null;
  if (over > ov.length) return null;
  const runs = ov[over - 1];
  if (!Number.isFinite(runs)) return null;
  if (!Array.isArray(fow) || !fow.length) return 0;
  let w = 0;
  for (const r of fow) {
    if (Number.isFinite(r) && r <= runs) w += 1;
  }
  return w;
}

/** The Hundred is bowled in sets of five balls, so its `ov` tape steps five balls at a time; every other format in overs of six. */
export function ballsPerOver(name) {
  return name === "Hundred" ? 5 : 6;
}

/** Balls in an "overs.balls" figure: 16.3 is sixteen overs and three balls. */
function ballsIn(overs, bpo) {
  const whole = Math.floor(overs);
  return whole * bpo + Math.round((overs - whole) * 10);
}

/**
 * One chase checkpoint after completed over `over` (1-based).
 * `{ over, runs, wkts, target, need, ballsLeft, rrr }` or null when inputs are incomplete. `rrr` is per six balls in every format.
 * A cut chase also carries `stretch`: how many times longer a full innings is.
 * The chase is as long as its format (T20 120 balls, The Hundred 100, ODI 300, …) unless `overs` says rain cut it; Tests/FC return null (no fixed chase overs).
 */
export function chaseState({ ov, fow, tg, over, fmt, overs = null }) {
  const name = typeof fmt === "number" ? FORMATS[fmt] : fmt;
  const oversByFmt = { T20: 20, ODI: 50, T10: 10, Hundred: 20, O60: 60 };
  const schedOvers = oversByFmt[name];
  if (!schedOvers || !(over >= 1)) return null;
  if (!Array.isArray(ov) || ov.length < over) return null;
  const runs = ov[over - 1];
  if (!Number.isFinite(runs)) return null;
  const target = Number(tg);
  if (!(target > 0)) return null;
  const wkts = wicketsAtOver(ov, fow, over);
  if (wkts == null) return null;
  const bpo = ballsPerOver(name);
  const full = schedOvers * bpo;
  const total = overs > 0 ? ballsIn(overs, bpo) : full;
  const ballsLeft = Math.max(0, total - over * bpo);
  const need = Math.max(0, target - runs);
  const rrr = ballsLeft > 0 ? (need * 6) / ballsLeft : (need > 0 ? Infinity : 0);
  return { over, runs, wkts, target, need, ballsLeft, rrr, ...(total < full ? { stretch: full / total } : {}) };
}

/** Full chase tape: one state per completed over that has a target. Empty → []. */
export function chaseTape({ ov, fow, tg, fmt, overs = null }) {
  if (!Array.isArray(ov) || !ov.length || !(Number(tg) > 0)) return [];
  const out = [];
  for (let o = 1; o <= ov.length; o += 1) {
    const s = chaseState({ ov, fow, tg, over: o, fmt, overs });
    if (s) out.push(s);
  }
  return out;
}

/**
 * The required rate (per six balls) at which a chase is even money. The Hundred scores faster than a T20 does: 8.8 was fitted on its
 * chases before 2025 and checked on those of 2025-26 (docs/WIN_PROB_BACKTEST.md). scripts/chase_winprob_backtest.py keeps the same figures.
 */
const EVEN_RATE = { T20: 7.5, T10: 7.5, Hundred: 8.8, ODI: 5.5, O60: 5.5 };

/**
 * A shorter chase is scored faster, so its even-money rate is higher: the rate above times `stretch` to this power. Fitted on rain-cut
 * chases before 2023 and checked on those since (docs/WIN_PROB_BACKTEST.md). A full-length chase has no stretch and is unchanged.
 */
const CUT_LIFT = { T20: 0.4, ODI: 0.6 };

/** The chance as shown: to the nearest 5 and never 0 or 100, which is as fine as the estimate is. */
export function roughPct(p) {
  return Math.min(95, Math.max(5, Math.round(p * 20) * 5));
}

/**
 * Backtested RRR heuristic P(chase wins) — see docs/WIN_PROB_BACKTEST.md.
 * Slightly better holdout log loss than empirical cells overall; ECE ~5%.
 * Returns null when state is incomplete.
 */
export function chaseWinProb(state, fmt) {
  if (!state || !(state.target > 0)) return null;
  if (state.need <= 0) return 0.95;
  if (!(state.ballsLeft > 0)) return 0.05;
  const name = typeof fmt === "number" ? FORMATS[fmt] : fmt;
  const typ = (EVEN_RATE[name] ?? 6.5) * (state.stretch > 1 ? state.stretch ** (CUT_LIFT[name] ?? 0) : 1);
  const rrr = state.rrr === Infinity ? 99 : Number(state.rrr);
  if (!Number.isFinite(rrr)) return null;
  const x = (typ - rrr) / 2.0;
  const p = 1 / (1 + Math.exp(-x));
  return Math.min(0.99, Math.max(0.01, p));
}

/** Win-prob series for a chase tape: `{ over, p }` points. Empty when no target / tape. */
export function winProbSeries({ ov, fow, tg, fmt, overs = null }) {
  const out = [];
  for (const s of chaseTape({ ov, fow, tg, fmt, overs })) {
    const p = chaseWinProb(s, fmt);
    if (p != null) out.push({ over: s.over, p });
  }
  return out;
}

/**
 * What the chase chart needs for history match `m`, the same for the site and the app: `{ ov, fow, tg, fmt, overs }`, or null when a figure would be a guess.
 * `overs` is the chase's length where it differs from the format's (`M.tgo`, from matches-ov.json); 0 means rain cut it after it began (or it cannot be told),
 * so no one target held and nothing is drawn. Without a stated target it is the first innings plus one, except in a match decided by a weather rule.
 */
export function chaseInputs(store, m, fallbackFmt = "T20") {
  const M = store?.M;
  if (!M || !(m >= 0)) return null;
  const fmt = (store.index?.formats || FORMATS)[M.f[m]] || fallbackFmt;
  if (M.tgo?.[m] === 0) return null;
  let tg = M.tg?.[m]?.[1];
  if (!(tg > 0)) {
    if (M.dls?.[m]) return null;
    const first = M.inn?.[m]?.[0]?.[1];
    if (!Number.isFinite(first)) return null;
    tg = first + 1;
  }
  return { ov: M.ov?.[m]?.[1], fow: M.fow?.[m]?.[1] || [], tg, fmt, overs: M.tgo?.[m] ?? null };
}
