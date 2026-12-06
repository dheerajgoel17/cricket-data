/**
 * Geometry and rules of the header search that grows from the round button into a field (the animation shape after Konstantinos Efkarpidis' "iOS Search Bar", MIT,
 * github.com/mrpmohiburrahman/react-native-animated-components-kostas64-konstantinos-efkarpidis, TranslateSearchIOSScreen: one progress value drives the field width and the
 * Cancel slide-in). Ours: the maths as pure worklet-safe functions on our tokens, so they are tested.
 */

/** Room kept for the Cancel label to the right of the grown field (its width plus the gap). */
export const CANCEL_SPACE = 76;

/** Width of the field at `progress` (0 = the round button, 1 = grown): from `button` to the bar minus both gutters and the Cancel room. */
export function fieldWidth(progress: number, bar: number, gutter: number, button: number) {
  "worklet";
  const full = Math.max(button, bar - 2 * gutter - CANCEL_SPACE);
  return button + (full - button) * progress;
}

/** Distance of the field's right edge from the bar's right edge: the gutter, then moving left as Cancel makes room. */
export function fieldRight(progress: number, gutter: number) {
  "worklet";
  return gutter + CANCEL_SPACE * progress;
}

/** What a submit hands to the search screen: the trimmed text, or nothing when there is none (the screen then opens empty). */
export function submitQuery(text: string) {
  const q = text.trim();
  return q ? q : null;
}
