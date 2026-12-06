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

/**
 * Micro-interaction from Hewad Mubariz's "Micro Swipe Actions": the action icon is not there at rest and grows
 * as the swipe opens (his 0 -> 30 px over the first 90 px), then pops once when the release would save.
 * Scale 0..1 for a swipe translation; reaches 1 at the threshold so the pop starts from full size.
 */
export function iconScale(translation: number): number {
  "worklet";
  const d = Math.max(0, -translation) / SAVE_THRESHOLD;
  return d > 1 ? 1 : d;
}

/** Peak of the pop when the swipe crosses the threshold (settles back to 1). */
export const POP_SCALE = 1.25;

/** Only a row with a player behind it (idx >= 0) can be saved; the key needs it. */
export const canSwipeSave = (idx: number): boolean => idx >= 0;
