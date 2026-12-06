/**
 * Pure maths for the drag-to-adjust line strip (`line-strip.tsx`). Ported from Maxim Kachurin's "Adjustment Wheel"
 * (maxim-kachurin/react-native-production-lab, src/screens/adjustment-wheel-screen): his `getPerspectiveShifts` (marks bunch up
 * towards the edges), the centre/edge opacity ramp and the `offset / ITEM_WIDTH` index. Ours: the real-line list instead of
 * hours, value<->offset, nearest-line lookup, clamp and which marks are long. No default parameters and no outer constants
 * read inside a function (the numbers are passed in), so any of them can be a worklet.
 */

/** Width of one tick slot; the strip snaps every `LINE_ITEM_W`. */
export const LINE_ITEM_W = 14;
/** Slots drawn each side of the centre. */
export const LINE_DRAW = 6;

/** The index a scroll offset sits on, clamped to the list. */
export function indexAt(offset: number, itemW: number, n: number): number {
  "worklet";
  if (n <= 0 || itemW <= 0) return 0;
  return Math.max(0, Math.min(n - 1, Math.round(offset / itemW)));
}

/** The scroll offset that centres index `i`. */
export function offsetAt(i: number, itemW: number): number {
  "worklet";
  return i * itemW;
}

/** The index of the line nearest `value` (exact match first), 0 for an empty list. */
export function nearestIndex(options: number[], value: number): number {
  let best = 0, gap = Infinity;
  for (let i = 0; i < options.length; i++) {
    const g = Math.abs(options[i] - value);
    if (g < gap) { gap = g; best = i; }
  }
  return best;
}

/** A long mark every second step (a whole number for a 0.5 market, a multiple of 10 for a 5 market). */
export function isMajor(index: number, options: number[], step: number): boolean {
  if (step <= 0) return false;
  return Math.round(options[index] / step) % 2 === 0;
}

/**
 * Sideways shift for each slot offset `-draw..draw` (his `getPerspectiveShifts`): the centre and its neighbours stay put, each further slot
 * moves one pixel more than the one before, so the marks bunch up towards both edges.
 */
export function perspectiveShifts(draw: number): number[] {
  const neg = [0, 0, 0], pos: number[] = [];
  let prev = 0;
  for (let k = 0; k < draw - 1; k++) { const s = prev + 2 + k; pos.push(s); neg.unshift(-s); prev = s; }
  return neg.concat(pos);
}

/** The slot offsets `-draw..draw` the shifts are keyed to. */
export function slotOffsets(draw: number): number[] {
  const out: number[] = [];
  for (let k = -draw; k <= draw; k++) out.push(k);
  return out;
}

/** Opacity ramp over `index - current` (his Android ramp): transparent at the rim, `edge` one slot in, full from `draw - 5` slots out to the centre. */
export function fadeRamp(draw: number, edge: number): { input: number[]; output: number[] } {
  const full = Math.max(1, draw - 5);
  return { input: [-draw, -draw + 1, -full, full, draw - 1, draw], output: [0, edge, 1, 1, edge, 0] };
}
