/*
 * Group-switch credit: the chart that morphs between grouped bars (side by side) and stacked bars (end to end) on one
 * shared progress value is adapted from Konstantinos Efkarpidis's "Group Stack Charts" (rnui.dev),
 * kostas64/react-native-animated-components, src/components/charts/groupChart + stackChart (no licence file upstream;
 * used with the owner's decision). Theirs: one `animate` value 0..1 driving every bar's size, grouped bars with rounded
 * tops, a 1 s ease. Ours: the data (a split's Over / Under shares from the engine), one set of bars that move between
 * the two layouts instead of two charts, rects in stack-bars-layout.ts (tested), tokens, `duration`, reduced motion.
 */
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { Segmented } from "@/ui/segmented";
import { Text } from "@/ui/text";
import { color, duration, radius, space, type } from "@/ui/tokens";
import { easeOutCubic } from "@/ui/curves";
import { blend, chartHeight, groupRect, sharesOf, stackRect, type Layout } from "@/ui/stack-bars-layout";

export interface StackBarRow { label: string; /** Share of the sample that went over, 0..1. */ over: number }

const L: Layout = { gap: 3, labelW: 96, groupH: 120, rowH: 26 };
const LABEL_H = 18; // the grouped labels sit under the bars

function Bar({ i, s, n, t, width, over }: { i: number; s: 0 | 1; n: number; t: ReturnType<typeof useSharedValue<number>>; width: number; over: number }) {
  const share = s === 0 ? over : 1 - over;
  const style = useAnimatedStyle(() => {
    const r = blend(groupRect(i, s, n, width, share, L), stackRect(i, s, width, over, L), t.value);
    return { left: r.x, top: r.y, width: r.w, height: r.h };
  });
  return <Animated.View style={[styles.bar, { backgroundColor: s === 0 ? color.hit : color.miss }, style]} />;
}

function RowLabel({ i, n, t, width, text }: { i: number; n: number; t: ReturnType<typeof useSharedValue<number>>; width: number; text: string }) {
  const style = useAnimatedStyle(() => {
    const slot = width / n;
    // grouped: centred under its slot; stacked: in the label column on its row
    return { opacity: 1 - t.value, left: i * slot, width: slot, top: L.groupH + 2 };
  });
  const side = useAnimatedStyle(() => ({ opacity: t.value, top: i * L.rowH + (L.rowH - 14) / 2 }));
  return (
    <>
      {n <= 8 ? <Animated.View pointerEvents="none" style={[styles.slotLabel, style]}><Text style={styles.small} numberOfLines={1}>{text}</Text></Animated.View> : null}
      <Animated.View pointerEvents="none" style={[styles.sideLabel, side]}><Text style={styles.small} numberOfLines={1}>{text}</Text></Animated.View>
    </>
  );
}

/**
 * Over / Under share of each split row, grouped (a pair of bars per row) or stacked (one bar per row), switched by a
 * segmented control; the bars slide between the two layouts. Same numbers as the table above it, nothing derived beyond 1 - over.
 */
export function StackBars({ rows, initial = "group" }: { rows: StackBarRow[]; initial?: "group" | "stack" }) {
  const [mode, setMode] = useState<"group" | "stack">(initial);
  const [width, setWidth] = useState(0);
  const t = useSharedValue(initial === "stack" ? 1 : 0);
  const calm = useReducedMotion();
  useEffect(() => { const to = mode === "stack" ? 1 : 0; t.value = calm ? to : withTiming(to, { duration: duration.slow, easing: easeOutCubic }); }, [mode, t, calm]);
  const n = rows.length;
  const box = useAnimatedStyle(() => ({ height: chartHeight(n, t.value, L) + LABEL_H * (1 - t.value) }));
  if (!n) return null;
  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <View style={styles.legend}>
          <View style={[styles.dot, { backgroundColor: color.hit }]} /><Text style={styles.small}>Over</Text>
          <View style={[styles.dot, { backgroundColor: color.miss }]} /><Text style={styles.small}>Under</Text>
        </View>
        <Segmented<"group" | "stack"> items={[["group", "Group"], ["stack", "Stack"]]} value={mode} onChange={(m) => { void Haptics.selectionAsync(); setMode(m); }} label="Chart layout" width={140} height={30} />
      </View>
      <Animated.View style={[styles.plot, box]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} accessibilityRole="image"
        accessibilityLabel={rows.map((r) => `${r.label} over ${Math.round(sharesOf(r.over)[0] * 100)} percent`).join(", ")}>
        {width ? rows.map((r, i) => {
          const [o] = sharesOf(r.over);
          return (
            <View key={r.label + i} pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Bar i={i} s={0} n={n} t={t} width={width} over={o} />
              <Bar i={i} s={1} n={n} t={t} width={width} over={o} />
              <RowLabel i={i} n={n} t={t} width={width} text={r.label} />
            </View>
          );
        }) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingVertical: space.snug, gap: space.snug },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  legend: { flexDirection: "row", alignItems: "center", gap: space.tight },
  dot: { width: 8, height: 8, borderRadius: 4 },
  plot: { width: "100%" },
  bar: { position: "absolute", borderRadius: radius.sm / 2 },
  slotLabel: { position: "absolute", alignItems: "center" },
  sideLabel: { position: "absolute", left: 0, width: L.labelW - 8 },
  small: { ...type.caption, color: color["muted-foreground"] },
});
