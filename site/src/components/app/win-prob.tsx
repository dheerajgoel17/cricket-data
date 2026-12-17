/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo } from "react";
import { motion, useReducedMotion } from "motion/react";
import { FORMATS } from "@cricket/engine/util.js";
import { matchIndexForFixture, winProbSeries } from "@cricket/engine/chase-state.js";
import { cn } from "@/lib/utils";
import { EASE } from "@/lib/motion";
import { EmptyState } from "./empty-state";
import { useData } from "@/lib/data";
import { useMatchColumns } from "@/hooks/useMatchColumns";

/**
 * Chase win-probability line from matches.json ov/fow/tg using the backtested RRR heuristic
 * (docs/WIN_PROB_BACKTEST.md). Honest empty when target or tape is missing (provisional).
 */
export function WinProbPlot({
  series,
  label,
  className,
}: {
  series: { over: number; p: number }[];
  label: string;
  className?: string;
}) {
  const calm = useReducedMotion();
  if (!series?.length) return null;
  const maxO = Math.max(...series.map((p) => p.over), 1);
  const x = (o: number) => (o / maxO) * 100;
  const y = (p: number) => 36 - p * 32;
  const d = series.map((pt, i) => `${i ? "L" : "M"}${x(pt.over).toFixed(2)},${y(pt.p).toFixed(2)}`).join(" ");
  const last = series[series.length - 1];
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
        <line x1="0" y1={y(0.5)} x2="100" y2={y(0.5)} stroke="currentColor" strokeOpacity="0.2" strokeWidth="0.5" vectorEffect="non-scaling-stroke" />
        <path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </motion.svg>
      <figcaption className="flex justify-between px-gutter text-caption text-muted-foreground">
        <span className="label-cap tabular-nums">Ov 1</span>
        <span className="label-cap tabular-nums">{Math.round(last.p * 100)}% chase</span>
        <span className="label-cap tabular-nums">Ov {last.over}</span>
      </figcaption>
    </figure>
  );
}

/** Fixture chase win-prob: second innings only, when Base published a target + over tape. */
export function FixtureWinProb({ fx, className }: { fx: any; className?: string }) {
  const { store } = useData();
  const ready = useMatchColumns(["ov", "fow"]);
  const model = useMemo(() => {
    if (!ready || !store?.M || !fx) return null;
    const m = matchIndexForFixture(store, fx);
    if (m < 0) return null;
    const M = store.M;
    const ov = M.ov?.[m]?.[1];
    const fow = M.fow?.[m]?.[1] || [];
    let tg = M.tg?.[m]?.[1];
    if (!(tg > 0) && M.inn?.[m]?.[0]) {
      // bat-first total + 1 when target column absent on older builds
      const runs = M.inn[m][0][1];
      if (Number.isFinite(runs)) tg = runs + 1;
    }
    const fmt = FORMATS[M.f[m]] || fx.fmt || "T20";
    const series = winProbSeries({ ov, fow, tg, fmt, bpo: M.o?.[m] ? 6 : 6 });
    if (!series.length) return null;
    const teamIx = M.inn[m]?.[1]?.[0];
    const team = teamIx >= 0 ? store.teamName?.(teamIx, true) || "Chase" : "Chase";
    return { series, team, fmt };
  }, [store, fx, ready]);

  if (!store?.M || !ready) return null;
  if (!model) {
    return (
      <div className={className}>
        <EmptyState
          title="Chase win probability not available"
          body="Needs a published chase target and over tape. Provisional totals-only cards and first innings stay blank rather than inventing a line."
        />
      </div>
    );
  }
  return (
    <section className={cn("flex min-w-0 flex-col gap-snug", className)} aria-label="Chase win probability">
      <p className="label-cap px-gutter text-footnote text-muted-foreground">
        Win probability · {model.team} chase · RRR model (backtested)
      </p>
      <WinProbPlot series={model.series} label={`${model.team} chase win probability`} />
      <p className="px-gutter text-caption text-muted-foreground">
        Estimated from required rate vs a format-typical chase rate. Not a book price. See docs/WIN_PROB_BACKTEST.md.
      </p>
    </section>
  );
}
