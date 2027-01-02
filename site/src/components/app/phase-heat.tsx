/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FORMATS } from "@cricket/engine/util.js";
import { squadPlayers } from "@cricket/engine/squad.js";
import { phaseRanges, phaseRecordColumns, phaseRecordGrid, phaseWindows, playerPhaseRows, teamPhaseRows } from "@cricket/engine/phase-splits.js";
import { abbr, num, shortDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { CompareBars, StackedBars, StackedColumns } from "./compare-bars";
import { Ring } from "./motion-bits";
import { Section } from "./page";

const PHASE_SERIES = ["PP", "Middle", "Death"];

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
  const rows = q.data as { opp: string; date: string; runs: (number | null)[] }[] | undefined;
  if (!rows?.length) return null;
  return (
    <Section title="Phase runs" aside={<span className="text-footnote tabular-nums text-muted-foreground">Last {rows.length}</span>}>
      <StackedColumns title="Phase runs" series={PHASE_SERIES} rows={rows.map((r) => ({ label: abbr(r.opp), note: shortDate(r.date), values: r.runs }))} />
    </Section>
  );
}

type PhaseRecordRow = { phase: number; label: string; innings: number; balls: number; runs: number; outs: number; sr: number | null; econ: number | null; average: number | null; dot: number | null; boundary: number | null; low: boolean };
export type PhaseRecordSide = { side: number; cover: { covered: number; total: number }; rows: PhaseRecordRow[] };

/** A ring per phase: strike rate (batting) or economy (bowling), full at the highest of the three, with the total and average under it. */
function PhaseRings({ side, rows }: { side: number; rows: PhaseRecordRow[] }) {
  const value = (r: PhaseRecordRow) => (r.low ? null : side ? r.econ : r.sr);
  const max = Math.max(1, ...rows.map((r) => value(r) ?? 0));
  return (
    <div className="flex flex-col gap-snug">
      <h3 className="text-footnote font-label text-muted-foreground">{side ? "Bowling · economy" : "Batting · strike rate"}</h3>
      <ul className="grid grid-cols-3 gap-snug">
        {rows.map((r) => (
          <li key={r.phase} className="grid justify-items-center gap-tight text-center">
            <Ring share={(value(r) ?? 0) / max}>{value(r) == null ? "–" : num(Math.round((value(r) as number) * (side ? 10 : 1)) / (side ? 10 : 1))}</Ring>
            <span className="text-footnote font-label">{r.label}</span>
            <span className="text-caption tabular-nums text-muted-foreground">{side ? `${r.outs} wkts` : `${r.runs} runs`}{r.average == null || r.low ? "" : ` · avg ${num(Math.round(r.average * 10) / 10)}`}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One side of a player's phase record, a column per phase: the three measures that matter first, the rest on request, and how much the ball-by-ball covers. */
export function PhaseRecordTable({ side, rows, cover, fmt }: PhaseRecordSide & { fmt: string }) {
  const [all, setAll] = useState(false);
  const columns = phaseRecordColumns(side) as string[];
  const grid = phaseRecordGrid(rows, side) as string[][];
  return (
    <div className="flex min-w-0 flex-col gap-snug" aria-label={columns[0]}>
      {all ? <CompareBars columns={columns} rows={grid} /> : <PhaseRings side={side} rows={rows} />}
      <div className="flex items-center justify-between gap-snug">
        <p className="text-footnote text-muted-foreground">Ball-by-ball {cover.covered}/{cover.total} {fmt} innings</p>
        <Button variant="link" className="h-auto p-0 text-footnote" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Less" : "More"}</Button>
      </div>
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
        <p className="text-footnote text-muted-foreground">{phaseRanges(fmt)}</p>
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
      <StackedBars title="Phase runs" series={PHASE_SERIES} rows={rows.map((r) => ({ label: r.label, values: r.runs }))} />
    </Section>
  );
}
