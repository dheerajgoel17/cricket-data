/**
 * Pure maths for the tab strips (`ui/segmented.tsx`, `ui/capsule.tsx`, `ui/chips.tsx`, `ui/line-tabs.tsx`): which segment a finger is over, how a label's emphasis follows the sliding
 * thumb, and where a scrollable strip should scroll so the chosen tab sits in the middle. The sliding-indicator-plus-drag idea follows Enzo Manuel Mangano's Custom Segmented Control
 * (enzomanuelmangano/animate-with-reanimated, via rnui.dev; no licence file upstream, so only the idea is used, the code is ours). Worklets read no outer constants and take no default
 * parameters.
 */

/** The segment (0..n-1) under a finger at `x` inside a track `w` wide with `pad` of inset on each side. */
export function workletSegmentAt(x: number, w: number, n: number, pad: number): number {
  "worklet";
  if (n <= 1) return 0;
  const seg = (w - pad * 2) / n;
  if (seg <= 0) return 0;
  return Math.max(0, Math.min(n - 1, Math.floor((x - pad) / seg)));
}

/** The thumb's position, in segments, while dragged: the finger's centre-of-thumb clamped to the track. */
export function workletThumbAt(x: number, w: number, n: number, pad: number): number {
  "worklet";
  const seg = (w - pad * 2) / n;
  if (seg <= 0) return 0;
  return Math.max(0, Math.min(n - 1, (x - pad) / seg - 0.5));
}

/** How much segment `i` is "on" while the thumb is at `pos` (segments): 1 under the thumb, 0 a full segment away; the label's emphasis follows it. */
export function workletEmphasis(pos: number, i: number): number {
  "worklet";
  const d = Math.abs(pos - i);
  return d >= 1 ? 0 : 1 - d;
}

/** Scroll offset that puts a tab (`x`, `w`) in the middle of a viewport `view` wide holding `content` of content, kept inside the scrollable range. */
export function centerOffset(x: number, w: number, view: number, content: number): number {
  const max = Math.max(0, content - view);
  return Math.max(0, Math.min(max, x + w / 2 - view / 2));
}

/** The tab a horizontal swipe on a page's content lands on: a drag past `dist` points or a fling faster than `speed` moves one tab (left swipe = next); never past either end. */
export function workletSwipeTarget(index: number, n: number, dx: number, vx: number, dist: number, speed: number): number {
  "worklet";
  const go = Math.abs(dx) > dist || Math.abs(vx) > speed;
  if (!go) return index;
  const dir = (Math.abs(vx) > speed ? vx : dx) < 0 ? 1 : -1;
  return Math.max(0, Math.min(n - 1, index + dir));
}

/** Opacity (0..1) of the soft fade on each end of a scrolling strip: it grows over `ramp` px as the strip leaves that end, and is gone while that end is in view (or the strip does not scroll). */
export function edgeFade(offset: number, view: number, content: number) {
  "worklet";
  const max = content - view;
  if (view <= 0 || max <= 1) return { left: 0, right: 0 };
  const r = 24;
  return { left: Math.min(1, Math.max(0, offset / r)), right: Math.min(1, Math.max(0, (max - offset) / r)) };
}
