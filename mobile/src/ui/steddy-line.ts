/**
 * Pure maths for `SteddyLine`. The idea is Enzo Manuel Mangano's "Steddy Graph Interaction" (enzomanuelmangano/demos, Reactiive;
 * his repo carries a custom software licence, see the credit in steddy-line.tsx): the series is a spring-animated array, and each
 * frame turns the array into a polyline whose corners are rounded (his Skia `CornerPathEffect`). Ours: the SVG path string (no Skia),
 * resampling so two series of different length can morph, the axis maths and a dashed reference line. Worklets read no outer constants.
 */

/** Y of `v` in a plot `h` tall whose axis runs `0..top` (0 at the floor); clamped so a spike never leaves the plot. */
export function lineY(v: number, h: number, top: number): number {
  "worklet";
  if (top <= 0) return h;
  const c = Math.max(0, Math.min(top, v));
  return (1 - c / top) * h;
}

/** `values` stretched or squeezed to `n` points by linear interpolation, so a spring can move between series of different length. */
export function resample(values: readonly number[], n: number): number[] {
  if (n <= 0) return [];
  if (values.length === 0) return new Array(n).fill(0);
  if (values.length === 1 || n === 1) return new Array(n).fill(values[0]);
  if (values.length === n) return values.slice();
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = (i * (values.length - 1)) / (n - 1);
    const a = Math.floor(p);
    const b = Math.min(values.length - 1, a + 1);
    out.push(values[a] + (values[b] - values[a]) * (p - a));
  }
  return out;
}

const f = (n: number) => Math.round(n * 100) / 100;

/**
 * An SVG path through the series: points spread evenly across `w`, `top` the axis maximum, corners rounded by up to `r` px
 * (the radius shrinks on short segments so the curve never overshoots a neighbour). Empty for no values.
 */
export function linePath(values: readonly number[], w: number, h: number, top: number, r: number): string {
  "worklet";
  const n = values.length;
  if (n === 0) return "";
  const step = n > 1 ? w / (n - 1) : 0;
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < n; i++) {
    xs.push(i * step);
    ys.push(lineY(values[i], h, top));
  }
  if (n === 1) return `M0 ${f(ys[0])}L${f(w)} ${f(ys[0])}`;
  let d = `M${f(xs[0])} ${f(ys[0])}`;
  for (let i = 1; i < n - 1; i++) {
    const dx0 = xs[i] - xs[i - 1], dy0 = ys[i] - ys[i - 1];
    const dx1 = xs[i + 1] - xs[i], dy1 = ys[i + 1] - ys[i];
    const l0 = Math.sqrt(dx0 * dx0 + dy0 * dy0), l1 = Math.sqrt(dx1 * dx1 + dy1 * dy1);
    const k = Math.min(r, l0 / 2, l1 / 2);
    if (k <= 0 || l0 === 0 || l1 === 0) { d += `L${f(xs[i])} ${f(ys[i])}`; continue; }
    d += `L${f(xs[i] - (dx0 / l0) * k)} ${f(ys[i] - (dy0 / l0) * k)}Q${f(xs[i])} ${f(ys[i])} ${f(xs[i] + (dx1 / l1) * k)} ${f(ys[i] + (dy1 / l1) * k)}`;
  }
  return `${d}L${f(xs[n - 1])} ${f(ys[n - 1])}`;
}

/** The axis maximum for a series and an optional reference line: the next whole number above both, never below 2 (as `ChartBars`). */
export function axisTop(values: readonly number[], ref?: number | null): number {
  const m = Math.max(1, ref ?? 0, ...values);
  return Math.max(2, Math.ceil(m + (ref != null ? 0.5 : 0)));
}
