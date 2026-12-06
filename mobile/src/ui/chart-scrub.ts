/**
 * Pure maths for scrubbing the player chart. Ported from William Candillon's "Coinbase Pro" chart
 * (wcandillon/can-it-be-done-in-react-native, MIT, reanimated-2/src/Coinbase): his `x - (x % STEP) + STEP / 2` snap to a
 * column centre, his `clamp(y, 0, SIZE)` and `scaleYInvert` (finger y back to a value). Ours: the gap between bars,
 * nearest-bar lookup with an end clamp, the tip placement and the readout text. Worklets read no outer constants and
 * take no default parameters (the constants are passed in). `barPct` backs the springy height change adapted from Enzo Manuel Mangano's Miles bar chart (see charts.tsx).
 */

/** The bar under (or nearest) a finger at `x`, in `0..n-1`. */
export function scrubIndex(x: number, plotW: number, n: number, gap: number): number {
  "worklet";
  if (n <= 1) return 0;
  const bw = (plotW - gap * (n - 1)) / n;
  const i = Math.floor((x + gap / 2) / (bw + gap));
  return Math.max(0, Math.min(n - 1, i));
}

/** The x of the centre of bar `i` (where the vertical cursor sits). */
export function barCenter(i: number, plotW: number, n: number, gap: number): number {
  "worklet";
  const bw = (plotW - gap * (n - 1)) / n;
  return i * (bw + gap) + bw / 2;
}

/** Left edge of a readout `tipW` wide centred on `center`, kept inside `0..plotW`. */
export function clampTipX(center: number, plotW: number, tipW: number): number {
  "worklet";
  return Math.max(0, Math.min(plotW - tipW, center - tipW / 2));
}

/** A finger y inside the plot (`0` top, `h` floor) as the value on the chart's axis (`0..top`), halves only: the stats are counts. */
export function valueAtY(y: number, h: number, top: number): number {
  "worklet";
  if (h <= 0) return 0;
  const c = Math.max(0, Math.min(h, y));
  return Math.round((1 - c / h) * top * 2) / 2;
}

/** "42" or "4.5": no trailing ".0". */
export function formatScrubValue(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

/** The readout over the cursor: "42 · 6/9 IND"; a game he did not play reads "DNP". */
export function formatReadout(value: number | null | undefined, date: string, who?: string | null): string {
  return `${value == null ? "DNP" : formatScrubValue(value)} · ${date}${who ? ` ${who}` : ""}`;
}

/** A bar's height as a share of the plot (`0..100`): a value above the axis fills it, a zero still shows a sliver (1.5%) so the bar can be seen and pressed. */
export function barPct(value: number, top: number): number {
  "worklet";
  if (top <= 0) return 1.5;
  return Math.max((Math.min(value, top) / top) * 100, 1.5);
}
