/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { batterMatchupRows, bowlerHandRows, matchupHeatValue, MIN_SAMPLE, splitCoverage } from "@cricket/engine/matchups.js";
import { FORMATS } from "@cricket/engine/util.js";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { heatGridRows, rateClass } from "@/lib/heat";
import { EmptyState } from "./empty-state";
import { DataTable, Section, TABLE_HEAD } from "./page";
import { PlayerName } from "./player-name";

const COVERAGE = "Style / hand from player profiles — not ball-tracking.";

function HeatTable({ title, cols, rows, caption }: {
  title: string;
  cols: string[];
  rows: { label: string; cells: { text: string; p: number | null }[] }[];
  caption?: string;
}) {
  if (!rows.length) return null;
  return (
    <div className="flex min-w-0 flex-col gap-snug" aria-label={title}>
      <div className="-mx-gutter overflow-x-auto border-y border-hairline lg:mx-0">
        <table className="w-full min-w-0 border-collapse text-callout">
          <thead>
            <tr>
              <th className={cn(TABLE_HEAD, "px-gutter py-tight text-left lg:px-snug")} scope="col"> </th>
              {cols.map((c) => (
                <th key={c} className={cn(TABLE_HEAD, "px-tight py-tight text-center")} scope="col">{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => (
              <tr key={`${r.label}-${ri}`} className="border-t border-hairline">
                <th className="max-w-28 truncate px-gutter py-tight text-left text-callout font-label lg:px-snug" scope="row">{r.label}</th>
                {r.cells.map((cell, i) => (
                  <td key={cols[i] || i} className="px-tight py-tight">
                    <span
                      title={`${r.label} ${cols[i] || ""} ${cell.text}`}
                      className={cn("grid h-10 min-w-12 place-items-center rounded-md font-condensed text-caption font-label tabular-nums", rateClass(cell.p))}
                    >
                      {cell.text}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {caption ? <p className="text-footnote text-muted-foreground">{caption}</p> : null}
    </div>
  );
}

function rowsToHeat(rows: any[], metrics: { key: string; label: string }[]) {
  return heatGridRows(metrics.map((m) => ({
    label: m.label,
    values: rows.map((r) => matchupHeatValue(r, m.key as "sr" | "avg" | "boundary" | "dot")),
  })));
}

function sampleNote(rows: { n: number; low?: boolean }[], cover: { covered: number; total: number }, fmt: string) {
  const thin = rows.some((r) => r.low || r.n < MIN_SAMPLE);
  const n = rows.reduce((s, r) => s + (r.n || 0), 0);
  const balls = `Ball-by-ball for ${cover.covered} of ${cover.total} ${fmt} innings.`;
  return thin
    ? `${COVERAGE} Small sample (n=${n} balls; need ≥${MIN_SAMPLE} per bucket). ${balls}`
    : `${COVERAGE} n=${n} balls. ${balls}`;
}

/** Batter pace/spin + bowler LHB/RHB matchup heat on the player page. */
export function PlayerMatchupSplits({ store, playerIdx, fmt }: {
  store: any;
  playerIdx: number;
  fmt: string;
}) {
  const q = useQuery({
    queryKey: ["player-matchups", playerIdx, fmt],
    queryFn: async () => {
      await store.loadPlayerFamilies(playerIdx, ["mw", "bw"]);
      const { bat, bowl } = await store.playerRows(playerIdx);
      return {
        bat: batterMatchupRows(bat, { fmt }),
        bowl: bowlerHandRows(bowl, { fmt }),
        hasMw: !!(store.index?.mw),
        batCover: splitCoverage(bat, FORMATS.indexOf(fmt)),
        bowlCover: splitCoverage(bowl, FORMATS.indexOf(fmt)),
      };
    },
    enabled: !!store && playerIdx >= 0,
    staleTime: 60 * 60_000,
  });

  if (q.isLoading) return null;
  const data = q.data;
  if (!data) return null;

  const bat = data.bat || [];
  const bowl = data.bowl || [];
  if (!bat.length && !bowl.length) {
    if (!data.hasMw) {
      return (
        <Section title="Matchups" aside={<span className="text-footnote text-muted-foreground">Profiles</span>}>
          <EmptyState compact title="No matchup splits yet" body="This build has no profile-backed pace/spin or hand splits. Style and hand come from player profiles, not ball-tracking." />
        </Section>
      );
    }
    return (
      <Section title="Matchups" aside={<span className="text-footnote text-muted-foreground">{fmt}</span>}>
        <EmptyState compact title="No profile-backed balls" body="No pace/spin or LHB/RHB sample in this format yet — unknown bowling styles are left out, never guessed." />
      </Section>
    );
  }

  const batHeat = bat.length
    ? rowsToHeat(bat, [
      { key: "sr", label: "Strike rate" },
      { key: "avg", label: "Average" },
      { key: "boundary", label: "Boundary %" },
    ])
    : [];
  const bowlHeat = bowl.length
    ? rowsToHeat(bowl, [
      { key: "sr", label: "Econ (r/b×100)" },
      { key: "boundary", label: "Boundary %" },
      { key: "dot", label: "Dot %" },
    ])
    : [];

  return (
    <Section title="Matchups" aside={<span className="text-footnote tabular-nums text-muted-foreground">{fmt}</span>}>
      <div className="flex min-w-0 flex-col gap-stack">
        {bat.length ? (
          <div className="flex min-w-0 flex-col gap-snug">
            <p className="text-footnote text-muted-foreground">Batter · {bat.map((r: any) => `${r.short} ${r.n}`).join(" · ")}</p>
            <HeatTable title="Batter matchups" cols={bat.map((r: any) => r.short)} rows={batHeat} caption={sampleNote(bat, data.batCover, fmt)} />
          </div>
        ) : null}
        {bowl.length ? (
          <div className="flex min-w-0 flex-col gap-snug">
            <p className="text-footnote text-muted-foreground">Bowler · {bowl.map((r: any) => `${r.short} ${r.n}`).join(" · ")}</p>
            <HeatTable title="Bowler matchups" cols={bowl.map((r: any) => r.short)} rows={bowlHeat} caption={sampleNote(bowl, data.bowlCover, fmt)} />
          </div>
        ) : null}
      </div>
    </Section>
  );
}

/** Opponents listed before "Show all". */
const PAIRS_SHOWN = 10;
const PAIR_SIDES = { vs: { label: "Bowlers faced", column: "Bowler" }, vb: { label: "Batters bowled to", column: "Batter" } } as const;
const share = (v: number | null) => (v == null ? "-" : `${Math.round(v * 100)}%`);

type PairRow = { opp: number; balls: number; runs: number; outs: number; sr: number | null; dot: number | null; boundary: number | null; low: boolean };

/** One side of a player's named records: the opponents most met first, with how much of the record the ball-by-ball covers. */
export function PairTable({ side, rows, cover, fmt, name, sheet }: {
  side: keyof typeof PAIR_SIDES;
  rows: PairRow[];
  cover: { covered: number; total: number };
  fmt: string;
  name: (opp: number) => React.ReactNode;
  /** The next opponent's sheet these rows are narrowed to ("Sharks squad"); the full table below it carries the coverage note. */
  sheet?: string;
}) {
  const [all, setAll] = useState(false);
  const { column } = PAIR_SIDES[side];
  const label = sheet ? `In the ${sheet}: ${PAIR_SIDES[side].label.toLowerCase()}` : PAIR_SIDES[side].label;
  return (
    <div className="flex min-w-0 flex-col gap-snug" aria-label={label}>
      <p className="text-footnote tabular-nums text-muted-foreground">{label} · {rows.length}</p>
      <DataTable bleed columns={[column, "Balls", "Runs", "Outs", "SR", "Dot", "4s+6s"]} rows={(all ? rows : rows.slice(0, PAIRS_SHOWN)).map((r) => [
        <span className="block whitespace-normal">{name(r.opp)}</span>, r.balls, r.runs, r.outs,
        r.low || r.sr == null ? "-" : r.sr.toFixed(0), share(r.low ? null : r.dot), share(r.low ? null : r.boundary),
      ])} />
      {rows.length > PAIRS_SHOWN ? <Button variant="secondary" className="w-fit rounded-full" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${rows.length}`}</Button> : null}
      {sheet ? null : (
        <p className="text-footnote text-muted-foreground">
          Ball-by-ball for {cover.covered} of {cover.total} {fmt} innings. Runs off the bat; outs are the bowler&apos;s wickets, so no run outs. Rates from {MIN_SAMPLE} balls.
        </p>
      )}
    </div>
  );
}

/** The next opponent's players a match sheet names (`opponentSquad` in the engine). */
export type Facing = { team: string; confirmed: boolean; ids: Set<number> } | null;

/** The player's records against named bowlers and batters in this format (career, official ball-by-ball only), the next opponent's players first. */
export function PlayerHeadToHead({ store, playerIdx, fmt, facing }: { store: any; playerIdx: number; fmt: string; facing?: Facing }) {
  const q = useQuery({
    queryKey: ["player-pairs", playerIdx, fmt],
    queryFn: () => store.headToHead(playerIdx, fmt) as Promise<{ side: keyof typeof PAIR_SIDES; cover: { covered: number; total: number }; rows: PairRow[] }[]>,
    enabled: !!store?.index?.vs && playerIdx >= 0,
    staleTime: 60 * 60_000,
  });
  if (!q.data?.length) return null;
  const sheet = facing ? `${facing.team} ${facing.confirmed ? "XI" : "squad"}` : "";
  const next = facing ? q.data.map((s) => ({ ...s, rows: s.rows.filter((r) => facing.ids.has(r.opp)) })).filter((s) => s.rows.length) : [];
  const name = (opp: number) => <Link to={store.playerPath(opp)} className="hover:underline"><PlayerName idx={opp} /></Link>;
  return (
    <Section title="Head to head" aside={<span className="text-footnote tabular-nums text-muted-foreground">{fmt} career</span>}>
      <div className="flex min-w-0 flex-col gap-stack">
        {next.map((s) => <PairTable key={`next-${s.side}-${playerIdx}-${fmt}`} side={s.side} rows={s.rows} cover={s.cover} fmt={fmt} name={name} sheet={sheet} />)}
        {facing && !next.length ? <p className="text-footnote text-muted-foreground">No balls on record against anyone in the {sheet}.</p> : null}
        {q.data.map((s) => <PairTable key={`${s.side}-${playerIdx}-${fmt}`} side={s.side} rows={s.rows} cover={s.cover} fmt={fmt} name={name} />)}
      </div>
    </Section>
  );
}

export function MatchupSplitsDemo() {
  const bat = [
    { short: "Pace", n: 48, sr: 142.5, avg: 34.2, boundary: 0.22, low: false },
    { short: "Spin", n: 22, sr: 118.0, avg: 26, boundary: 0.14, low: false },
  ];
  const heat = rowsToHeat(bat, [
    { key: "sr", label: "Strike rate" },
    { key: "boundary", label: "Boundary %" },
  ]);
  return (
    <div className="flex min-w-0 flex-col gap-stack">
      <HeatTable title="Matchup demo" cols={["Pace", "Spin"]} rows={heat} caption={COVERAGE} />
      {["Sharks squad", undefined].map((sheet) => (
        <PairTable key={sheet ?? "career"} side="vs" fmt="T20" sheet={sheet} cover={{ covered: 41, total: 44 }} name={(opp) => ["A Seamer", "A Spinner"][opp]} rows={[
          { opp: 0, balls: 38, runs: 51, outs: 2, sr: 134.2, dot: 0.34, boundary: 0.18, low: false },
          { opp: 1, balls: 4, runs: 6, outs: 0, sr: 150, dot: 0.5, boundary: 0.25, low: true },
        ]} />
      ))}
    </div>
  );
}
