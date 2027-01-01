/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { FORMATS } from "@cricket/engine/util.js";
import { squadPlayers } from "@cricket/engine/squad.js";
import { MIN_SAMPLE } from "@cricket/engine/matchups.js";
import { phaseRanges, phaseRecordColumns, phaseRecordGrid, phaseWindows, playerPhaseRows, teamPhaseRows } from "@cricket/engine/phase-splits.js";
import { heatGridRows } from "@/lib/heat";
import { HeatGrid } from "./heat-grid";
import { DataTable, Section } from "./page";

/** Last-N batting innings × phase for one player. Hidden when the shard has no `ph`. */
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
    <Section title="Phase runs" aside={<span className="text-footnote tabular-nums text-muted-foreground">Last {rows.length}</span>}>
      <HeatGrid title="Phase runs" cols={["PP", "Middle", "Death"]} rows={heatGridRows(rows.map((r: { label: string; runs: (number | null)[] }) => ({ label: r.label, values: r.runs })))} />
    </Section>
  );
}

type PhaseRecordRow = { phase: number; label: string; innings: number; balls: number; runs: number; outs: number; sr: number | null; econ: number | null; average: number | null; dot: number | null; boundary: number | null; low: boolean };
export type PhaseRecordSide = { side: number; cover: { covered: number; total: number }; rows: PhaseRecordRow[] };

/** One side of a player's phase record, a column per phase, with how much of the record the ball-by-ball covers. */
export function PhaseRecordTable({ side, rows, cover, fmt }: PhaseRecordSide & { fmt: string }) {
  const columns = phaseRecordColumns(side) as string[];
  return (
    <div className="flex min-w-0 flex-col gap-snug" aria-label={columns[0]}>
      <DataTable bleed columns={columns} rows={phaseRecordGrid(rows, side) as string[][]} />
      <p className="text-footnote text-muted-foreground">Ball-by-ball for {cover.covered} of {cover.total} {fmt} innings.</p>
    </div>
  );
}

/** A player's powerplay / middle / death record in this format (career, official ball-by-ball only), batting and bowling. */
export function PlayerPhaseRecord({ store, playerIdx, fmt }: { store: any; playerIdx: number; fmt: string }) {
  const q = useQuery({
    queryKey: ["player-phase-record", playerIdx, fmt],
    queryFn: () => store.phaseRecords(playerIdx, fmt) as Promise<PhaseRecordSide[]>,
    enabled: !!store?.index?.phs && playerIdx >= 0 && !!phaseWindows(fmt),
    staleTime: 60 * 60_000,
  });
  if (!q.data?.length) return null;
  return (
    <Section title="Phase record" aside={<span className="text-footnote tabular-nums text-muted-foreground">{fmt} career</span>}>
      <div className="flex min-w-0 flex-col gap-stack">
        {q.data.map((s) => <PhaseRecordTable key={s.side} {...s} fmt={fmt} />)}
        <p className="text-footnote text-muted-foreground">
          {phaseRanges(fmt)}. Batters: runs off the bat, every dismissal. Bowlers: runs they conceded, their own wickets, economy per six balls. Rates from {MIN_SAMPLE} balls.
        </p>
      </div>
    </Section>
  );
}

export function PhaseRecordDemo() {
  return (
    <PhaseRecordTable side={1} fmt="T20" cover={{ covered: 41, total: 44 }} rows={[
      { phase: 0, label: "PP", innings: 30, balls: 384, runs: 452, outs: 14, sr: null, econ: 7.06, average: 32.3, dot: 0.47, boundary: 0.15, low: false },
      { phase: 2, label: "Death", innings: 38, balls: 421, runs: 601, outs: 29, sr: null, econ: 8.57, average: 20.7, dot: 0.33, boundary: 0.17, low: false },
    ]} />
  );
}

/** Squad batters × career phase totals in this format. */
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
    <Section title="Phase runs" aside={<span className="text-footnote tabular-nums text-muted-foreground">{fmt}</span>}>
      <HeatGrid title="Phase runs" cols={["PP", "Middle", "Death"]} rows={heatGridRows(rows.map((r: { label: string; runs: (number | null)[] }) => ({ label: r.label, values: r.runs })))} />
    </Section>
  );
}
