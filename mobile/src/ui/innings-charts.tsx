/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState } from "react";
import { View, StyleSheet } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { matchInningsCharts, matchIndexForFixture } from "@cricket/engine/innings-charts.js";
import { Text } from "@/ui/text";
import { EmptyState } from "@/ui/empty-state";
import { ChoiceChip, ChoiceRow } from "@/ui/chips";
import { color, space, t } from "@/ui/tokens";
import { useStore } from "@/lib/use-store";
import { useMatchColumns } from "@/lib/use-match-columns";

type InnChart = ReturnType<typeof matchInningsCharts>[number];

function ManhattanBars({ bars }: { bars: InnChart["bars"] }) {
  if (!bars?.length) return null;
  const hi = Math.max(...bars.map((b) => b.runs), 1);
  return (
    <View style={styles.manWrap} accessibilityLabel="Manhattan runs per over">
      <View style={styles.manRow}>
        {bars.map((b) => (
          <View key={b.over} style={[styles.manBar, { height: Math.max(4, (b.runs / hi) * 112) }]} />
        ))}
      </View>
      <View style={styles.capRow}>
        <Text style={styles.cap}>1</Text>
        <Text style={styles.cap}>{bars.length} ov · peak {hi}</Text>
        <Text style={styles.cap}>{bars.length}</Text>
      </View>
    </View>
  );
}

function WormPlot({ worm, marks }: { worm: InnChart["worm"]; marks: InnChart["marks"] }) {
  if (!worm?.length) return null;
  const maxO = Math.max(...worm.map((p) => p.over), ...marks.map((m) => m.over), 1);
  const maxR = Math.max(...worm.map((p) => p.runs), ...marks.map((m) => m.runs), 1);
  const x = (o: number) => (o / maxO) * 100;
  const y = (r: number) => 36 - (r / maxR) * 32;
  const d = worm.map((p, i) => `${i ? "L" : "M"}${x(p.over).toFixed(2)},${y(p.runs).toFixed(2)}`).join(" ");
  const area = `${d} L${x(worm[worm.length - 1].over).toFixed(2)},40 L${x(worm[0].over).toFixed(2)},40 Z`;
  return (
    <View accessibilityLabel="Worm cumulative runs">
      <Svg viewBox="0 0 100 40" width="100%" height={112}>
        <Path d={area} fill={color.primary} fillOpacity={0.14} />
        <Path d={d} fill="none" stroke={color.primary} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {marks.map((m) => (
          <Circle key={m.wicket} cx={x(m.over)} cy={y(m.runs)} r={1.6} fill={m.exact ? color.miss : color.amber} />
        ))}
      </Svg>
      <View style={styles.capRow}>
        <Text style={styles.cap}>0</Text>
        <Text style={styles.cap}>{marks.length ? `${marks.length} wicket${marks.length === 1 ? "" : "s"}` : "No wickets recorded"}</Text>
        <Text style={styles.cap}>{worm.at(-1)?.runs ?? 0}</Text>
      </View>
    </View>
  );
}

/** Fixture Manhattan + worm (engine `innings-charts.js`). Missing tape → EmptyState. */
export function FixtureInningsCharts({ fx }: { fx: any }) {
  const stats = useStore();
  const store: any = stats.data?.store;
  const ready = useMatchColumns(store, ["ov", "fow", "fowb"]);
  const charts = useMemo(() => {
    if (!ready || !store?.M || !fx) return [];
    const m = matchIndexForFixture(store, fx);
    return m < 0 ? [] : matchInningsCharts(store, m);
  }, [store, fx, ready]);
  const [inn, setInn] = useState(0);
  if (!ready) return null;
  if (!charts.length) {
    return (
      <EmptyState
        title="Over tape not recorded yet"
        body="Manhattan and worm need the ball-by-ball over tape. It appears once Base publishes this match, or when a provisional scrape includes deliveries — totals-only cards stay blank rather than showing zeros."
      />
    );
  }
  const idx = Math.min(inn, charts.length - 1);
  const chart = charts[idx];
  return (
    <View style={styles.wrap}>
      {charts.length > 1 ? (
        <ChoiceRow>
          {charts.map((c, i) => (
            <ChoiceChip key={c.i} label={c.team} on={i === idx} onPress={() => setInn(i)} />
          ))}
        </ChoiceRow>
      ) : (
        <Text style={styles.label}>{chart.team}</Text>
      )}
      <Text style={styles.label}>Manhattan · runs per over</Text>
      <ManhattanBars bars={chart.bars} />
      <Text style={styles.label}>Worm · cumulative{chart.approxMarks ? " · wicket overs approximate" : chart.exactMarks ? " · exact wickets" : ""}</Text>
      <WormPlot worm={chart.worm} marks={chart.marks} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.snug, paddingTop: space.tight },
  label: { ...t.footnoteLabel, color: color["muted-foreground"], textTransform: "uppercase", letterSpacing: 0.4, paddingHorizontal: space.gutter },
  manWrap: { gap: space.snug },
  manRow: { flexDirection: "row", alignItems: "flex-end", height: 112, gap: 1, paddingHorizontal: space.gutter },
  manBar: { flex: 1, minWidth: 0, backgroundColor: color.primary, borderTopLeftRadius: 2, borderTopRightRadius: 2, opacity: 0.85 },
  capRow: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: space.gutter },
  cap: { ...t.captionLabel, color: color["muted-foreground"], fontVariant: ["tabular-nums"] },
});
