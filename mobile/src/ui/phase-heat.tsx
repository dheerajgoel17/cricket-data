/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { FORMATS } from "@cricket/engine/util.js";
import { squadPlayers } from "@cricket/engine/squad.js";
import { MIN_SAMPLE } from "@cricket/engine/matchups.js";
import { phaseRanges, phaseRecordColumns, phaseRecordGrid, phaseWindows, playerPhaseRows, teamPhaseRows } from "@cricket/engine/phase-splits.js";
import { heatGridRows } from "@site/lib/heat";
import { DataTable } from "@/ui/data-table";
import { HeatGrid } from "@/ui/heat-grid";
import { Text } from "@/ui/text";
import { cap, color, rhythm, space, t } from "@/ui/tokens";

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

type PhaseRecordRow = { phase: number; label: string; innings: number; balls: number; runs: number; outs: number; sr: number | null; econ: number | null; average: number | null; dot: number | null; boundary: number | null; low: boolean };
type PhaseRecordSide = { side: number; cover: { covered: number; total: number }; rows: PhaseRecordRow[] };

/** The site's `PlayerPhaseRecord`: powerplay / middle / death figures, batting and bowling (career, official ball-by-ball only). */
export function PlayerPhaseRecord({ store, playerIdx, fmt }: { store: any; playerIdx: number; fmt: string }) {
  const q = useQuery({
    queryKey: ["player-phase-record", playerIdx, fmt],
    queryFn: () => store.phaseRecords(playerIdx, fmt) as Promise<PhaseRecordSide[]>,
    enabled: !!store?.index?.phs && playerIdx >= 0 && !!phaseWindows(fmt),
    staleTime: 60 * 60_000,
  });
  if (!q.data?.length) return null;
  return (
    <View style={styles.block}>
      <Head title="Phase record" aside={`${fmt} career`} />
      {q.data.map((s) => {
        const columns = phaseRecordColumns(s.side) as string[];
        return (
          <View key={s.side} style={styles.side} accessibilityLabel={columns[0]}>
            <DataTable bleed columns={columns} rows={phaseRecordGrid(s.rows, s.side) as string[][]} />
            <Text style={styles.note}>Ball-by-ball for {s.cover.covered} of {s.cover.total} {fmt} innings.</Text>
          </View>
        );
      })}
      <Text style={styles.note}>{phaseRanges(fmt)}. Batters: runs off the bat, every dismissal. Bowlers: runs they conceded, their own wickets, economy per six balls. Rates from {MIN_SAMPLE} balls.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  side: { gap: space.snug },
  note: { ...t.footnote, color: color["muted-foreground"], paddingHorizontal: space.gutter },
  block: { gap: rhythm.within },
  head: { flexDirection: "row", alignItems: "center", gap: space.snug, paddingHorizontal: space.gutter },
  title: { ...cap, flex: 1, color: color["muted-foreground"] },
  aside: { ...t.footnote, color: color["muted-foreground"] },
});
