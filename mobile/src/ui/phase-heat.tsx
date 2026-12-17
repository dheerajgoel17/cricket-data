/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { FORMATS } from "@cricket/engine/util.js";
import { squadPlayers } from "@cricket/engine/squad.js";
import { groundPhaseHeat, phaseWindows, playerPhaseRows, teamPhaseRows } from "@cricket/engine/phase-splits.js";
import { heatGridRows } from "@site/lib/heat";
import { HeatGrid } from "@/ui/heat-grid";
import { Text } from "@/ui/text";
import { cap, color, rhythm, space, t } from "@/ui/tokens";
import { useMatchColumns } from "@/lib/use-match-columns";

function emptyCaption(rows: { values: (number | null)[] }[]) {
  return rows.every((r) => r.values.every((v) => v == null))
    ? "No over tape in this sample — not shown as zero."
    : undefined;
}

function Head({ title, aside }: { title: string; aside?: string }) {
  return (
    <View style={styles.head}>
      <Text style={styles.title} accessibilityRole="header">{title}</Text>
      {aside ? <Text style={styles.aside}>{aside}</Text> : null}
    </View>
  );
}

export function GroundPhaseHeat({ store, ms, fmt, fx }: { store: any; ms: number[]; fmt: string; fx?: any }) {
  const ready = useMatchColumns(store, ["ov"]);
  const model = useMemo(() => (ready ? groundPhaseHeat(store, ms, fmt, fx) : null), [store, ms, fmt, fx, ready]);
  if (!ready || !model) return null;
  return (
    <View style={styles.block}>
      <Head title="Phase runs" aside="PP · middle · death" />
      <HeatGrid title="Phase runs" cols={model.cols} rows={heatGridRows(model.rows)} caption={emptyCaption(model.rows)} />
    </View>
  );
}

export function PlayerPhaseHeat({ store, playerIdx, fmt }: { store: any; playerIdx: number; fmt: string }) {
  const q = useQuery({
    queryKey: ["player-phase", playerIdx, fmt],
    queryFn: async () => {
      await store.loadPlayerFamilies(playerIdx, ["ph"]);
      const { bat } = await store.playerRows(playerIdx);
      return playerPhaseRows(bat as any[], { fmt, lastN: 8, teamName: (i: number) => store.teamName(i, true) } as any);
    },
    enabled: !!store && playerIdx >= 0 && !!phaseWindows(fmt),
    staleTime: 60 * 60_000,
  });
  const rows = q.data as { label: string; runs: (number | null)[] }[] | undefined;
  if (!rows?.length) return null;
  return (
    <View style={styles.block}>
      <Head title="Phase runs" aside={`Last ${rows.length}`} />
      <HeatGrid title="Phase runs" cols={["PP", "Middle", "Death"]} rows={heatGridRows(rows.map((r: { label: string; runs: (number | null)[] }) => ({ label: r.label, values: r.runs })))} />
    </View>
  );
}

export function TeamPhaseHeat({ store, teamIdx, fmt }: { store: any; teamIdx: number; fmt: string }) {
  const idxs = useMemo(() => squadPlayers(store, teamIdx, FORMATS.indexOf(fmt)), [store, teamIdx, fmt]);
  const q = useQuery({
    queryKey: ["team-phase", teamIdx, fmt, idxs],
    queryFn: async () => {
      const players = await Promise.all(idxs.map(async (p: number) => ({
        p, name: store.playerName(p), bat: (await store.playerRows(p)).bat,
      })));
      return (teamPhaseRows(players, { fmt } as any) as { label: string; runs: (number | null)[] }[]).sort((a: { runs: (number | null)[] }, b: { runs: (number | null)[] }) => {
        const sa = a.runs.reduce((n: number, v: number | null) => n + (v || 0), 0);
        const sb = b.runs.reduce((n: number, v: number | null) => n + (v || 0), 0);
        return sb - sa;
      }).slice(0, 12);
    },
    enabled: idxs.length > 0 && !!phaseWindows(fmt),
    staleTime: 60 * 60_000,
  });
  const rows = q.data as { label: string; runs: (number | null)[] }[] | undefined;
  if (!rows?.length) return null;
  return (
    <View style={styles.block}>
      <Head title="Phase runs" aside={fmt} />
      <HeatGrid title="Phase runs" cols={["PP", "Middle", "Death"]} rows={heatGridRows(rows.map((r: { label: string; runs: (number | null)[] }) => ({ label: r.label, values: r.runs })))} />
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: rhythm.within },
  head: { flexDirection: "row", alignItems: "center", gap: space.snug, paddingHorizontal: space.gutter },
  title: { ...cap, flex: 1, color: color["muted-foreground"] },
  aside: { ...t.footnote, color: color["muted-foreground"] },
});
