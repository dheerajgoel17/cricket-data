/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { matchInningsCharts, matchIndexForFixture } from "@cricket/engine/innings-charts.js";
import { cn } from "@/lib/utils";
import { EASE } from "@/lib/motion";
import { EmptyState } from "./empty-state";
import { PillGroup } from "./pill-group";
import { useData } from "@/lib/data";
import { useMatchColumns } from "@/hooks/useMatchColumns";

export type InnChart = {
  i: number;
  team: string;
  teamIx: number;
  bars: { over: number; runs: number; cum: number }[];
  worm: { over: number; runs: number }[];
  marks: { wicket: number; runs: number; over: number; exact: boolean }[];
  exactMarks: boolean;
  approxMarks: boolean;
};

/** Manhattan: runs per completed over as bars. */
export function ManhattanBars({ bars, label, className }: { bars: InnChart["bars"]; label: string; className?: string }) {
  const calm = useReducedMotion();
  if (!bars?.length) return null;
  const hi = Math.max(...bars.map((b) => b.runs), 1);
  return (
    <figure className={cn("flex min-w-0 flex-col gap-snug", className)} aria-label={label}>
      <div className="flex h-28 items-end gap-px px-gutter" role="img" aria-label={label}>
        {bars.map((b, i) => (
          <motion.div
            key={b.over}
            className="relative min-w-0 flex-1 origin-bottom rounded-t-sm bg-primary/80"
            style={{ height: `${Math.max(4, (b.runs / hi) * 100)}%` }}
            title={`Over ${b.over}: ${b.runs}`}
            initial={calm ? false : { scaleY: 0 }}
            animate={{ scaleY: 1 }}
            transition={{ duration: 0.35, delay: Math.min(i, 24) * 0.012, ease: EASE }}
          />
        ))}
      </div>
      <figcaption className="flex justify-between px-gutter text-caption tabular-nums text-muted-foreground">
        <span>1</span>
        <span className="label-cap">{bars.length} ov · peak {hi}</span>
        <span>{bars.length}</span>
      </figcaption>
    </figure>
  );
}

/** Worm: cumulative runs vs over, with wicket markers. */
export function WormPlot({ worm, marks, label, className }: { worm: InnChart["worm"]; marks: InnChart["marks"]; label: string; className?: string }) {
  const calm = useReducedMotion();
  if (!worm?.length) return null;
  const maxO = Math.max(...worm.map((p) => p.over), ...marks.map((m) => m.over), 1);
  const maxR = Math.max(...worm.map((p) => p.runs), ...marks.map((m) => m.runs), 1);
  const x = (o: number) => (o / maxO) * 100;
  const y = (r: number) => 36 - (r / maxR) * 32;
  const d = worm.map((p, i) => `${i ? "L" : "M"}${x(p.over).toFixed(2)},${y(p.runs).toFixed(2)}`).join(" ");
  const area = `${d} L${x(worm[worm.length - 1].over).toFixed(2)},40 L${x(worm[0].over).toFixed(2)},40 Z`;
  return (
    <figure className={cn("flex min-w-0 flex-col gap-snug", className)} aria-label={label}>
      <motion.svg
        viewBox="0 0 100 40"
        preserveAspectRatio="none"
        className="block h-28 w-full text-primary"
        role="img"
        aria-label={label}
        initial={calm ? false : { clipPath: "inset(0 100% 0 0)" }}
        animate={{ clipPath: "inset(0 0% 0 0)" }}
        transition={{ duration: 0.7, ease: EASE }}
      >
        <path d={area} fill="currentColor" fillOpacity="0.14" />
        <path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        {marks.map((m) => (
          <g key={m.wicket} className={m.exact ? "text-miss" : "text-amber"}>
            <circle cx={x(m.over)} cy={y(m.runs)} r="1.6" fill="currentColor" />
            <title>{`W${m.wicket} · ${m.runs}${m.exact ? "" : " (approx over)"}`}</title>
          </g>
        ))}
      </motion.svg>
      <figcaption className="flex justify-between px-gutter text-caption text-muted-foreground">
        <span className="label-cap tabular-nums">0</span>
        <span className="label-cap">{marks.length ? `${marks.length} wicket${marks.length === 1 ? "" : "s"}` : "No wickets recorded"}</span>
        <span className="label-cap tabular-nums">{worm.at(-1)?.runs ?? 0}</span>
      </figcaption>
    </figure>
  );
}

/** Manhattan + worm for one innings, with optional note when markers are approximate. */
export function InningsChartsPanel({ chart, className }: { chart: InnChart; className?: string }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-stack", className)}>
      <div>
        <p className="label-cap px-gutter text-footnote text-muted-foreground">Manhattan · runs per over</p>
        <ManhattanBars bars={chart.bars} label={`${chart.team} Manhattan`} />
      </div>
      <div>
        <p className="label-cap px-gutter text-footnote text-muted-foreground">Worm · cumulative{chart.approxMarks ? " · wicket overs approximate" : chart.exactMarks ? " · exact wickets" : ""}</p>
        <WormPlot worm={chart.worm} marks={chart.marks} label={`${chart.team} worm`} />
      </div>
    </div>
  );
}

/**
 * Fixture innings charts: resolve the history match, pick an innings, draw Manhattan + worm.
 * Missing tape → honest empty state (provisional / not yet published), never zeros.
 */
export function FixtureInningsCharts({ fx, className }: { fx: any; className?: string }) {
  const { store } = useData();
  const ready = useMatchColumns(["ov", "fow", "fowb"]);
  const charts = useMemo(() => {
    if (!ready) return [];
    const m = matchIndexForFixture(store, fx);
    return m < 0 ? [] : matchInningsCharts(store, m);
  }, [store, fx, ready]);
  const [inn, setInn] = useState("0");
  if (!store?.M || !ready) return null;
  if (!charts.length) {
    return (
      <div className={className}>
        <EmptyState
          title="Over tape not recorded yet"
          body="Manhattan and worm need the ball-by-ball over tape. It appears once Base publishes this match, or when a provisional scrape includes deliveries — totals-only cards stay blank rather than showing zeros."
        />
      </div>
    );
  }
  const idx = Math.min(Number(inn) || 0, charts.length - 1);
  const chart = charts[idx];
  return (
    <section className={cn("flex min-w-0 flex-col gap-snug", className)} aria-label="Innings charts">
      {charts.length > 1 ? (
        <PillGroup
          sub
          layoutId="inn-chart"
          label="Innings"
          value={String(idx)}
          onChange={setInn}
          className="px-gutter"
          items={charts.map((c, i) => [String(i), c.team] as [string, string])}
        />
      ) : (
        <p className="label-cap px-gutter text-footnote text-muted-foreground">{chart.team}</p>
      )}
      <InningsChartsPanel chart={chart} />
    </section>
  );
}
