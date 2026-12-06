import { useEffect, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedProps, useDerivedValue, useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";
import Svg, { Line, Path } from "react-native-svg";
import { Text } from "@/ui/text";
import { axisTop, linePath, lineY, resample } from "@/ui/steddy-line";
import { color, fs, tint, w as weight, spring } from "@/ui/tokens";

/**
 * A line that glides to a new series instead of jumping (a different stat, window or market).
 * Adapted from "Steddy Graph Interaction" by Enzo Manuel Mangano (Reactiive), https://github.com/enzomanuelmangano/demos
 * (.legacy/src/animations/steddy-graph-interaction/components/graph). Licence: that repo has no OSS licence; its LICENSE.md is a custom
 * software licence that allows using and modifying the components in apps (commercial too) and forbids redistributing the code or
 * extracting components for standalone distribution, so the credit stays and the licence review before PR 476 merges must cover it.
 * Theirs: the idea (spring the whole score array, rebuild the polyline from it every frame, round the corners, dashed reference
 * line with its label). Ours: react-native-svg `Path` instead of Skia (the app ships no Skia), resampling so series of different length
 * morph, the corner rounding as pure maths (`steddy-line.ts`, tested), tokens for colours and `spring.settle`, reduced motion snaps.
 */
const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Every series is resampled to this many points so the spring always has two arrays of equal length (a series of 5 and one of 40 still morph). */
const POINTS = 24;

export function SteddyLine({ values, line, height = 160, width, round = 14, stroke = color.primary, label }: { values: number[]; line?: number | null; height?: number; width: number; round?: number; stroke?: string; label?: string }) {
  const calm = useReducedMotion();
  const top = useMemo(() => axisTop(values, line), [values, line]);
  const target = useMemo(() => resample(values, POINTS), [values]);
  const shown = useSharedValue<number[]>(target);
  const axis = useSharedValue(top);
  useEffect(() => {
    shown.value = calm ? target : withSpring(target, spring.settle);
    axis.value = calm ? top : withSpring(top, spring.settle);
  }, [target, top, calm, shown, axis]);
  const d = useDerivedValue(() => {
    return linePath(shown.value, width, height, axis.value, round);
  });
  const props = useAnimatedProps(() => ({ d: d.value }));
  const refY = line != null ? lineY(line, height, top) : null;
  return (
    <View style={{ width, height }} accessibilityRole="image" accessibilityLabel={label ?? "Line chart"}>
      <Svg width={width} height={height}>
        {refY != null ? <Line x1={0} y1={refY} x2={width} y2={refY} stroke={tint.white(0.35)} strokeWidth={1} strokeDasharray="4 4" /> : null}
        <AnimatedPath animatedProps={props} fill="none" stroke={stroke} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
      {refY != null ? <Text style={[styles.ref, { top: Math.max(0, refY - 16) }]}>{line}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  ref: { position: "absolute", right: 0, fontSize: fs.caption, ...weight.data, color: color["muted-foreground"], fontVariant: ["tabular-nums"] },
});
