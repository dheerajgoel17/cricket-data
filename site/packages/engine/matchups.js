// Batter vs pace/spin and bowler vs LHB/RHB from player-shard companion columns (`mw` / `bw`).
// Style and hand come from source player profiles — never ball-tracking. Thin samples use MIN_SAMPLE.
import { fairOdds, wilson } from "./stats.js";
import { FORMATS, round } from "./util.js";

/** Balls needed before a matchup rate is treated as usable (show n either way). */
export const MIN_SAMPLE = 6;

export const BATTER_MATCHUPS = [
  { key: "pace", label: "vs Pace", short: "Pace" },
  { key: "spin", label: "vs Spin", short: "Spin" },
];

export const BOWLER_MATCHUPS = [
  { key: "lhb", label: "vs LHB", short: "LHB" },
  { key: "rhb", label: "vs RHB", short: "RHB" },
];

const Z = [0, 0, 0, 0, 0, 0];

/** Unpack a fixed [r, b, out, f, s, d] cell. Missing / empty → null (never fake zeros as a sample). */
export function matchupCell(raw) {
  if (!raw || !Array.isArray(raw) || raw.length < 2) return null;
  const b = Number(raw[1]) || 0;
  if (!(b > 0)) return null;
  return {
    r: Number(raw[0]) || 0,
    b,
    out: Number(raw[2]) || 0,
    f: Number(raw[3]) || 0,
    s: Number(raw[4]) || 0,
    d: Number(raw[5]) || 0,
  };
}

function rate(cell) {
  if (!cell || !(cell.b > 0)) return null;
  return {
    avg: cell.out > 0 ? round(cell.r / cell.out, 1) : null,
    sr: round((100 * cell.r) / cell.b, 1),
    boundary: round((cell.f + cell.s) / cell.b, 4),
    dot: round(cell.d / cell.b, 4),
    dismiss: cell.out > 0 ? round(cell.b / cell.out, 1) : null,
    low: cell.b < MIN_SAMPLE,
    ...cell,
  };
}

function sumCells(cells) {
  const out = { r: 0, b: 0, out: 0, f: 0, s: 0, d: 0 };
  for (const c of cells) {
    if (!c) continue;
    out.r += c.r; out.b += c.b; out.out += c.out; out.f += c.f; out.s += c.s; out.d += c.d;
  }
  return out.b > 0 ? out : null;
}

/**
 * Career (or window) batter vs pace / spin from `mw` companion rows attached to batting innings.
 * Returns `[{ key, label, short, n, avg, sr, boundary, dot, dismiss, low, … }]` — empty when no profile-backed balls.
 * @param {object[]} bat
 * @param {{ fmt?: string|number, lastN?: number }} [opts]
 */
export function batterMatchupRows(bat, { fmt, lastN = 0 } = {}) {
  const fmtIdx = typeof fmt === "number" ? fmt : FORMATS.indexOf(fmt);
  let list = (bat || []).filter((r) => (fmtIdx < 0 || r.fmt === fmtIdx) && r.mw);
  if (lastN > 0) list = list.slice(-lastN);
  const pace = [], spin = [];
  for (const r of list) {
    const cells = r.mw;
    const p = matchupCell(cells?.pace || cells?.[0]);
    const s = matchupCell(cells?.spin || cells?.[1]);
    if (p) pace.push(p);
    if (s) spin.push(s);
  }
  const rows = [
    { ...BATTER_MATCHUPS[0], ...rate(sumCells(pace)), n: sumCells(pace)?.b || 0 },
    { ...BATTER_MATCHUPS[1], ...rate(sumCells(spin)), n: sumCells(spin)?.b || 0 },
  ].filter((r) => r.n > 0);
  return rows;
}

/**
 * Career bowler vs LHB / RHB from `bw` companion rows on bowling spells.
 * @param {object[]} bowl
 * @param {{ fmt?: string|number, lastN?: number }} [opts]
 */
export function bowlerHandRows(bowl, { fmt, lastN = 0 } = {}) {
  const fmtIdx = typeof fmt === "number" ? fmt : FORMATS.indexOf(fmt);
  let list = (bowl || []).filter((r) => (fmtIdx < 0 || r.fmt === fmtIdx) && r.bw);
  if (lastN > 0) list = list.slice(-lastN);
  const lhb = [], rhb = [];
  for (const r of list) {
    const cells = r.bw;
    const l = matchupCell(cells?.lhb || cells?.[0]);
    const h = matchupCell(cells?.rhb || cells?.[1]);
    if (l) lhb.push(l);
    if (h) rhb.push(h);
  }
  return [
    { ...BOWLER_MATCHUPS[0], ...rate(sumCells(lhb)), n: sumCells(lhb)?.b || 0 },
    { ...BOWLER_MATCHUPS[1], ...rate(sumCells(rhb)), n: sumCells(rhb)?.b || 0 },
  ].filter((r) => r.n > 0);
}

/** Hit-rate style cell for heat colouring: boundary rate (or avg normalised) with Wilson band. */
export function matchupHeatValue(row, metric = "sr") {
  if (!row || !(row.n > 0)) return null;
  if (metric === "sr") return row.sr;
  if (metric === "avg") return row.avg;
  if (metric === "boundary") return row.boundary == null ? null : round(100 * row.boundary, 1);
  if (metric === "dot") return row.dot == null ? null : round(100 * row.dot, 1);
  return null;
}

/** Optional Wilson interval on boundary rate (fours+sixes / balls) for thin-sample honesty. */
export function matchupBoundaryCi(row) {
  if (!row || !(row.n > 0)) return { lo: null, hi: null };
  return wilson(row.f + row.s, row.b);
}

export function matchupFairBoundary(row) {
  const p = row?.boundary;
  return p != null ? fairOdds(p) : null;
}

/** Empty placeholder cells so a missing profile bucket is not drawn as zero. */
export function emptyMatchupPair() {
  return [Z.slice(), Z.slice()];
}

/**
 * One player's records against named opponents in one format, most balls first, from a `p/NN-vs.json` (as batter) or `p/NN-vb.json` (as bowler) column
 * file: `p` the player, `o` the opponent, `f` the format. Runs are off the bat and outs are the bowler's. A rate with nothing under it is null.
 */
export function headToHeadRows(cols, playerIdx, fmtIdx) {
  const out = [];
  for (let k = 0; k < (cols?.p?.length || 0); k++) {
    if (cols.p[k] !== playerIdx || cols.f[k] !== fmtIdx) continue;
    const balls = cols.b[k], runs = cols.r[k], outs = cols.w[k];
    out.push({
      opp: cols.o[k], innings: cols.n[k], balls, runs, outs,
      sr: balls > 0 ? round((100 * runs) / balls, 1) : null,
      average: outs > 0 ? round(runs / outs, 1) : null,
      dot: balls > 0 ? round(cols.d[k] / balls, 4) : null,
      boundary: balls > 0 ? round((cols.x4[k] + cols.x6[k]) / balls, 4) : null,
      low: balls < MIN_SAMPLE,
    });
  }
  return out.sort((a, b) => b.balls - a.balls || a.opp - b.opp);
}

/** How much of a player's innings (or spells) in one format came with ball-by-ball, which the named records are counted from. A scraped row (`pv`) has none. */
export function ballCoverage(rows, fmtIdx) {
  const list = (rows || []).filter((r) => r.fmt === fmtIdx);
  return { covered: list.filter((r) => !r.pv).length, total: list.length };
}

/** The same for the pace / spin and left / right splits, which also count a scraped innings whose ball-by-ball passed the scorecard check (`bb`). */
export function splitCoverage(rows, fmtIdx) {
  const list = (rows || []).filter((r) => r.fmt === fmtIdx);
  return { covered: list.filter((r) => !r.pv || r.bb).length, total: list.length };
}
