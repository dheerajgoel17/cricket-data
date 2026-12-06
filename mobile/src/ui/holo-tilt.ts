/**
 * Holo tilt, pure part (no React): where a finger on a card is, how far the card leans, and where the sheen sits.
 * The wrapper (`holo-tilt-card.tsx`) feeds it Gesture Handler's touch point. Constants are read inside each worklet, never as default parameters.
 */

/** Hold this long before the drag takes over; until then the rail scrolls and a tap opens the match as before. */
export const HOLD_MS = 220;
/** Most the card leans, in degrees, with the finger at an edge. */
export const MAX_TILT = 7;
/** Perspective distance for the 3D lean. */
export const PERSPECTIVE = 700;
/** The sheen layer is this many card widths wide; it slides by `SHEEN_TRAVEL` of a card width either side of centre. */
export const SHEEN_SPAN = 2;
export const SHEEN_TRAVEL = 0.55;
/** Peak opacity of the whole sheen layer with the finger down. */
export const SHEEN_PEAK = 1;

/** Finger offset from the card centre as -1..1 per axis (right and down positive); clamped, and 0 for a card with no size yet. */
export function norm(pos: number, size: number): number {
  "worklet";
  if (!(size > 0)) return 0;
  const n = (pos - size / 2) / (size / 2);
  return n < -1 ? -1 : n > 1 ? 1 : n;
}

/** Card lean for a touch point: finger on the right edge turns the right side away (rotateY +), finger near the top tips the top away (rotateX +). Degrees. */
export function tilt(x: number, y: number, w: number, h: number): { rx: number; ry: number } {
  "worklet";
  return { rx: -norm(y, h) * MAX_TILT, ry: norm(x, w) * MAX_TILT };
}

/** Horizontal slide of the sheen layer: the glint trails the finger the other way so it reads as light catching the surface. */
export function sheenShift(x: number, w: number): number {
  "worklet";
  return -norm(x, w) * w * SHEEN_TRAVEL;
}

/** Sheen strength: full at the centre, fading toward the edges so it never reads as a hard bar, scaled by how held the card is (0..1). */
export function sheenAlpha(x: number, y: number, w: number, h: number, held: number): number {
  "worklet";
  const e = Math.max(Math.abs(norm(x, w)), Math.abs(norm(y, h)));
  const k = held < 0 ? 0 : held > 1 ? 1 : held;
  return k * SHEEN_PEAK * (1 - 0.5 * e);
}
