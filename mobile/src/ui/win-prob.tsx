/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Line, Path } from "react-native-svg";
import { FORMATS } from "@cricket/engine/util.js";
import { matchIndexForFixture, winProbSeries } from "@cricket/engine/chase-state.js";
import { Text } from "@/ui/text";
import { EmptyState } from "@/ui/empty-state";
import { color, space, t } from "@/ui/tokens";
import { useMatchColumns } from "@/lib/use-match-columns";

/** Chase win-probability line (site WinProbPlot twin). */
export function WinProbPlot({ series, label }: { series: { over: number; p: number }[]; label: string }) {
  if (!series?.length) return null;
  const maxO = Math.max(...series.map((p) => p.over), 1);
  const x = (o: number) => (o / maxO) * 100;
  const y = (p: number) => 36 - p * 32;
  const d = series.map((pt, i) => `${i ? "L" : "M"}${x(pt.over).toFixed(2)},${y(pt.p).toFixed(2)}`).join(" ");
  const last = series[series.length - 1];
  return (
    <View style={styles.wrap} accessibilityLabel={label}>
      <Svg width="100%" height={112} viewBox="0 0 100 40" preserveAspectRatio="none">
        <Line x1="0" y1={y(0.5)} x2="100" y2={y(0.5)} stroke={color.border} strokeWidth="0.5" />
        <Path d={d} fill="none" stroke={color.primary} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      </Svg>
      <View style={styles.capRow}>
        <Text style={styles.cap}>Ov 1</Text>
        <Text style={styles.cap}>{Math.round(last.p * 100)}% chase</Text>
        <Text style={styles.cap}>Ov {last.over}</Text>
      </View>
    </View>
  );
}

export function FixtureWinProb({ store, fx }: { store: any; fx: any }) {
  const ready = useMatchColumns(store, ["ov", "fow"]);
  const model = useMemo(() => {
    if (!ready || !store?.M || !fx) return null;
    const m = matchIndexForFixture(store, fx);
    if (m < 0) return null;
    const M = store.M;
    const ov = M.ov?.[m]?.[1];
    const fow = M.fow?.[m]?.[1] || [];
    let tg = M.tg?.[m]?.[1];
    if (!(tg > 0) && M.inn?.[m]?.[0]) {
      const runs = M.inn[m][0][1];
      if (Number.isFinite(runs)) tg = runs + 1;
    }
    const fmt = FORMATS[M.f[m]] || fx.fmt || "T20";
    const series = winProbSeries({ ov, fow, tg, fmt });
    if (!series.length) return null;
    const teamIx = M.inn[m]?.[1]?.[0];
    const team = teamIx >= 0 ? store.teamName?.(teamIx, true) || "Chase" : "Chase";
    return { series, team };
  }, [store, fx, ready]);

  if (!store?.M || !ready) return null;
  if (!model) {
    return (
      <EmptyState
        title="Chase win probability not available"
        body="Needs a published chase target and over tape. Provisional totals-only cards stay blank."
      />
    );
  }
  return (
    <View style={styles.block}>
      <Text style={styles.label}>Win probability · {model.team} chase · RRR model</Text>
      <WinProbPlot series={model.series} label={`${model.team} chase win probability`} />
      <Text style={styles.note}>Estimated from required rate. Not a book price.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.snug },
  block: { gap: space.snug, paddingTop: space.tight },
  label: { ...t.footnoteLabel, color: color["muted-foreground"], paddingHorizontal: space.gutter },
  capRow: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: space.gutter },
  cap: { ...t.captionLabel, color: color["muted-foreground"], fontVariant: ["tabular-nums"] },
  note: { ...t.caption, color: color["muted-foreground"], paddingHorizontal: space.gutter },
});
