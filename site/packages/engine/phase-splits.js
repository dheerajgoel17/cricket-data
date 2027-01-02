// Team PP / middle / death from matches.json `ov`, and batter × phase helpers for `ph` companion columns.
// Pure: a missing tape is null — never a fake zero. Keep windows equal to parse.py PHASE_WINDOWS.
import { MIN_SAMPLE } from "./matchups.js";
import { FORMATS, round, SAME_SIDE, WOMEN_TAG } from "./util.js";

function teamKey(n) {
  const k = String(n || "").toLowerCase().replace(WOMEN_TAG, "").replace(/[^a-z0-9]/g, "");
  return SAME_SIDE[k] || k;
}

export const PHASES = [
  { key: "pp", label: "Powerplay", short: "PP" },
  { key: "middle", label: "Middle", short: "Middle" },
  { key: "death", label: "Death", short: "Death" },
];

/** Inclusive 1-based over ranges [start, end] for PP / middle / death. Null for Test / FC. */
export function phaseWindows(fmt) {
  const name = typeof fmt === "number" ? FORMATS[fmt] : fmt;
  if (name === "T20") return [[1, 6], [7, 15], [16, 20]];
  if (name === "ODI") return [[1, 10], [11, 40], [41, 50]];
  if (name === "T10") return [[1, 3], [4, 7], [8, 10]];
  if (name === "Hundred") return [[1, 5], [6, 15], [16, 20]];
  if (name === "O60") return [[1, 12], [13, 48], [49, 60]];
  return null;
}

/**
 * Runs scored in each phase from a cumulative over tape (`ov[i]` = total after over i+1).
 * A phase that never started is null. A phase that started but the innings ended early uses the last
 * completed over and sets `complete: false`. Empty / missing tape → null (never zeros).
 */
export function phaseRuns(ov, windows) {
  if (!windows?.length || !Array.isArray(ov) || !ov.length) return null;
  const tape = ov.map(Number);
  if (tape.some((n) => !Number.isFinite(n))) return null;
  const at = (over) => {
    if (over < 1) return 0;
    if (tape.length >= over) return tape[over - 1];
    return null;
  };
  return windows.map(([start, end], i) => {
    const before = start <= 1 ? 0 : at(start - 1);
    if (before == null) {
      return { ...PHASES[i], start, end, runs: null, complete: false };
    }
    const full = at(end);
    if (full != null) {
      return { ...PHASES[i], start, end, runs: full - before, complete: true };
    }
    const last = tape[tape.length - 1];
    const lastOver = tape.length;
    if (lastOver < start) {
      return { ...PHASES[i], start, end, runs: null, complete: false };
    }
    return { ...PHASES[i], start, end, runs: last - before, complete: false };
  });
}

/**
 * History-match index for a schedule fixture (same sides, format, start day ±1).
 * Returns -1 when the history has not landed yet.
 */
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
  let best = -1, bestDist = Infinity;
  for (let m = 0; m < store.n; m++) {
    if (M.f[m] !== fmt) continue;
    if (!((M.a[m] === a && M.b[m] === b) || (M.a[m] === b && M.b[m] === a))) continue;
    const dist = Math.abs(Date.parse(`${M.d[m]}T00:00:00Z`) - dayMs);
    if (dist <= 36 * 3600 * 1000 && dist < bestDist) { best = m; bestDist = dist; }
  }
  return best;
}

/**
 * Per-innings PP / middle / death for a matches.json row. Null when the format has no phases.
 * An innings with no tape has `phases: null` (provisional totals-only) — never zeros.
 */
export function phaseSplits(store, m) {
  const M = store?.M;
  if (m == null || m < 0 || !M) return null;
  const fmt = M.f?.[m];
  const windows = phaseWindows(fmt);
  if (!windows) return null;
  const inns = M.inn?.[m] || [];
  const tapes = M.ov?.[m];
  const out = [];
  const n = Math.max(inns.length, Array.isArray(tapes) ? tapes.length : 0);
  for (let k = 0; k < n; k++) {
    const teamIx = inns[k]?.[0];
    const tape = tapes?.[k];
    const phases = phaseRuns(tape, windows);
    out.push({
      i: k,
      teamIx: teamIx ?? -1,
      team: teamIx >= 0 ? store.teamName(teamIx, true) : `Innings ${k + 1}`,
      phases,
    });
  }
  return { fmt: FORMATS[fmt] || fmt, windows, inns: out };
}

/**
 * Venue / sample averages: 1st and 2nd innings mean runs in each phase.
 * Only innings with a tape count; missing tape is skipped, not zero.
 */
export function venuePhaseAverages(store, ms, fmt) {
  const windows = phaseWindows(fmt);
  if (!windows) return null;
  const M = store?.M;
  const slots = [windows.map(() => [0, 0]), windows.map(() => [0, 0])];
  for (const m of ms || []) {
    const tapes = M.ov?.[m];
    if (!Array.isArray(tapes)) continue;
    for (let k = 0; k < Math.min(2, tapes.length); k++) {
      const phases = phaseRuns(tapes[k], windows);
      if (!phases) continue;
      for (let i = 0; i < phases.length; i++) {
        if (phases[i].runs == null) continue;
        slots[k][i][0] += phases[i].runs;
        slots[k][i][1] += 1;
      }
    }
  }
  const mean = (pair) => (pair[1] ? Math.round((pair[0] / pair[1]) * 10) / 10 : null);
  return {
    windows,
    rows: [
      { label: "1st inns", runs: slots[0].map(mean), n: slots[0].map((p) => p[1]) },
      { label: "2nd inns", runs: slots[1].map(mean), n: slots[1].map((p) => p[1]) },
    ],
  };
}

/** Display runs for a phase cell: null when he faced no ball there (not a duck). */
export function phaseFacedRuns(ph, i) {
  if (!ph?.b || ph.b[i] == null) return null;
  if (!(ph.b[i] > 0)) return null;
  return ph.r[i];
}

/**
 * Ground heat model: this-match innings (when the history row is in) then venue 1st/2nd averages.
 * Null for Test/FC. Missing tapes stay null — never zeros.
 */
export function groundPhaseHeat(store, ms, fmt, fx) {
  const windows = phaseWindows(fmt);
  if (!windows) return null;
  const cols = PHASES.map((p) => p.short);
  const rows = [];
  if (fx) {
    const m = matchIndexForFixture(store, fx);
    const split = m >= 0 ? phaseSplits(store, m) : null;
    if (split?.inns?.length) {
      for (const inn of split.inns) {
        rows.push({
          label: inn.team || `Innings ${inn.i + 1}`,
          values: inn.phases ? inn.phases.map((p) => p.runs) : [null, null, null],
        });
      }
    }
  }
  const avg = venuePhaseAverages(store, ms, fmt);
  if (avg) {
    for (const r of avg.rows) {
      rows.push({ label: `${r.label} avg`, values: r.runs });
    }
  }
  if (!rows.length) {
    rows.push({ label: "1st inns avg", values: [null, null, null] }, { label: "2nd inns avg", values: [null, null, null] });
  }
  return { cols, rows };
}

/**
 * Last-N batting innings as heat rows (newest last). `rows` from Store.playerRows().bat with `ph`.
 */
export function playerPhaseRows(bat, { fmt, lastN = 8, teamName } = {}) {
  const fmtIdx = typeof fmt === "number" ? fmt : FORMATS.indexOf(fmt);
  const list = (bat || []).filter((r) => (fmtIdx < 0 || r.fmt === fmtIdx) && r.ph);
  const slice = lastN > 0 ? list.slice(-lastN) : list;
  return slice.map((r) => ({
    // A player can face the same side several times in the last eight innings; the date keeps every row distinct.
    label: [teamName ? teamName(r.opp, true) : "", String(r.date || "").slice(5)].filter(Boolean).join(" · "),
    opp: teamName ? teamName(r.opp, true) : "",
    date: r.date,
    m: r.m,
    i: r.i,
    runs: PHASES.map((_, k) => phaseFacedRuns(r.ph, k)),
  }));
}

/**
 * Squad batter × phase totals for one format (runs; 0-ball phases omitted per innings then summed).
 */
export function teamPhaseRows(players, { fmt } = {}) {
  const fmtIdx = typeof fmt === "number" ? fmt : FORMATS.indexOf(fmt ?? "");
  return (players || []).map((p) => {
    const acc = [0, 0, 0], seen = [false, false, false];
    for (const r of p.bat || []) {
      if (fmtIdx >= 0 && r.fmt !== fmtIdx) continue;
      if (!r.ph) continue;
      for (let k = 0; k < 3; k++) {
        const v = phaseFacedRuns(r.ph, k);
        if (v == null) continue;
        acc[k] += v;
        seen[k] = true;
      }
    }
    return { label: p.name, p: p.p, runs: acc.map((v, k) => (seen[k] ? v : null)) };
  }).filter((row) => row.runs.some((v) => v != null));
}

/** The overs of each phase as words, for under a table (the Hundred counts balls); empty for a format with no phases. */
export function phaseRanges(fmt) {
  const windows = phaseWindows(fmt);
  if (!windows) return "";
  const hundred = (typeof fmt === "number" ? FORMATS[fmt] : fmt) === "Hundred";
  const [pp, middle, death] = windows.map(([a, b]) => (hundred ? `${(a - 1) * 5 + 1}-${b * 5}` : `${a}-${b}`));
  return `PP ${hundred ? "balls" : "overs"} ${pp}, middle ${middle}, death ${death}`;
}

/**
 * One player's career record by phase on one side (0 batting, 1 bowling) in one format, from a `p/NN-phs.json` column file. Batting has a strike rate,
 * bowling an economy (runs conceded an over); `outs` is every dismissal for a batter and the bowler's wickets for a bowler. Nothing under a rate is null.
 */
export function phaseRecordRows(cols, playerIdx, fmtIdx, side) {
  const out = [];
  for (let k = 0; k < (cols?.p?.length || 0); k++) {
    if (cols.p[k] !== playerIdx || cols.f[k] !== fmtIdx || cols.s[k] !== side) continue;
    const balls = cols.b[k], runs = cols.r[k], outs = cols.w[k];
    out.push({
      phase: cols.k[k], label: PHASES[cols.k[k]].short, innings: cols.n[k], balls, runs, outs,
      sr: !side && balls > 0 ? round((100 * runs) / balls, 1) : null,
      econ: side && balls > 0 ? round((6 * runs) / balls, 2) : null,
      average: outs > 0 ? round(runs / outs, 1) : null,
      dot: balls > 0 ? round(cols.d[k] / balls, 4) : null,
      boundary: balls > 0 ? round((cols.x4[k] + cols.x6[k]) / balls, 4) : null,
      low: balls < MIN_SAMPLE,
    });
  }
  return out.sort((a, b) => a.phase - b.phase);
}

/** The header of a phase record table: the side (0 batting, 1 bowling), then a column per phase. */
export const phaseRecordColumns = (side) => [side ? "Bowling" : "Batting", ...PHASES.map((p) => p.short)];

/** One side of a phase record as table rows, a column per phase. "-" where there is nothing, and for a rate under `MIN_SAMPLE` balls. */
export function phaseRecordGrid(rows, side) {
  const by = PHASES.map((_, k) => rows.find((r) => r.phase === k));
  const line = (name, show) => [name, ...by.map((r) => (r ? show(r) : "-"))];
  const rate = (name, key, show) => line(name, (r) => (r.low || r[key] == null ? "-" : show(r[key])));
  const share = (v) => `${Math.round(v * 100)}%`;
  return [
    line("Innings", (r) => String(r.innings)),
    line("Balls", (r) => String(r.balls)),
    line("Runs", (r) => String(r.runs)),
    line(side ? "Wickets" : "Outs", (r) => String(r.outs)),
    side ? rate("Economy", "econ", (v) => v.toFixed(2)) : rate("Strike rate", "sr", (v) => v.toFixed(0)),
    rate("Average", "average", (v) => v.toFixed(1)),
    rate("Dot balls", "dot", share),
    rate("4s and 6s", "boundary", share),
  ];
}
