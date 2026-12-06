/**
 * Pure maths for the line-movement chart (`MoveChart` in market-panel.tsx). A price is logged when it changes, so the chart
 * puts every series on the union of the change times (each point is a value the source really showed, held until its next
 * change: nothing invented), then draws a monotone cubic through them (Fritsch-Carlson tangents, the curve never overshoots a
 * point, so a flat price stays flat and a move never dips below its low). Scrubbing snaps to the nearest logged time.
 * The cursor snap follows William Candillon's Coinbase Pro chart (wcandillon/can-it-be-done-in-react-native, MIT), see charts.tsx.
 */
export type Pt = { t: number; y: number };

const f = (n: number) => Math.round(n * 10) / 10;

/** Sorted distinct times across every series. */
export function unionTimes(series: readonly (readonly Pt[])[]): number[] {
  const set = new Set<number>();
  for (const s of series) for (const p of s) set.add(p.t);
  return [...set].sort((a, b) => a - b);
}

/** The value the series showed at `t`: its latest point at or before `t` (the first point before it began). */
export function heldAt(points: readonly Pt[], t: number): number {
  let v = points[0].y;
  for (const p of points) { if (p.t <= t) v = p.y; else break; }
  return v;
}

/** The logged time nearest `t` (ties go to the earlier one). `times` must be sorted and non-empty. */
export function snapTime(times: readonly number[], t: number): number {
  let best = times[0];
  for (const c of times) if (Math.abs(c - t) < Math.abs(best - t)) best = c;
  return best;
}

/** A monotone cubic Bezier path through (xs[i], ys[i]); xs strictly increasing. One point is a flat stub, none is empty. */
export function monotonePath(xs: readonly number[], ys: readonly number[]): string {
  const n = xs.length;
  if (n === 0) return "";
  if (n === 1) return `M${f(xs[0])} ${f(ys[0])}h0`;
  const dx: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) { dx.push(xs[i + 1] - xs[i]); m.push(dx[i] === 0 ? 0 : (ys[i + 1] - ys[i]) / dx[i]); }
  const k: number[] = [m[0]];
  for (let i = 1; i < n - 1; i++) k.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2);
  k.push(m[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { k[i] = 0; k[i + 1] = 0; continue; }
    const a = k[i] / m[i], b = k[i + 1] / m[i], s = a * a + b * b;
    if (s > 9) { const q = 3 / Math.sqrt(s); k[i] = q * a * m[i]; k[i + 1] = q * b * m[i]; }
  }
  let d = `M${f(xs[0])} ${f(ys[0])}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${f(xs[i] + h)} ${f(ys[i] + k[i] * h)} ${f(xs[i + 1] - h)} ${f(ys[i + 1] - k[i + 1] * h)} ${f(xs[i + 1])} ${f(ys[i + 1])}`;
  }
  return d;
}

/** The closed shape under a line path, down to `floorY`, for the gradient fill. */
export function areaPath(line: string, firstX: number, lastX: number, floorY: number): string {
  return line ? `${line}L${f(lastX)} ${f(floorY)}L${f(firstX)} ${f(floorY)}Z` : "";
}
