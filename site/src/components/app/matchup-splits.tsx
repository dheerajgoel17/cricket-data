/* eslint-disable @typescript-eslint/no-explicit-any */
import { useQuery } from "@tanstack/react-query";
import { batterMatchupRows, bowlerHandRows, matchupHeatValue, MIN_SAMPLE } from "@cricket/engine/matchups.js";
import { cn } from "@/lib/utils";
import { heatGridRows, rateClass } from "@/lib/heat";
import { EmptyState } from "./empty-state";
import { Section, TABLE_HEAD } from "./page";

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

function sampleNote(rows: { n: number; low?: boolean }[]) {
  const thin = rows.some((r) => r.low || r.n < MIN_SAMPLE);
  const n = rows.reduce((s, r) => s + (r.n || 0), 0);
  return thin
    ? `${COVERAGE} Small sample (n=${n} balls; need ≥${MIN_SAMPLE} per bucket).`
    : `${COVERAGE} n=${n} balls.`;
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
      { key: "avg", label: "Avg" },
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
            <HeatTable title="Batter matchups" cols={bat.map((r: any) => r.short)} rows={batHeat} caption={sampleNote(bat)} />
          </div>
        ) : null}
        {bowl.length ? (
          <div className="flex min-w-0 flex-col gap-snug">
            <p className="text-footnote text-muted-foreground">Bowler · {bowl.map((r: any) => `${r.short} ${r.n}`).join(" · ")}</p>
            <HeatTable title="Bowler matchups" cols={bowl.map((r: any) => r.short)} rows={bowlHeat} caption={sampleNote(bowl)} />
          </div>
        ) : null}
      </div>
    </Section>
  );
}

export function MatchupSplitsDemo() {
  const bat = [
    { short: "Pace", n: 48, sr: 142.5, avg: 1.43, boundary: 0.22, low: false },
    { short: "Spin", n: 22, sr: 118.0, avg: 1.18, boundary: 0.14, low: false },
  ];
  const heat = rowsToHeat(bat, [
    { key: "sr", label: "Strike rate" },
    { key: "boundary", label: "Boundary %" },
  ]);
  return (
    <HeatTable title="Matchup demo" cols={["Pace", "Spin"]} rows={heat} caption={COVERAGE} />
  );
}
