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
import { Grow } from "./motion-bits";
import { EmptyState } from "./empty-state";
import { Section } from "./page";
import { PlayerName } from "./player-name";

const COVERAGE = "Style and hand from player profiles.";

type Metric = { key: "sr" | "avg" | "boundary" | "dot"; label: string };
const BAT_METRICS: Metric[] = [{ key: "sr", label: "Strike rate" }, { key: "avg", label: "Average" }, { key: "boundary", label: "Boundary %" }];
const BOWL_METRICS: Metric[] = [{ key: "sr", label: "Econ (r/b×100)" }, { key: "boundary", label: "Boundary %" }, { key: "dot", label: "Dot %" }];

/** One side's matchup splits: per measure, the two figures either side of one bar split in proportion, the larger side in the brand colour. */
function MatchupBars({ title, measure, splits, metrics, caption }: { title: string; measure: string; splits: any[]; metrics: Metric[]; caption: string }) {
  const [a, b] = splits;
  if (!a) return null;
  return (
    <div className="flex min-w-0 flex-col gap-stack" aria-label={title}>
      <div className="flex items-baseline justify-between text-footnote">
        <span><b className="font-label">{a.short}</b> <span className="text-muted-foreground">{a.n} balls</span></span>
        <span className="text-muted-foreground">{measure}</span>
        <span>{b ? <><b className="font-label">{b.short}</b> <span className="text-muted-foreground">{b.n} balls</span></> : null}</span>
      </div>
      {metrics.map((m, k) => {
        const va = matchupHeatValue(a, m.key), vb = b ? matchupHeatValue(b, m.key) : null;
        const x = va ?? 0, y = vb ?? 0, left = x + y ? (x / (x + y)) * 100 : 50;
        return (
          <div key={m.key} className="grid gap-tight">
            <div className="flex items-baseline justify-between">
              <b className={cn("num-cond text-title font-emphasis", x >= y ? "text-foreground" : "text-muted-foreground")}>{heatText(va)}</b>
              <span className="text-footnote text-muted-foreground">{m.label}</span>
              <b className={cn("num-cond text-title font-emphasis", y > x ? "text-foreground" : "text-muted-foreground")}>{b ? heatText(vb) : ""}</b>
            </div>
            <div className="flex h-2 gap-px overflow-hidden rounded-full">
              <Grow to={left} order={k} className={cn("h-full rounded-l-full", x >= y ? "bg-primary" : "bg-foreground/25")} />
              <span className={cn("h-full flex-1 rounded-r-full", y > x ? "bg-primary" : "bg-foreground/25")} />
            </div>
          </div>
        );
      })}
      <p className="text-footnote text-muted-foreground">{caption}</p>
    </div>
  );
}

function sampleNote(rows: { n: number; low?: boolean }[], cover: { covered: number; total: number }) {
  const thin = rows.some((r) => r.low || r.n < MIN_SAMPLE);
  return `${thin ? "Small sample. " : ""}${COVERAGE} Ball-by-ball ${cover.covered}/${cover.total} innings.`;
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
        {bat.length ? <MatchupBars title="Batter matchups" measure="Batting" splits={bat} metrics={BAT_METRICS} caption={sampleNote(bat, data.batCover)} /> : null}
        {bowl.length ? <MatchupBars title="Bowler matchups" measure="Bowling" splits={bowl} metrics={BOWL_METRICS} caption={sampleNote(bowl, data.bowlCover)} /> : null}
      </div>
    </Section>
  );
}

/** Opponents listed before "Show all". */
const PAIRS_SHOWN = 5;
const PAIR_SIDES = { vs: { label: "Bowlers faced" }, vb: { label: "Batters bowled to" } } as const;
const share = (v: number | null) => (v == null ? "-" : `${Math.round(v * 100)}%`);

type PairRow = { opp: number; balls: number; runs: number; outs: number; sr: number | null; dot: number | null; boundary: number | null; low: boolean };

/** One opponent: runs off balls, a red dot for each time out, and the strike rate as a bar; the row opens for the dot and boundary shares. */
function PairRowView({ row, max, name, order }: { row: PairRow; max: number; name: React.ReactNode; order: number }) {
  const [open, setOpen] = useState(false);
  const sr = row.low ? null : row.sr;
  return (
    <li className="grid cursor-pointer gap-hair border-t border-hairline py-snug first:border-t-0" onClick={() => setOpen(!open)}>
      <div className="flex items-center gap-snug">
        <span className="min-w-0 truncate text-callout font-label" onClick={(e) => e.stopPropagation()}>{name}</span>
        <span className="flex shrink-0 gap-hair" role="img" aria-label={`${row.outs} out`}>
          {Array.from({ length: Math.min(row.outs, 6) }, (_, k) => <span key={k} className="size-2 rounded-full bg-miss" />)}
        </span>
        <span className="num-cond ml-auto shrink-0 text-callout">{row.runs} <span className="text-muted-foreground">({row.balls})</span></span>
        <button type="button" aria-expanded={open} aria-label="Dot and boundary shares" onClick={(e) => { e.stopPropagation(); setOpen(!open); }} className="grid size-6 shrink-0 place-items-center rounded-full text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <ChevronDownIcon aria-hidden className={cn("size-4 transition-transform", open && "rotate-180")} />
        </button>
      </div>
      <div className="flex items-center gap-snug">
        <span className="h-2 min-w-0 flex-1 rounded-full bg-hairline"><Grow to={max && sr ? (sr / max) * 100 : 0} order={order} className="h-full rounded-full bg-foreground/75" /></span>
        <span className="num-cond w-16 shrink-0 text-right text-footnote text-muted-foreground">{sr == null ? "-" : `SR ${sr.toFixed(0)}`}</span>
      </div>
      {open ? <p className="text-footnote tabular-nums text-muted-foreground">{row.low ? `Under ${MIN_SAMPLE} balls: no rates.` : `Dot balls ${share(row.dot)} · hit for 4 or 6 ${share(row.boundary)}`}</p> : null}
    </li>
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
  const label = sheet ? `In the ${sheet}: ${PAIR_SIDES[side].label.toLowerCase()}` : PAIR_SIDES[side].label;
  const enough = rows.filter((r) => !r.low);
  const first = (sheet || !enough.length ? rows : enough).slice(0, PAIRS_SHOWN); // the next opponent's list is short: nobody is folded out of it
  const max = Math.max(0, ...enough.map((r) => r.sr ?? 0));
  return (
    <div className="flex min-w-0 flex-col gap-snug" aria-label={label}>
      <p className="text-footnote tabular-nums text-muted-foreground">{label} · {rows.length}</p>
      <ul>
        {(all ? rows : first).map((r, k) => <PairRowView key={r.opp} row={r} max={max} name={name(r.opp)} order={k} />)}
      </ul>
      {rows.length > first.length ? <Button variant="secondary" className="w-fit rounded-full" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${rows.length}`}</Button> : null}
      {sheet ? null : (
        <p className="text-footnote text-muted-foreground">
          Ball-by-ball {cover.covered}/{cover.total} {fmt} innings. No run outs.
        </p>
      )}
    </div>
  );
}

/** The next opponent's players a match sheet names (`opponentSquad` in the engine). */
export type Facing = { team: string; confirmed: boolean; ids: Set<number> } | null;

/** The player's records against named bowlers and batters in this format (career, official ball-by-ball only), the next opponent's players first. */
export function PlayerHeadToHead({ store, playerIdx, fmt, facing }: { store: any; playerIdx: number; fmt: string; facing?: Facing }) {
  const [everyone, setEveryone] = useState(false);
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
        {next.length && !everyone ? <Button variant="secondary" className="w-fit rounded-full" onClick={() => setEveryone(true)}>All opponents</Button>
          : q.data.map((s) => <PairTable key={`${s.side}-${playerIdx}-${fmt}`} side={s.side} rows={s.rows} cover={s.cover} fmt={fmt} name={name} />)}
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
