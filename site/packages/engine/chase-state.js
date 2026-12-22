// Chase state vector from matches.json `ov` / `fow` / `tg` for a future win-probability chart.
// Pure: missing tape or target → null (never invent zeros). Wickets-at-over uses FOW runs vs over totals
// (exact ball markers need `fowb` when present).
import { FORMATS, SAME_SIDE } from "./util.js";

function teamKey(n) {
  const k = String(n || "").toLowerCase().replace(/\(w\)|women'?s?|\sw$/g, "").replace(/[^a-z0-9]/g, "");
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

/**
 * One chase checkpoint after completed over `over` (1-based).
 * `{ over, runs, wkts, target, need, ballsLeft, rrr }` or null when inputs are incomplete.
 * `schedBalls` defaults from format (T20 120, ODI 300, …); Tests/FC return null (no fixed chase overs).
 */
export function chaseState({ ov, fow, tg, over, fmt, bpo = 6 }) {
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
  const ballsDone = over * (bpo || 6);
  const ballsLeft = Math.max(0, schedOvers * (bpo || 6) - ballsDone);
  const need = Math.max(0, target - runs);
  const rrr = ballsLeft > 0 ? (need * 6) / ballsLeft : (need > 0 ? Infinity : 0);
  return { over, runs, wkts, target, need, ballsLeft, rrr };
}

/** Full chase tape: one state per completed over that has a target. Empty → []. */
export function chaseTape({ ov, fow, tg, fmt, bpo = 6 }) {
  if (!Array.isArray(ov) || !ov.length || !(Number(tg) > 0)) return [];
  const out = [];
  for (let o = 1; o <= ov.length; o += 1) {
    const s = chaseState({ ov, fow, tg, over: o, fmt, bpo });
    if (s) out.push(s);
  }
  return out;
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
  const typ = name === "T20" || name === "Hundred" || name === "T10" ? 7.5 : name === "ODI" || name === "O60" ? 5.5 : 6.5;
  const rrr = state.rrr === Infinity ? 99 : Number(state.rrr);
  if (!Number.isFinite(rrr)) return null;
  const x = (typ - rrr) / 2.0;
  const p = 1 / (1 + Math.exp(-x));
  return Math.min(0.99, Math.max(0.01, p));
}

/** Win-prob series for a chase tape: `{ over, p }` points. Empty when no target / tape. */
export function winProbSeries({ ov, fow, tg, fmt, bpo = 6 }) {
  const out = [];
  for (const s of chaseTape({ ov, fow, tg, fmt, bpo })) {
    const p = chaseWinProb(s, fmt);
    if (p != null) out.push({ over: s.over, p });
  }
  return out;
}
