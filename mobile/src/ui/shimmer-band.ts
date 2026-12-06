/**
 * Pure maths of `ShimmerText` (see `shimmer-text.tsx`, which credits the author): where the light band sits and how long a sweep takes.
 * A band is a window as wide as `frac` of the text; it enters fully off the left edge and leaves fully off the right one, so a sweep always starts and ends on the muted text.
 */

/** The bands, widest first: a soft shoulder, then the bright core on top of it (each is `frac` of the text's width). */
export const BANDS = [
  { frac: 0.5, tone: "mid" },
  { frac: 0.22, tone: "bright" },
] as const;

/** The slowest and the fastest a sweep may take, so a one-word caption does not whip by and a long one does not crawl. */
export const MIN_SWEEP_MS = 1100;
export const MAX_SWEEP_MS = 2200;
/** The rest between two sweeps (the text sits muted, then the light comes again). */
export const REST_MS = 350;
/** Travel speed in points per second. */
export const SPEED = 160;

/** Width of a band for a text `w` wide (never below a few points, so a short word still catches light). */
export const bandWidth = (w: number, frac: number): number => (w > 0 && Number.isFinite(w) ? Math.max(12, Math.round(w * frac)) : 0);

/** Where the band's left edge starts and ends, in the text's own coordinates: off the left edge to off the right one. */
export const sweepRange = (w: number, bw: number): { from: number; to: number } => ({ from: -bw, to: w });

/** How long one sweep takes for a text `w` wide: the distance (text plus band) at `SPEED`, clamped. */
export function sweepMs(w: number, bw: number): number {
  if (!(w > 0) || !Number.isFinite(w)) return MAX_SWEEP_MS;
  const ms = ((w + bw) / SPEED) * 1000;
  return Math.min(MAX_SWEEP_MS, Math.max(MIN_SWEEP_MS, Math.round(ms)));
}

/** A band at `p` (its left edge) shows only the part of the text inside 0..w: the visible fraction of the band, for tests and for skipping a sweep that has nothing to draw. */
export const visibleShare = (p: number, bw: number, w: number): number => {
  if (!(bw > 0) || !(w > 0)) return 0;
  const l = Math.max(0, p), r = Math.min(w, p + bw);
  return Math.max(0, r - l) / bw;
};
