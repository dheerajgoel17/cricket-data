/**
 * Bar title motion tied to scroll offset: as the hero name below scrolls away, the bar's title rises into place while it scales up and fades in
 * (the subtitle scales from smaller and trails it). Pure math, worklet-safe, tested in header-title-motion.test.ts.
 *
 * Adapted from arunabhverma/expo-header-animation (Arunabh Verma, components/animated-header-title.tsx; the repo has no licence file, used on the
 * project owner's decision). THEIRS: the idea and the numbers, title scale 0.9 → 1, subtitle scale 0.75 → 1, both driven by one clamped scroll progress.
 * OURS: the progress window (our hero name leaves between TITLE_START and TITLE_END points), the rise in points (theirs sits in a native header),
 * the fade-in from 0 (our hero already shows the name, so the bar must not double it), the subtitle trailing the title, and no iOS/Android branch.
 */
export const TITLE_START = 40;
export const TITLE_END = 120;
const RISE = 10; // points the title travels up into place
const clamp01 = (n: number) => { "worklet"; return n < 0 ? 0 : n > 1 ? 1 : n; };

/** 0 at rest, 1 once the hero name is gone. */
export function titleProgress(y: number) {
  "worklet";
  // the window is read in the body, not as default parameters: a worklet's closure does not carry defaults, so they would be undefined on the UI thread
  return clamp01((y - TITLE_START) / (TITLE_END - TITLE_START));
}

export function titleMotion(y: number) {
  "worklet";
  const p = titleProgress(y);
  const q = clamp01((p - 0.25) / 0.75); // the subtitle starts a quarter of the way later
  return {
    title: { opacity: p, transform: [{ translateY: (1 - p) * RISE }, { scale: 0.9 + 0.1 * p }] },
    sub: { opacity: q, transform: [{ translateY: (1 - q) * RISE }, { scale: 0.75 + 0.25 * q }] },
  };
}

/**
 * The sticky bar's own surface: clear at rest (the hero wash shows), fully opaque after CHROME_RANGE points of scroll, with a hairline fading in on the same progress.
 * Short on purpose: content passes under the bar from the first point scrolled, so a long fade left the bar see-through (rings and text showing behind the title).
 * Idea (a bar that goes solid as the large title shrinks) after Ritesh's "Animated Header ScrollView" (rnui.dev; source not readable, licence unknown), so only the idea, the code is ours.
 */
export const CHROME_RANGE = 36;
export function chromeProgress(y: number) {
  "worklet";
  return clamp01(y / CHROME_RANGE);
}
