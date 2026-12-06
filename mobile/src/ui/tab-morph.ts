/**
 * Pure maths for the dock's expand / collapse morph (`components/tab-bar.tsx`; the worklets call these on the UI thread).
 * The idea is Ritesh's Expandable Bottom Tabs (rit3zh/expandable-bottom-tabs, no licence file upstream, via rnui.dev): the tab strip and the
 * single active icon trade places while each one scales between a minimum and 1, anchored at the left edge, so the strip shrinks into the icon.
 * His gaussian blur pulse and native tab strip are not used (blur is costly on Android); the surface morph, lens, swipe, haptics and quick
 * actions are ours.
 */
const clamp01 = (p: number) => { "worklet"; return p < 0 ? 0 : p > 1 ? 1 : p; };
/** Scale of the expanded strip: 1 when open (progress 0), `MIN_STRIP` when folded into the icon (progress 1). */
export const MIN_STRIP = 0.55;
/** Scale of the compact icon: `MIN_ICON` when hidden (progress 0), 1 when the dock is folded (progress 1). */
export const MIN_ICON = 0.5;
/** Strip: fades out over the first half of the fold and shrinks toward the icon. */
export const stripLayer = (progress: number) => {
  "worklet";
  const p = clamp01(progress);
  return { opacity: Math.max(0, 1 - p * 2), scale: 1 + (MIN_STRIP - 1) * p };
};
/** Icon: fades in over the second half of the fold and grows from a smaller size. */
export const iconLayer = (progress: number) => {
  "worklet";
  const p = clamp01(progress);
  return { opacity: Math.max(0, p * 2 - 1), scale: MIN_ICON + (1 - MIN_ICON) * p };
};
