/** Maths for a scrubbable line (the Tips units curve): which point is under a finger, and where a value sits in the plot. Pure so it is tested. */

/** The point nearest to `x` (0..width) on a line of `count` evenly spaced points, clamped to the ends. */
export function scrubIndex(x: number, width: number, count: number): number {
  "worklet";
  if (count < 2 || width <= 0) return 0;
  return Math.max(0, Math.min(count - 1, Math.round((x / width) * (count - 1))));
}

/** Horizontal position (0..width) of point `i`. */
export function pointX(i: number, width: number, count: number): number {
  "worklet";
  return count < 2 ? 0 : (i / (count - 1)) * width;
}

/** Vertical position (0..height, 0 at the top) of `v` in a plot spanning `lo..hi` with `pad` points kept clear top and bottom. */
export function pointY(v: number, lo: number, hi: number, height: number, pad = 0): number {
  "worklet";
  const span = hi - lo || 1;
  return height - pad - ((v - lo) / span) * (height - 2 * pad);
}
