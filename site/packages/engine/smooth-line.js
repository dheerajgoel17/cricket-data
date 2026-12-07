/**
 * Pure maths for the one line chart (`LinePlot`, web and app: odds and line movement, the Tips units curve). A price is logged when it changes, so the chart
 * puts every series on the union of the change times (each point is a value the source really showed, held until its next
 * change: nothing invented), then draws a monotone cubic through them (Fritsch-Carlson tangents, the curve never overshoots a
 * point, so a flat price stays flat and a move never dips below its low). Scrubbing snaps to the nearest logged time.
 * The cursor snap follows William Candillon's Coinbase Pro chart (wcandillon/can-it-be-done-in-react-native, MIT), see mobile/src/ui/charts.tsx.
 */
/** @typedef {{ t: number, y: number }} Pt */

const f = (/** @type {number} */ n) => Math.round(n * 10) / 10;

/** Sorted distinct times across every series. */
/** @param {Pt[][]} series @returns {number[]} */
export function unionTimes(series) {
  const set = new Set();
  for (const s of series) for (const p of s) set.add(p.t);
  return [...set].sort((a, b) => a - b);
}

/** The value the series showed at `t`: its latest point at or before `t` (the first point before it began). */
/** @param {Pt[]} points @param {number} t @returns {number} */
export function heldAt(points, t) {
  let v = points[0].y;
  for (const p of points) { if (p.t <= t) v = p.y; else break; }
  return v;
}

/** The logged time nearest `t` (ties go to the earlier one). `times` must be sorted and non-empty. */
/** @param {number[]} times @param {number} t @returns {number} */
export function snapTime(times, t) {
  let best = times[0];
  for (const c of times) if (Math.abs(c - t) < Math.abs(best - t)) best = c;
  return best;
}

/** A monotone cubic Bezier path through (xs[i], ys[i]); xs strictly increasing. One point is a flat stub, none is empty. */
/** @param {number[]} xs @param {number[]} ys @returns {string} */
export function monotonePath(xs, ys) {
  const n = xs.length;
  if (n === 0) return "";
  if (n === 1) return `M${f(xs[0])} ${f(ys[0])}h0`;
  const dx = [], m = [];
  for (let i = 0; i < n - 1; i++) { dx.push(xs[i + 1] - xs[i]); m.push(dx[i] === 0 ? 0 : (ys[i + 1] - ys[i]) / dx[i]); }
  const k = [m[0]];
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
/** @param {string} line @param {number} firstX @param {number} lastX @param {number} floorY @returns {string} */
export function areaPath(line, firstX, lastX, floorY) {
  return line ? `${line}L${f(lastX)} ${f(floorY)}L${f(firstX)} ${f(floorY)}Z` : "";
}
