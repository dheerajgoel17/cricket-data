/*
 * Pure maths for `ProgressRing` (`progress-ring.tsx`) (kept apart so it is unit-tested without React Native).
 * The tick-ring idea (a circle of short strokes that light up clockwise as a fraction grows, the lit ones reaching further in) is
 * Hewad Mubariz's "Circular Progress Bar", hewad-mubariz/reactnative-50-days (circular-progress), via rnui.dev; no licence file upstream.
 * Theirs: the ring of ticks, lit-ones-grow-inward, the angle step. Ours: this tested geometry, tokens, the hit-rate bands.
 */

/** How far a tick is lit, 0..1: `progress` (0..1) spreads over `count` ticks, so the one at the leading edge is part-lit and grows in as the value moves. */
export function litAmount(progress: number, index: number, count: number): number {
  const v = progress * count - index;
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

/** Unit direction of tick `index` of `count`, clockwise from 12 o'clock (x to the right, y down). */
export function tickDir(index: number, count: number): { x: number; y: number } {
  const a = (index / count) * 2 * Math.PI;
  return { x: Math.sin(a), y: -Math.cos(a) };
}

/** A fraction clamped to 0..1; null (no sample) stays null. */
export function clampRate(p: number | null | undefined): number | null {
  return p == null || Number.isNaN(p) ? null : Math.max(0, Math.min(1, p));
}

export type RateBand = "hit" | "mid" | "miss" | "none";

/** The hit-rate bands the whole app uses: green from 60%, amber from 40%, red below. */
export function rateBand(p: number | null | undefined): RateBand {
  const r = clampRate(p);
  return r == null ? "none" : r >= 0.6 ? "hit" : r >= 0.4 ? "mid" : "miss";
}

/** Whole-number percent for the label, "–" when there is no sample. */
export function rateLabel(p: number | null | undefined): string {
  const r = clampRate(p);
  return r == null ? "–" : `${Math.round(r * 100)}%`;
}
