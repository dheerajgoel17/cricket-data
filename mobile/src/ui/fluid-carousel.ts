/**
 * Pure maths for the fluid fixture rail. Ported from William Candillon's "Fluid" carousel
 * (wcandillon/can-it-be-done-in-react-native, MIT, reanimated-2/src/Fluid): his `progress = (x - width * index) / width`
 * per slide from one shared scroll offset, and his clamped `interpolate(progress, ...)` easing of a slide's shape.
 * His slides morph an SVG blob; ours leaves the fixture card as it is and eases the card's scale, opacity and a small
 * sideways drift (the squash of his oval, as a parallax). Worklets take no default parameters; the module constants are numbers, captured by value.
 */

/** Neighbours shrink to this share of the full size, and fade to this opacity, one slot away. */
export const NEIGHBOUR_SCALE = 0.94;
export const NEIGHBOUR_OPACITY = 0.62;
/** Sideways drift of a neighbour toward the focused card, as a share of the slot, one slot away. */
export const DRIFT = 0.04;

/** Signed distance of slide `index` from the focused one, in slots: 0 when it sits at the start edge, 1 a slot to the right, -1 a slot to the left. */
export function slideProgress(x: number, step: number, index: number): number {
  "worklet";
  if (!(step > 0)) return 0;
  return index - x / step;
}

/** `v` held to `0..1`. */
function unit(v: number): number {
  "worklet";
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** The card's look at `progress`: full at 0, eased to the neighbour look by one slot either way, then held. */
export function fluidLook(progress: number, step: number): { scale: number; opacity: number; translateX: number } {
  "worklet";
  const d = unit(Math.abs(progress));
  const sign = progress < 0 ? -1 : 1;
  return {
    scale: 1 + (NEIGHBOUR_SCALE - 1) * d,
    opacity: 1 + (NEIGHBOUR_OPACITY - 1) * d,
    translateX: -sign * DRIFT * step * d,
  };
}
