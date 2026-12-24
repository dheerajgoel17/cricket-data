import { StyleSheet, View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";
import { color, duration, space } from "@/ui/tokens";
import { arcDash, dotDelays } from "@/ui/loader-math";

/**
 * The app's small loaders, for the few spots the graph loader (`BrandLoader`) does not fit (a busy button, a "loading more" row). Pages still use `Working` / the skeletons.
 * Adapted from Ritesh's reacticx (https://github.com/rit3zh/reacticx, MIT, found on rnui.dev): `Spinner` is his "Spinner Arc" (a faint ring with one arc turning on it) and `DotsLoader`
 * is his "Pulsing Loader" (a row of dots fading in turn, each one step behind the last). The ideas, the defaults' shape and the SVG ring are his; his versions start the loop during
 * render, and the dots run a JavaScript timer per dot with an SVG gradient. Ours are Reanimated CSS animations (rotate / opacity on the UI thread, nothing per frame in JavaScript),
 * flat colours from the tokens (no gradient: cheap on Android), the ring drawn once as an SVG that is only rotated, and a still mark when the phone's reduce motion is on.
 * Maths in `loader-math.ts` (tested).
 */

const SPIN = { animationName: { from: { transform: [{ rotate: "0deg" }] }, to: { transform: [{ rotate: "360deg" }] } }, animationTimingFunction: "linear", animationIterationCount: "infinite" } as const;
const FADE = { animationName: { from: { opacity: 0.25 }, to: { opacity: 1 } }, animationTimingFunction: "ease-in-out", animationIterationCount: "infinite", animationDirection: "alternate" } as const;

/** A turning arc on a faint ring. `tone` is the arc, the ring is the same colour at low opacity. */
export function Spinner({ size = 20, strokeWidth = 2.5, tone = color.primary, arc = 0.28, ms = 900 }: { size?: number; strokeWidth?: number; tone?: string; /** Share of the ring the arc covers, 0-1. */ arc?: number; ms?: number }) {
  const calm = useReducedMotion();
  const d = arcDash(size, strokeWidth, arc * 2 * Math.PI * Math.max(1, size / 2 - strokeWidth / 2));
  return (
    <Animated.View accessibilityRole="progressbar" style={[{ width: size, height: size }, calm ? null : { ...SPIN, animationDuration: `${ms}ms` }] as never}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={d.r} stroke={tone} strokeOpacity={0.2} strokeWidth={strokeWidth} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={d.r} stroke={tone} strokeWidth={strokeWidth} strokeDasharray={d.dash} strokeLinecap="round" fill="none" />
      </Svg>
    </Animated.View>
  );
}

/** A row of dots that fade in turn. Dim and still (all at full) with reduce motion. */
export function DotsLoader({ count = 3, dot = 6, gap = space.tight, tone = color["muted-foreground"], stepMs = 160, ms = duration.base * 2 }: { count?: number; dot?: number; gap?: number; tone?: string; stepMs?: number; ms?: number }) {
  const calm = useReducedMotion();
  return (
    <View accessibilityRole="progressbar" style={[styles.row, { gap }]}>
      {dotDelays(count, stepMs).map((delay, i) => (
        <Animated.View key={i} style={[{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: tone }, calm ? null : { ...FADE, animationDuration: `${ms}ms`, animationDelay: `${delay}ms` }] as never} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: "row", alignItems: "center" } });
