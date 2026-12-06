/**
 * Pure layout for `StackBars`: where each bar sits when the chart is grouped (vertical bars side by side, per row) and
 * when it is stacked (one horizontal bar per row, the two shares end to end), and the blend between the two.
 * The two-layout, one-progress-value idea is Konstantinos Efkarpidis's (see stack-bars.tsx); the maths is ours.
 * Worklets read no outer constants and take no default parameters.
 */
export interface Rect { x: number; y: number; w: number; h: number }
export interface Layout { gap: number; labelW: number; groupH: number; rowH: number }

/** A row's two shares, in 0..1 (over; under is what is left). */
export const sharesOf = (p: number): [number, number] => { const o = Math.max(0, Math.min(1, p)); return [o, 1 - o]; };

/** Grouped: row `i` of `n` is a slot of the full width; its two bars stand on the baseline, tall as their share. */
export function groupRect(i: number, s: 0 | 1, n: number, width: number, share: number, l: Layout): Rect {
  "worklet";
  const slot = width / n, bw = Math.max(2, (slot - l.gap * 2 - 2) / 2);
  const x = i * slot + l.gap + s * (bw + 2);
  const h = share * l.groupH;
  return { x, y: l.groupH - h, w: bw, h };
}

/** Stacked: row `i` is a band `rowH` tall; the over bar starts after the label column, the under bar follows it. */
export function stackRect(i: number, s: 0 | 1, width: number, over: number, l: Layout): Rect {
  "worklet";
  const bar = width - l.labelW, ow = over * bar;
  const barH = Math.max(4, l.rowH - 8);
  return { x: l.labelW + (s === 0 ? 0 : ow), y: i * l.rowH + (l.rowH - barH) / 2, w: s === 0 ? ow : bar - ow, h: barH };
}

/** The rect `t` of the way (0 grouped, 1 stacked) between the two. */
export function blend(a: Rect, b: Rect, t: number): Rect {
  "worklet";
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t, h: a.h + (b.h - a.h) * t };
}

/** The chart is as tall as its current layout: the grouped height, growing to the rows stacked. */
export function chartHeight(n: number, t: number, l: Layout): number {
  "worklet";
  return l.groupH + (n * l.rowH - l.groupH) * t;
}
