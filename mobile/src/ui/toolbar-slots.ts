/**
 * Animated toolbar, pure part (no React): which button a held finger is over and how wide the opened pill is.
 * Adapted from "Animated Toolbar" by Aashu Dubey (Aashu-Dubey/react-native-animation-samples, `src/samples/custom_toolbar`, MIT): his hit test
 * (`pressedPoint >= itemStart && pressedPoint < itemEnd`, 0 = no finger), 200 ms hold, 1.2 scale on the opened item with the icon scaled 0.8 inside so it
 * stays near its size. Ours: a horizontal row, nearest-slot clamp while scrubbing, and the pill width from its label. Worklets read no outer constants and take no default parameters.
 */

/** Hold this long before the drag takes over (his 200 ms); until then taps and scrolling behave as before. */
export const HOLD_MS = 200;
/** The opened pill is this much bigger than its slot, and its icon this much smaller inside, so the glyph stays about its size (his 1.2 and 0.8). */
export const OPEN_SCALE = 1.2;
export const ICON_SCALE = 0.8;
/** Rough width of one label character at the pill's font, and the room around the label (icon slot is added separately). */
export const CHAR_W = 7.5;
export const PAD = 14;

/** Total width of `n` slots of `size` with `gap` between. */
export function rowWidth(n: number, size: number, gap: number): number {
  "worklet";
  return n <= 0 ? 0 : n * size + (n - 1) * gap;
}

/** The slot under (or nearest to) a finger at `x`, in `0..n-1`; -1 when there is nothing to hit. A finger in a gap goes to the slot on its right half's nearer side. */
export function slotAt(x: number, n: number, size: number, gap: number): number {
  "worklet";
  if (n <= 0) return -1;
  const i = Math.floor((x + gap / 2) / (size + gap));
  return i < 0 ? 0 : i > n - 1 ? n - 1 : i;
}

/** Right edge of slot `i`: the opened pill grows leftwards from here, so the buttons beside it keep their places. */
export function slotRight(i: number, size: number, gap: number): number {
  "worklet";
  return (i + 1) * size + i * gap;
}

/** Width of the opened pill: the round slot, the label and its padding. Never narrower than the slot. */
export function pillWidth(label: string, size: number): number {
  return Math.round(size + label.length * CHAR_W + PAD);
}
