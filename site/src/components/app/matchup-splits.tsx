/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { batterMatchupRows, bowlerHandRows, matchupHeatValue, MIN_SAMPLE, splitCoverage } from "@cricket/engine/matchups.js";
import { FORMATS } from "@cricket/engine/util.js";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { heatText } from "@/lib/heat";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { CompareBars } from "./compare-bars";
import { EmptyState } from "./empty-state";
import { Section, TABLE_BLEED, TABLE_HEAD } from "./page";
import { PlayerName } from "./player-name";

const COVERAGE = "Style / hand from player profiles — not ball-tracking.";

type Metric = { key: "sr" | "avg" | "boundary" | "dot"; label: string };
const BAT_METRICS: Metric[] = [{ key: "sr", label: "Strike rate" }, { key: "avg", label: "Average" }, { key: "boundary", label: "Boundary %" }];
const BOWL_METRICS: Metric[] = [{ key: "sr", label: "Econ (r/b×100)" }, { key: "boundary", label: "Boundary %" }, { key: "dot", label: "Dot %" }];

/** One side's matchup splits: a measure per row, the two kinds of opponent facing each other, each headed by its balls. */
function MatchupBars({ title, measure, splits, metrics, caption }: { title: string; measure: string; splits: any[]; metrics: Metric[]; caption: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-snug" aria-label={title}>
      <CompareBars
        columns={[measure, ...splits.map((r) => `${r.short} · ${r.n} balls`)]}
        rows={metrics.map((m) => [m.label, ...splits.map((r) => heatText(matchupHeatValue(r, m.key)))])}
      />
      <p className="text-footnote text-muted-foreground">{caption}</p>
    </div>
  );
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

  return (
    <Section title="Matchups" aside={<span className="text-footnote tabular-nums text-muted-foreground">{fmt}</span>}>
      <div className="flex min-w-0 flex-col gap-stack">
        {bat.length ? <MatchupBars title="Batter matchups" measure="Batting" splits={bat} metrics={BAT_METRICS} caption={sampleNote(bat, data.batCover, fmt)} /> : null}
        {bowl.length ? <MatchupBars title="Bowler matchups" measure="Bowling" splits={bowl} metrics={BOWL_METRICS} caption={sampleNote(bowl, data.bowlCover, fmt)} /> : null}
      </div>
    </Section>
  );
}

/** Opponents listed before "Show all". */
const PAIRS_SHOWN = 10;
const PAIR_SIDES = { vs: { label: "Bowlers faced", column: "Bowler" }, vb: { label: "Batters bowled to", column: "Batter" } } as const;
const share = (v: number | null) => (v == null ? "-" : `${Math.round(v * 100)}%`);

type PairRow = { opp: number; balls: number; runs: number; outs: number; sr: number | null; dot: number | null; boundary: number | null; low: boolean };

/** One opponent: runs off balls, outs and strike rate at a glance; the row opens for the dot and boundary shares. */
function PairRowView({ row, max, name }: { row: PairRow; max: number; name: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const sr = row.low ? null : row.sr;
  return (
    <>
      <tr className="cursor-pointer border-t border-hairline transition-colors hover:bg-accent" onClick={() => setOpen(!open)}>
        <td className="px-snug py-snug text-callout" onClick={(e) => e.stopPropagation()}>{name}</td>
        <td className="num-cond px-tight py-snug text-right text-callout whitespace-nowrap">{row.runs} <span className="text-muted-foreground">({row.balls})</span></td>
        <td className="num-cond px-tight py-snug text-right text-callout">{row.outs}</td>
        <td className="px-tight py-snug">
          <span className="flex items-center gap-snug">
            <span aria-hidden className="h-2 min-w-0 flex-1"><span className="block h-full rounded-sm bg-foreground/70" style={{ width: `${max && sr ? (sr / max) * 100 : 0}%` }} /></span>
            <span className="num-cond min-w-8 text-right text-callout">{sr == null ? "-" : sr.toFixed(0)}</span>
          </span>
        </td>
        <td className="py-snug pr-tight text-right">
          <button type="button" aria-expanded={open} aria-label="Dot and boundary shares" onClick={(e) => { e.stopPropagation(); setOpen(!open); }} className="grid size-6 place-items-center rounded-full text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <ChevronDownIcon aria-hidden className={cn("size-4 transition-transform", open && "rotate-180")} />
          </button>
        </td>
      </tr>
      {open ? (
        <tr>
          <td colSpan={5} className="px-snug pb-snug text-footnote tabular-nums text-muted-foreground">
            {row.low ? `Under ${MIN_SAMPLE} balls: no rates.` : `Dot balls ${share(row.dot)} · hit for 4 or 6 ${share(row.boundary)}`}
          </td>
        </tr>
      ) : null}
    </>
  );
}

/** One side of a player's named records: the opponents most met first, small samples folded away, with how much of the record the ball-by-ball covers. */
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
  const enough = rows.filter((r) => !r.low);
  const first = (sheet || !enough.length ? rows : enough).slice(0, PAIRS_SHOWN); // the next opponent's list is short: nobody is folded out of it
  const max = Math.max(0, ...enough.map((r) => r.sr ?? 0));
  const head = cn(TABLE_HEAD, "px-tight py-tight");
  return (
    <div className="flex min-w-0 flex-col gap-snug" aria-label={label}>
      <p className="text-footnote tabular-nums text-muted-foreground">{label} · {rows.length}</p>
      <div className={TABLE_BLEED}>
        <table className="w-full table-fixed border-collapse">
          <thead>
            <tr>
              <th scope="col" className={cn(head, "px-snug text-left")}>{column}</th>
              <th scope="col" className={cn(head, "w-20 text-right")}>Runs (balls)</th>
              <th scope="col" className={cn(head, "w-11 text-right")}>Outs</th>
              <th scope="col" className={cn(head, "w-24 text-right sm:w-2/5")}>SR</th>
              <th scope="col" className="w-8"><span className="sr-only">More</span></th>
            </tr>
          </thead>
          <tbody>
            {(all ? rows : first).map((r) => <PairRowView key={r.opp} row={r} max={max} name={name(r.opp)} />)}
          </tbody>
        </table>
      </div>
      {rows.length > first.length ? <Button variant="secondary" className="w-fit rounded-full" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${rows.length}`}</Button> : null}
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
  return (
    <div className="flex min-w-0 flex-col gap-stack">
      <MatchupBars title="Matchup demo" measure="Batting" splits={bat} metrics={BAT_METRICS} caption={COVERAGE} />
      {["Sharks squad", undefined].map((sheet) => (
        <PairTable key={sheet ?? "career"} side="vs" fmt="T20" sheet={sheet} cover={{ covered: 41, total: 44 }} name={(opp) => ["A Seamer", "A Spinner"][opp]} rows={[
          { opp: 0, balls: 38, runs: 51, outs: 2, sr: 134.2, dot: 0.34, boundary: 0.18, low: false },
          { opp: 1, balls: 4, runs: 6, outs: 0, sr: 150, dot: 0.5, boundary: 0.25, low: true },
        ]} />
      ))}
    </div>
  );
}
