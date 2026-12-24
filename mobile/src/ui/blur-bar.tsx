import { color, duration, space, tint } from "@/ui/tokens";
import { chromeProgress, titleMotion } from "@/ui/header-title-motion";
import type { ReactNode } from "react";
import { usePageTint } from "@/ui/page-tint";
import { FROST_SUPPORTED, Frost, FrostTarget, type FrostRef } from "@/ui/frost";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

/** What a header blurs once content is under it: wrap the scrolling content in it (`ui/frost.tsx`). */
export const BlurTargetView = FrostTarget;
export type BlurTarget = FrostRef;

const SOLID = color.background; // fully opaque: `chrome-solid` is 97% and let the content show through

/**
 * Sticky page chrome. With `merge` (or legacy `accent`): clear at rest so the elevated canvas / hero wash shows through —
 * pair with `ChromeScrim` so the bar goes solid elevated once content scrolls under it. Without merge: solid elevated tint
 * on every platform (no blur / liquid glass).
 */
export function BlurBar({
  children,
  style,
  accent,
  merge,
}: {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  blurTarget?: BlurTarget | null;
  /** @deprecated Prefer `merge` — any truthy value still clears the bar for entity pages. */
  accent?: string | null;
  /** Clear chrome at rest; caller fades in the opaque bar with `ChromeScrim`. */
  merge?: boolean;
}) {
  if (merge || accent) return <View style={style}>{children}</View>;
  return <View style={[style, { backgroundColor: SOLID }]}>{children}</View>;
}

/**
 * The sticky bar's surface behind `BlurBar merge`: place it first inside the absolutely positioned bar. Filled (frosted over `target`, else opaque) once `y` passes `CHROME_RANGE` (UI thread, one progress value),
 * with a hairline along the bottom fading in on the same progress.
 */
export function ChromeScrim({ y, target }: { y: SharedValue<number>; /** The content under the bar: the fill is then frosted glass over it instead of solid. */ target?: BlurTarget }) {
  const fill = useAnimatedStyle(() => ({ opacity: chromeProgress(y.value) }));
  const page = usePageTint();
  return (
    <>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, frosted(target) ? null : { backgroundColor: page?.canvas ?? SOLID }, fill]}>
        {frosted(target) ? <Frost target={target} wash={0.78} tone={page?.canvas} /> : null}
      </Animated.View>
      <Animated.View pointerEvents="none" style={[styles.line, fill]} />
    </>
  );
}
const frosted = (target?: BlurTarget) => FROST_SUPPORTED && !!target;
const styles = StyleSheet.create({ line: { position: "absolute", left: 0, right: 0, bottom: 0, height: StyleSheet.hairlineWidth, backgroundColor: color.hairline } });

/** A header title that rises, scales up and fades in as the hero name below scrolls away, so the name is never doubled at the top of a page (player, team). Numbers: `header-title-motion.ts`. */
export function useHeaderTitleFx(y: SharedValue<number>) {
  return useAnimatedStyle(() => titleMotion(y.value).title);
}

/** The subtitle under that title: the same window, smaller and trailing it. */
export function useHeaderSubFx(y: SharedValue<number>) {
  return useAnimatedStyle(() => titleMotion(y.value).sub);
}

/**
 * Scroll-driven collapse for a bar's lower rows: `collapsed` goes to 1 when the list is scrolled down past `after` points and back to 0 on any scroll up or near the top, so
 * the filters tuck away while reading and come straight back when you pull toward them. Runs on the UI thread (worklets), so it stays smooth while JavaScript is busy.
 */
export function useCollapseOnScroll(after = 80) {
  const collapsed = useSharedValue(0);
  const last = useSharedValue(0);
  const y = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    const offset = e.contentOffset.y, dy = offset - last.value;
    last.value = offset;
    y.value = offset;
    if (offset < 24 || dy < -4) collapsed.value = withTiming(0, { duration: duration.base });
    else if (dy > 4 && offset > after) collapsed.value = withTiming(1, { duration: duration.base });
  });
  return { collapsed, onScroll, y };
}
