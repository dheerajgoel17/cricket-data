import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from "react-native-svg";
import { areaPath, heldAt, monotonePath, snapTime, unionTimes } from "@cricket/engine/smooth-line.js";
import { easeOutCubic } from "@/ui/curves";
import { Text } from "@/ui/text";
import { cap, color, duration, tint } from "@/ui/tokens";

const H = 128, TOP = 16, BOTTOM = 4;

export type PlotSeries = { id: string; color: string; points: { t: number; y: number }[] };
/** A horizontal rail: bare number (line only) or `{ v, label }` for left/right captions. */
export type PlotRail = number | { v: number; label?: string };

const railOf = (r: PlotRail) => (typeof r === "number" ? { v: r, label: undefined as string | undefined } : r);

/**
 * The one line chart (twin of the site's `LinePlot`): a smooth line with a gradient fill under it, faint rails at the values given (optional left/right captions), revealed left to right, and a finger held on it
 * reads a logged moment (the cursor snaps to the nearest point, a ringed dot on each line, a tick as it passes each one). The figures are the caller's: `onAt` gives the moment, null when let go.
 * Every point is a value that was really there (held until the next); the curve between them is a monotone cubic that never overshoots (engine `smooth-line.js`).
 * The finger-to-moment snap follows William Candillon's Coinbase Pro chart (wcandillon/can-it-be-done-in-react-native, MIT, see charts.tsx); the gradient-under-the-line look is common to the Coinbase and Steddy graphs.
 */
export function LinePlot({ series, rails, at, onAt, label }: { series: PlotSeries[]; rails: PlotRail[]; at: number | null; onAt: (t: number | null) => void; label: string }) {
  const calm = useReducedMotion();
  const [w, setW] = useState(0);
  const reveal = useSharedValue(calm ? 1 : 0);
  const all = series.flatMap((s) => s.points);
  const t0 = Math.min(...all.map((p) => p.t)), t1 = Math.max(...all.map((p) => p.t));
  const times = useMemo(() => unionTimes(series.map((s) => s.points)), [series]);
  const marks = useMemo(() => rails.map(railOf), [rails]);
  const sig = `${all.length}:${t1}:${series.map((s) => `${s.id}=${s.points.at(-1)?.y}`).join()}`;
  useEffect(() => { reveal.value = calm ? 1 : 0; if (!calm) reveal.value = withTiming(1, { duration: duration.slow, easing: easeOutCubic }); }, [sig, calm, reveal]);
  // a View that widens, not an SVG clip path: an animated ClipPath stayed shut on Android and hid the line and its fill
  const wipe = useAnimatedStyle(() => ({ width: w * reveal.value }));
  if (!all.length) return null;
  const ys = [...all.map((p) => p.y), ...marks.map((r) => r.v)];
  const lo = Math.min(...ys), hi = Math.max(...ys);
  const span = hi - lo || Math.max(Math.abs(hi) * 0.04, 0.02);
  const x = (t: number) => (t1 === t0 ? w : ((t - t0) / (t1 - t0)) * w);
  const y = (v: number) => TOP + (1 - (v - lo) / span) * (H - TOP - BOTTOM);
  const read = (px: number) => {
    const t = snapTime(times, t0 + Math.min(1, Math.max(0, w ? px / w : 1)) * (t1 - t0));
    if (at != null && at !== t) void Haptics.selectionAsync();
    onAt(t);
  };
  const scrub = Gesture.Pan().minDistance(0).activeOffsetX([-4, 4]).failOffsetY([-12, 12])
    .onBegin((e) => { runOnJS(read)(e.x); })
    .onUpdate((e) => { runOnJS(read)(e.x); })
    .onFinalize(() => { runOnJS(onAt)(null); });
  // every series on the same logged times (held values), so each curve passes through the dot the finger reads
  const paths = w > 0 ? series.map((s) => {
    const xs = times.map(x), line = monotonePath(xs, times.map((t) => y(heldAt(s.points, t))));
    return { id: s.id, color: s.color, line, area: areaPath(line, xs[0], xs[xs.length - 1], H - BOTTOM) };
  }) : [];
  return (
    <GestureDetector gesture={scrub}>
      <View style={styles.plot} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))} accessible accessibilityRole="image" accessibilityLabel={label}>
        {w > 0 ? (
          <>
            <Animated.View style={[styles.wipe, wipe]}>
              <Svg width={w} height={H}>
                <Defs>
                  {series.map((s) => (
                    <LinearGradient key={s.id} id={`fill-${s.id}`} x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor={s.color} stopOpacity={series.length > 1 ? 0.16 : 0.28} />
                      <Stop offset="1" stopColor={s.color} stopOpacity={0} />
                    </LinearGradient>
                  ))}
                </Defs>
                {marks.map((r, i) => <Line key={i} x1={0} x2={w} y1={y(r.v)} y2={y(r.v)} stroke={tint.white(0.12)} strokeWidth={StyleSheet.hairlineWidth} />)}
                {paths.map((p) => <Path key={`a${p.id}`} d={p.area} fill={`url(#fill-${p.id})`} />)}
                {paths.map((p) => <Path key={p.id} d={p.line} fill="none" stroke={p.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />)}
                {at != null ? <>
                  <Line x1={x(at)} x2={x(at)} y1={0} y2={H} stroke={tint.white(0.4)} strokeWidth={1} strokeDasharray="3 3" />
                  {series.map((s) => <Circle key={s.id} cx={x(at)} cy={y(heldAt(s.points, at))} r={5} fill={color.background} stroke={s.color} strokeWidth={2} />)}
                </> : null}
              </Svg>
            </Animated.View>
            {marks.map((r, i) => r.label != null && r.label !== "" ? (
              <View key={i} pointerEvents="none" style={[styles.railRow, { top: y(r.v) - 15 }]}>
                <Text style={styles.railCap}>{r.label}</Text>
                <Text style={styles.railCap}>{r.label}</Text>
              </View>
            ) : null)}
          </>
        ) : null}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  plot: { height: H },
  wipe: { height: H, overflow: "hidden" },
  railRow: { position: "absolute", left: 0, right: 0, flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 2 },
  railCap: { ...cap, color: color["muted-foreground"], fontVariant: ["tabular-nums"] },
});
