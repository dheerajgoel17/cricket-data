/*
 * Credit: the ring of ticks that light up clockwise (lit ticks reach further in, the leading one grows as the value rises) is adapted from
 * Hewad Mubariz's "Circular Progress Bar", hewad-mubariz/reactnative-50-days (circular-progress), found through rnui.dev. No licence file upstream; credited.
 * Theirs: the tick-ring look and the lit-ticks-grow idea. Ours: one animated path for all lit ticks (not a spring per tick), timing from
 * `curves`, hit/miss/amber tokens, reduced motion, a centre slot, the pure maths in `ring-math.ts` (tested).
 */
import { useEffect, useMemo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedProps, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { CountUp } from "@/ui/count-up";
import { easeOutCubic } from "@/ui/curves";
import { Text } from "@/ui/text";
import { clampRate, rateBand, rateLabel, tickDir, type RateBand } from "@/ui/ring-math";
import { color, dStrong, duration } from "@/ui/tokens";

const AnimatedPath = Animated.createAnimatedComponent(Path);

export const BAND_COLOR: Record<RateBand, string> = { hit: color.primary, mid: color.amber, miss: color.miss, none: color["muted-foreground"] };

/**
 * A ring of ticks that fills clockwise to `value` (0..1) on the UI thread; `children` sit in the middle. Unlit ticks are short and dim, lit ones are longer and take `tone`.
 * Pass `value={null}` for "no sample": an empty ring.
 */
export function ProgressRing({ value, tone, size = 44, ticks = 20, children }: { value: number | null; tone: string; size?: number; ticks?: number; children?: ReactNode }) {
  const calm = useReducedMotion();
  const p = clampRate(value) ?? 0;
  const progress = useSharedValue(calm ? p : 0);
  useEffect(() => { progress.value = calm ? p : withTiming(p, { duration: duration.slow, easing: easeOutCubic }); }, [p, calm, progress]);
  const stroke = Math.max(1.5, size * 0.045), c = size / 2, outer = c - stroke, short = outer - size * 0.12, long = outer - size * 0.2;
  const dirs = useMemo(() => Array.from({ length: ticks }, (_, i) => tickDir(i, ticks)), [ticks]);
  const track = useMemo(() => dirs.map((d) => `M${(c + d.x * short).toFixed(2)} ${(c + d.y * short).toFixed(2)}L${(c + d.x * outer).toFixed(2)} ${(c + d.y * outer).toFixed(2)}`).join(""), [dirs, c, short, outer]);
  const lit = useAnimatedProps(() => {
    let s = "";
    for (let i = 0; i < dirs.length; i++) {
      const v = progress.value * dirs.length - i;
      if (v <= 0) break;
      const r = short + (long - short) * (v >= 1 ? 1 : v);
      s += `M${(c + dirs[i].x * r).toFixed(2)} ${(c + dirs[i].y * r).toFixed(2)}L${(c + dirs[i].x * outer).toFixed(2)} ${(c + dirs[i].y * outer).toFixed(2)}`;
    }
    return { d: s || "M0 0" };
  });
  return (
    <View style={{ width: size, height: size }} accessibilityRole="image" accessibilityLabel={`${rateLabel(value)}`}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Path d={track} stroke={color.border} strokeWidth={stroke} strokeLinecap="round" fill="none" />
        <AnimatedPath animatedProps={lit} stroke={tone} strokeWidth={stroke} strokeLinecap="round" fill="none" />
      </Svg>
      <View style={styles.center} pointerEvents="none">{children}</View>
    </View>
  );
}

/** A hit rate as a ring with its percentage counting up inside, the ring and the figure in the rate's band colour (green from 60%, amber from 40%, red below). */
export function RateRing({ p, size }: { p: number | null; size?: number }) {
  const r = clampRate(p), tone = BAND_COLOR[rateBand(r)];
  return (
    <ProgressRing value={r} tone={tone} size={size}>
      {r == null ? <Text style={[styles.figure, { color: tone }]}>–</Text> : <CountUp value={Math.round(r * 100)} suffix="%" style={[styles.figure, { color: tone }]} />}
    </ProgressRing>
  );
}

const styles = StyleSheet.create({
  center: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  figure: { ...dStrong.caption, textAlign: "center" },
});
