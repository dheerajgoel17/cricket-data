/* eslint-disable @typescript-eslint/no-explicit-any */
import { StyleSheet, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { batterMatchupRows, bowlerHandRows, matchupHeatValue, MIN_SAMPLE } from "@cricket/engine/matchups.js";
import { heatGridRows, rateStep, type HeatRow } from "@site/lib/heat";
import { Bleed } from "@/ui/bleed";
import { Text } from "@/ui/text";
import { EmptyState } from "@/ui/empty-state";
import { color, radius, space, tint, cap, t, d } from "@/ui/tokens";

const COVERAGE = "Style / hand from player profiles — not ball-tracking.";

const CELL: Record<string, [string, string]> = {
  "2": [tint.primary(0.45), color.primary],
  "1": [tint.primary(0.2), color.primary],
  "0": [tint.amber(0.25), color.amber],
  "-1": [tint.miss(0.2), color.miss],
  "-2": [tint.miss(0.45), color.miss],
};

function cellTone(p: number | null): [string, string] {
  const s = rateStep(p);
  if (s == null) return [color.muted, color["muted-foreground"]];
  return CELL[String(s)] || [color.muted, color["muted-foreground"]];
}

function HeatTable({ title, cols, rows, caption }: {
  title: string;
  cols: string[];
  rows: HeatRow[];
  caption?: string;
}) {
  if (!rows.length) return null;
  return (
    <View style={styles.wrap} accessibilityLabel={title}>
      <Bleed>
        <View style={styles.head}>
          <Text style={[styles.headLab, styles.labCol]} />
          {cols.map((c) => (
            <Text key={c} style={[styles.headLab, styles.cellCol]}>{c}</Text>
          ))}
        </View>
        {rows.map((r, i) => (
          <View key={r.label} style={[styles.row, i === 0 && styles.rowFirst]}>
            <Text style={[styles.label, styles.labCol]} numberOfLines={1}>{r.label}</Text>
            {r.cells.map((cell, j) => {
              const [bg, fg] = cellTone(cell.p);
              return (
                <View key={cols[j] || j} style={styles.cellCol}>
                  <View style={[styles.cell, { backgroundColor: bg }]}>
                    <Text style={[styles.cellText, { color: fg }]}>{cell.text}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        ))}
      </Bleed>
      {caption ? <Text style={styles.caption}>{caption}</Text> : null}
    </View>
  );
}

function rowsToHeat(rows: any[], metrics: { key: string; label: string }[]) {
  return heatGridRows(metrics.map((m) => ({
    label: m.label,
    values: rows.map((r) => matchupHeatValue(r, m.key as "sr" | "avg" | "boundary" | "dot")),
  })));
}

function sampleNote(rows: { n: number; low?: boolean }[]) {
  const thin = rows.some((r) => r.low || r.n < MIN_SAMPLE);
  const n = rows.reduce((s, r) => s + (r.n || 0), 0);
  return thin
    ? `${COVERAGE} Small sample (n=${n} balls; need ≥${MIN_SAMPLE} per bucket).`
    : `${COVERAGE} n=${n} balls.`;
}

export function PlayerMatchupSplits({ store, playerIdx, fmt }: { store: any; playerIdx: number; fmt: string }) {
  const q = useQuery({
    queryKey: ["player-matchups", playerIdx, fmt],
    queryFn: async () => {
      await store.loadPlayerFamilies(playerIdx, ["mw", "bw"]);
      const { bat, bowl } = await store.playerRows(playerIdx);
      return {
        bat: batterMatchupRows(bat, { fmt }),
        bowl: bowlerHandRows(bowl, { fmt }),
        hasMw: !!(store.index?.mw),
      };
    },
    enabled: !!store && playerIdx >= 0,
    staleTime: 60 * 60_000,
  });
  if (q.isLoading || !q.data) return null;
  const bat = q.data.bat || [];
  const bowl = q.data.bowl || [];
  if (!bat.length && !bowl.length) {
    return (
      <View style={styles.section}>
        <Text style={styles.title} accessibilityRole="header">Matchups</Text>
        <EmptyState
          title={q.data.hasMw ? "No profile-backed balls" : "No matchup splits yet"}
          body={q.data.hasMw
            ? "No pace/spin or LHB/RHB sample in this format yet — unknown bowling styles are left out, never guessed."
            : "This build has no profile-backed pace/spin or hand splits. Style and hand come from player profiles, not ball-tracking."}
        />
      </View>
    );
  }
  return (
    <View style={styles.section}>
      <View style={styles.headRow}>
        <Text style={styles.title} accessibilityRole="header">Matchups</Text>
        <Text style={styles.aside}>{fmt}</Text>
      </View>
      {bat.length ? (
        <View style={styles.block}>
          <Text style={styles.sub}>Batter · {bat.map((r: any) => `${r.short} ${r.n}`).join(" · ")}</Text>
          <HeatTable title="Batter matchups" cols={bat.map((r: any) => r.short)} rows={rowsToHeat(bat, [
            { key: "sr", label: "Strike rate" },
            { key: "avg", label: "Avg" },
            { key: "boundary", label: "Boundary %" },
          ])} caption={sampleNote(bat)} />
        </View>
      ) : null}
      {bowl.length ? (
        <View style={styles.block}>
          <Text style={styles.sub}>Bowler · {bowl.map((r: any) => `${r.short} ${r.n}`).join(" · ")}</Text>
          <HeatTable title="Bowler matchups" cols={bowl.map((r: any) => r.short)} rows={rowsToHeat(bowl, [
            { key: "sr", label: "Econ (r/b×100)" },
            { key: "boundary", label: "Boundary %" },
            { key: "dot", label: "Dot %" },
          ])} caption={sampleNote(bowl)} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.stack },
  headRow: { flexDirection: "row", alignItems: "center", gap: space.snug, paddingHorizontal: space.gutter },
  title: { ...cap, color: color["muted-foreground"], flex: 1 },
  aside: { ...t.footnote, color: color["muted-foreground"] },
  sub: { ...t.footnote, color: color["muted-foreground"], paddingHorizontal: space.gutter },
  block: { gap: space.snug },
  wrap: { gap: space.snug },
  head: { flexDirection: "row", alignItems: "center", paddingHorizontal: space.gutter, paddingVertical: space.tight, gap: space.tight },
  headLab: { ...cap, color: color["muted-foreground"] },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: space.gutter, paddingVertical: space.tight, gap: space.tight, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline },
  rowFirst: { borderTopWidth: StyleSheet.hairlineWidth },
  labCol: { flex: 1.4, minWidth: 0 },
  cellCol: { flex: 1, minWidth: 0, alignItems: "center" },
  label: { ...t.calloutLabel, color: color.foreground },
  cell: { minHeight: 40, minWidth: 48, paddingHorizontal: space.tight, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  cellText: { ...d.caption },
  caption: { ...t.footnote, color: color["muted-foreground"], paddingHorizontal: space.gutter },
});
