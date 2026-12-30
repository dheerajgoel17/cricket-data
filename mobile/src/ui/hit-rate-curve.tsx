/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";
import Svg, { Circle, Line, Path } from "react-native-svg";
import { curveAt, hitRateCurve } from "@cricket/engine/windows.js";
import { MIN_TONE_GAMES, rateText } from "@cricket/engine/props-view.js";
import { pc } from "@site/lib/format";
import { Text } from "@/ui/text";
import { cap, color, space } from "@/ui/tokens";

type Pt = { line: number; hits: number; played: number; p: number | null };

/**
 * Hit rate across lines from the same ChartBars entries (engine `hitRateCurve`).
 * Twin of the site's `HitRateCurve`: exact rates, 0–100% axis, tap snaps to a half-line.
 */
export function HitRateCurve({ entries, n = 0, line, side, onPick, label }: {
  entries: any[]; n?: number; line: number; side: string; onPick?: (line: number) => void; label?: string;
}) {
  const points = useMemo(() => hitRateCurve(entries, n, side, { focus: line }).filter((p: Pt) => p.p != null) as Pt[], [entries, n, side, line]);
  const [w, setW] = useState(0);
  if (points.length < 2) return null;
  const lo = points[0].line, hi = points[points.length - 1].line;
  const x = (v: number) => (hi === lo ? w / 2 : ((v - lo) / (hi - lo)) * w);
  const y = (p: number) => 8 + (1 - p) * 96;
  const shown = points.find((p) => Math.abs(p.line - line) < 1e-9) ?? curveAt(points, 0.5);
  const title = label || "Hit rate by line";
  const d = w > 0 ? points.map((p, i) => `${i ? "L" : "M"}${x(p.line).toFixed(2)},${y(p.p as number).toFixed(2)}`).join(" ") : "";
  const area = d ? `${d} L${x(hi).toFixed(2)},112 L${x(lo).toFixed(2)},112 Z` : "";
  const pick = (px: number) => {
    const pt = curveAt(points, w ? px / w : 0);
    if (pt && onPick) { void Haptics.selectionAsync(); onPick(pt.line); }
  };
  const tap = Gesture.Tap().onEnd((e) => { runOnJS(pick)(e.x); });
  return (
    <View style={styles.wrap} accessibilityRole="image" accessibilityLabel={title}>
      <Text style={styles.label}>{title}</Text>
      <GestureDetector gesture={tap}>
        <View style={styles.plot} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}>
          {w > 0 ? (
            <Svg width={w} height={112}>
              <Line x1={0} x2={w} y1={y(0.5)} y2={y(0.5)} stroke={color.foreground} strokeOpacity={0.12} strokeWidth={StyleSheet.hairlineWidth} />
              <Path d={area} fill={color.primary} fillOpacity={0.14} />
              <Path d={d} fill="none" stroke={color.primary} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {shown ? (
                <>
                  <Line x1={x(shown.line)} x2={x(shown.line)} y1={0} y2={112} stroke={color.foreground} strokeOpacity={0.4} strokeWidth={1} strokeDasharray="3 3" />
                  <Circle cx={x(shown.line)} cy={y(shown.p as number)} r={5} fill={color.background} stroke={color.primary} strokeWidth={2} />
                </>
              ) : null}
            </Svg>
          ) : null}
        </View>
      </GestureDetector>
      <View style={styles.capRow}>
        <Text style={styles.cap}>{lo}</Text>
        <Text style={styles.cap}>{shown ? `${side === "under" ? "U" : "O"} ${shown.line} · ${shown.played < MIN_TONE_GAMES ? rateText(shown.p, shown.played) : pc(shown.p)}` : "—"}</Text>
        <Text style={styles.cap}>{hi}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.snug },
  label: { ...cap, color: color["muted-foreground"] },
  plot: { height: 112 },
  capRow: { flexDirection: "row", justifyContent: "space-between" },
  cap: { ...cap, color: color["muted-foreground"], fontVariant: ["tabular-nums"] },
});
