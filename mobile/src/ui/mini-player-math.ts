/** Pure maths of the live strip's expand morph (`mini-player.tsx`). Worklet-safe: plain numbers in, plain numbers out. */

export const PILL_H = 40;
export const ROW_H = 56;
export const HEAD_H = 32;
export const MAX_ROWS = 5;
/** How far a finger drags the open panel to close it all the way (points). */
export const DRAG_SPAN = 220;
/** The panel stays open on release above this progress (the author's 0.8). */
export const STAY_OPEN = 0.8;
/** A downward fling faster than this (points per second) closes the panel whatever the progress. */
export const FLING_V = 900;

export function lerp(a: number, b: number, p: number): number {
  "worklet";
  return a + (b - a) * p;
}

export function clamp01(p: number): number {
  "worklet";
  return p < 0 ? 0 : p > 1 ? 1 : p;
}

/** The rows the panel shows and how many matches are left out. */
export function visibleRows<T>(all: T[]): { rows: T[]; hidden: number } {
  return { rows: all.slice(0, MAX_ROWS), hidden: Math.max(0, all.length - MAX_ROWS) };
}

/** The open panel's height: a header, one row per match shown, and a footer line when some are left out. */
export function panelHeight(rows: number, hidden = 0): number {
  return HEAD_H + rows * ROW_H + (hidden ? HEAD_H : 0);
}

/** The open panel's width: the screen less a gutter each side, never wider than `max`. */
export function panelWidth(screen: number, gutter: number, max = 360): number {
  return Math.min(max, screen - gutter * 2);
}

/** Progress while a finger drags the open panel down by `dy` (the author's translationY → progress mapping, over `DRAG_SPAN`). Dragging up leaves it open. */
export function dragProgress(dy: number): number {
  "worklet";
  return clamp01(1 - dy / DRAG_SPAN);
}

/** On release: true to spring back open, false to close. */
export function staysOpen(progress: number, velocityY: number): boolean {
  "worklet";
  return velocityY < FLING_V && progress > STAY_OPEN;
}
