/**
 * Pure maths for `Accordion` (the worklets call these on the UI thread). Idea from William Candillon's Accordion (wcandillon/can-it-be-done-in-react-native, MIT, rnui.dev):
 * one progress value drives the body height (measured height × progress) and the chevron turn; it springs open and eases shut.
 */
export const clamp01 = (p: number) => { "worklet"; return p < 0 ? 0 : p > 1 ? 1 : p; };
/** Body height for a progress: a spring may overshoot 1, so the height never runs past the measured content (no gap, no clipped row). */
export const bodyHeight = (progress: number, measured: number) => { "worklet"; return measured * clamp01(progress); };
/** Body opacity: the content fades in over the first half of the opening so it is never seen squeezed. */
export const bodyOpacity = (progress: number) => { "worklet"; return clamp01(progress * 2); };
/** Chevron angle in degrees: 90° (down) when shut, −90° (up) when open — same turn as `TurnChevron`. Springs may overshoot. */
export const chevronDeg = (progress: number) => { "worklet"; return 90 - progress * 180; };
