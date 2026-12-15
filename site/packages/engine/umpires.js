/** Umpire page summaries from stand + review rows. Honest nulls when a DRS sample is missing. */
import { FORMATS, round } from "./util.js";

export const REVIEW_LABELS = ["Struck down", "Upheld", "Technical failure"];
export const ROLE_LABELS = ["On-field", "TV", "Reserve", "Match referee"];

/**
 * Filter stand/review rows to one format (or all when `fmt` is null/undefined).
 * On-field stands only for LBW / wides / noballs rates.
 */
export function filterUmpireRows(rows, fmt) {
  const stand = (rows?.stand || []).filter((r) => fmt == null || r.fmt === fmt);
  const onField = stand.filter((r) => r.role === 0);
  const rev = (rows?.rev || []).filter((r) => fmt == null || r.fmt === fmt);
  return { stand, onField, rev };
}

/**
 * Aggregate one umpire for a format filter.
 * `reviews_*` rates are null when `reviews_n` is 0 (never show 0% with no sample — MDM/ODM/IT20 have no DRS).
 */
export function umpireSummary(rows, fmt) {
  const { onField, rev } = filterUmpireRows(rows, fmt);
  let lb = 0, bw = 0, wd = 0, nb = 0, bl = 0;
  const seen = new Set();
  for (const r of onField) {
    if (seen.has(r.m)) continue;
    seen.add(r.m);
    lb += r.lb || 0;
    bw += r.bw || 0;
    wd += r.wd || 0;
    nb += r.nb || 0;
    bl += r.bl || 0;
  }
  const matches = seen.size;
  const reviews_n = rev.length;
  let upheld = 0, struck = 0, tech = 0, uc = 0, ucKnown = 0;
  for (const r of rev) {
    if (r.d === 1) upheld += 1;
    else if (r.d === 0) struck += 1;
    else if (r.d === 2) tech += 1;
    if (r.uc === 1) { uc += 1; ucKnown += 1; }
    else if (r.uc === 0) ucKnown += 1;
  }
  const rate = (n, d) => (d > 0 ? round(n / d, 4) : null);
  return {
    matches,
    formats: FORMATS.filter((_, i) => onField.some((r) => r.fmt === i)),
    lbw: lb,
    wickets: bw,
    lbwShare: rate(lb, bw),
    wides: wd,
    noballs: nb,
    balls: bl,
    widesPer100: bl > 0 ? round((wd * 100) / bl, 2) : null,
    noballsPer1000: bl > 0 ? round((nb * 1000) / bl, 2) : null,
    reviews_n,
    upheld,
    struck_down: struck,
    technical_failure: tech,
    umpires_call: uc,
    umpires_call_known: ucKnown,
    // honest empties: null when there is no DRS sample for this filter
    upheldRate: reviews_n ? rate(upheld, reviews_n) : null,
    struckRate: reviews_n ? rate(struck, reviews_n) : null,
    umpiresCallRate: ucKnown ? rate(uc, ucKnown) : null,
  };
}

/** Rows for a reviews breakdown table; empty when `reviews_n` is 0. */
export function reviewBreakdown(summary) {
  if (!summary || !summary.reviews_n) return [];
  return [
    { key: "struck_down", label: REVIEW_LABELS[0], n: summary.struck_down, rate: summary.struckRate },
    { key: "upheld", label: REVIEW_LABELS[1], n: summary.upheld, rate: summary.upheldRate },
    { key: "technical_failure", label: REVIEW_LABELS[2], n: summary.technical_failure,
      rate: summary.reviews_n ? round(summary.technical_failure / summary.reviews_n, 4) : null },
  ];
}

/** Directory rows from `index.umpires` (on-field match counts). */
export function umpireDirectory(index, { q = "", limit = 40 } = {}) {
  const U = index?.umpires;
  if (!U?.id?.length) return [];
  const needle = (q || "").trim().toLowerCase();
  const rows = [];
  for (let i = 0; i < U.id.length; i++) {
    const name = U.nm[i] || "";
    if (needle && !name.toLowerCase().includes(needle)) continue;
    rows.push({ idx: i, name, n: U.n[i] || 0, last: U.last[i] || "", fm: U.fm[i] || 0 });
  }
  rows.sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  return rows.slice(0, limit);
}
