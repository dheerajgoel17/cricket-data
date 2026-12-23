// Batter how-out mix from `bat.k` (parse.KINDS). k < 0 is a totals-only scrape with no dismissal; never guessed.

export const KIND_LABEL = ["not out", "bowled", "caught", "caught and bowled", "lbw", "stumped", "hit wicket",
  "run out", "retired out", "obstructing the field", "other", "retired hurt"];
export const UNKNOWN_KIND = "not recorded";
/** Bowler-credited kinds packed on a spell's `kd` (same order as KINDS[1:7] / parse.BOWL_KIND_ORDER). */
export const BOWL_KIND_KEYS = ["bowled", "caught", "caught and bowled", "lbw", "stumped", "hit wicket"];
/** Token names for slices, never two of one colour side by side (`hit` is the same green as `primary`) (web `var(--tone)`, app `color[tone]`). `muted` → muted-foreground. */
export const KIND_TONES = ["primary", "amber", "miss", "foreground", "dnp", "muted"];

export function kindLabel(k) {
  if (k == null || k < 0) return UNKNOWN_KIND;
  return KIND_LABEL[k] || "other";
}

/**
 * Counts of how a batter got out, from innings rows with `k`. Not-out stays its own bucket; scraped k=-1 is "not recorded".
 * @param {{ k?: number }[]} rows
 */
export function howOutProfile(rows) {
  const counts = new Map();
  let n = 0, recorded = 0, unknown = 0, notOut = 0;
  for (const r of rows || []) {
    n += 1;
    const label = kindLabel(r.k);
    counts.set(label, (counts.get(label) || 0) + 1);
    if (r.k == null || r.k < 0) unknown += 1;
    else if (r.k === 0) notOut += 1;
    else recorded += 1;
  }
  const buckets = [...counts.entries()].map(([key, c]) => ({ key, n: c }))
    .sort((a, b) => b.n - a.n || a.key.localeCompare(b.key));
  return { n, recorded, unknown, notOut, buckets };
}

/**
 * Sum of bowler-credited kinds from spells that carry `kd`. Spells without `kd` (totals-only) are unknown, not zero.
 * @param {{ kd?: number[] | null }[]} rows
 */
export function bowlKindProfile(rows) {
  const list = rows || [];
  const known = list.filter((r) => Array.isArray(r.kd) && r.kd.length === BOWL_KIND_KEYS.length);
  const counts = BOWL_KIND_KEYS.map((key) => ({ key, n: 0 }));
  for (const r of known) {
    for (let i = 0; i < BOWL_KIND_KEYS.length; i++) counts[i].n += r.kd[i] || 0;
  }
  const buckets = counts.filter((b) => b.n > 0).sort((a, b) => b.n - a.n || a.key.localeCompare(b.key));
  return { n: known.length, recorded: known.length, unknown: list.length - known.length, buckets };
}

/** Slices for OutcomeDonut / KindBars. `not recorded` is always the muted tone. */
export function howOutSlices(profile) {
  const buckets = (profile?.buckets || []).filter((b) => b.n > 0);
  let toneI = 0;
  return buckets.map((b) => {
    const tone = b.key === UNKNOWN_KIND ? "muted" : KIND_TONES[toneI++ % KIND_TONES.length];
    return { key: b.key, n: b.n, tone };
  });
}

export function toneVar(tone) {
  return tone === "muted" ? "var(--muted-foreground)" : `var(--${tone})`;
}
