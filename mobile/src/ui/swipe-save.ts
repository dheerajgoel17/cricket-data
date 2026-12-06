/**
 * Swipe-to-save, pure part (no React): how far the Save action opens, and when a release counts as a save.
 * The row (`prop-row.tsx`) feeds it Gesture Handler's translation (negative while swiping left).
 */

/** Width of the revealed action. */
export const SAVE_W = 96;
/** A release past this share of the action width saves (the swipeable opens past it, then we save and close). */
export const SAVE_AT = 0.55;
export const SAVE_THRESHOLD = SAVE_W * SAVE_AT;

/** 0..1 reveal of the action for a swipe translation (left is negative); clamped. */
export function reveal(translation: number): number {
  "worklet";
  const d = Math.max(0, -translation) / SAVE_W;
  return d > 1 ? 1 : d;
}

/** True once the finger has pulled the row far enough that letting go saves. */
export function pastThreshold(translation: number): boolean {
  "worklet";
  return -translation >= SAVE_THRESHOLD;
}

/** Parallax for the icon block: starts a third of the width off to the right and settles to 0 at full reveal (the original's slide-in). */
export function iconShift(translation: number): number {
  "worklet";
  return (1 - reveal(translation)) * (SAVE_W / 3);
}

/** Only a row with a player behind it (idx >= 0) can be saved; the key needs it. */
export const canSwipeSave = (idx: number): boolean => idx >= 0;
