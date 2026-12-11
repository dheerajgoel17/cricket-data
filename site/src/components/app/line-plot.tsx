import { useId, type PointerEvent } from "react";
import { motion, useReducedMotion } from "motion/react";
import { areaPath, heldAt, monotonePath, snapTime, unionTimes } from "@cricket/engine/smooth-line.js";
import { cn } from "@/lib/utils";
import { EASE } from "@/lib/motion";

export type PlotSeries = { id: string; className: string; points: { t: number; y: number }[] };
/** A horizontal rail: bare number (line only) or `{ v, label }` for left/right captions. */
export type PlotRail = number | { v: number; label?: string };

const railOf = (r: PlotRail) => (typeof r === "number" ? { v: r, label: undefined as string | undefined } : r);

/**
 * The one line chart (twin of the app's `LinePlot`): a smooth line with a gradient fill under it, faint rails at the values given (optional left/right captions), revealed left to right; touch or hover reads a
 * logged moment (the cursor snaps to the nearest point, a ringed dot on each line). The figures are the caller's: `onAt` gives the moment, null when let go.
 * Every point is a value that was really there (held until the next); the curve between them never overshoots (engine `smooth-line.js`). `className` on a series sets its colour.
 */
export function LinePlot({ series, rails, at, onAt, label, className }: { series: PlotSeries[]; rails: PlotRail[]; at: number | null; onAt: (t: number | null) => void; label: string; className?: string }) {
  const calm = useReducedMotion();
  const uid = useId();
  const all = series.flatMap((s) => s.points);
  if (!all.length) return null;
  const marks = rails.map(railOf);
  const times: number[] = unionTimes(series.map((s) => s.points));
  const t0 = times[0], t1 = times[times.length - 1];
  const ys = [...all.map((p) => p.y), ...marks.map((r) => r.v)];
  const lo = Math.min(...ys), hi = Math.max(...ys);
  const span = hi - lo || Math.max(Math.abs(hi) * 0.04, 0.02);
  const x = (t: number) => (t1 === t0 ? 0 : ((t - t0) / (t1 - t0)) * 100);
  const y = (v: number) => 37 - ((v - lo) / span) * 34;
  const read = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width) onAt(snapTime(times, t0 + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (t1 - t0)));
  };
  return (
    <div className={className}>
      <div className="relative touch-pan-y select-none" onPointerMove={read} onPointerDown={read} onPointerLeave={() => onAt(null)} onPointerUp={(e) => e.pointerType !== "mouse" && onAt(null)} onPointerCancel={() => onAt(null)}>
        <motion.svg key={`${all.length}:${t1}:${series.map((s) => `${s.id}=${s.points.at(-1)?.y}`).join()}`} viewBox="0 0 100 40" preserveAspectRatio="none" className="block h-30 w-full" role="img" aria-label={label}
          initial={calm ? false : { clipPath: "inset(0 100% 0 0)" }} animate={{ clipPath: "inset(0 0% 0 0)" }} transition={{ duration: 0.7, ease: EASE }}>
          {marks.map((r, i) => <line key={i} x1="0" x2="100" y1={y(r.v)} y2={y(r.v)} stroke="currentColor" strokeOpacity="0.12" vectorEffect="non-scaling-stroke" />)}
          {series.map((s) => {
            // held values on the shared times; a lone point is drawn across the whole width
            const ts = times.length === 1 ? [t0, t0] : times, xs = times.length === 1 ? [0, 100] : times.map(x);
            const line = monotonePath(xs, ts.map((t) => y(heldAt(s.points, t))));
            return (
              <g key={s.id} className={s.className}>
                <linearGradient id={`${uid}${s.id}`} className={s.className} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="currentColor" stopOpacity={series.length > 1 ? 0.16 : 0.28} />
                  <stop offset="1" stopColor="currentColor" stopOpacity="0" />
                </linearGradient>
                <path d={areaPath(line, xs[0], xs[xs.length - 1], 40)} fill={`url(#${uid}${s.id})`} />
                <path d={line} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              </g>
            );
          })}
        </motion.svg>
        {marks.map((r, i) => r.label != null && r.label !== "" ? (
          <div key={i} aria-hidden className="pointer-events-none absolute inset-x-0 flex justify-between px-gutter" style={{ top: `${(y(r.v) / 40) * 100}%`, transform: "translateY(-50%)" }}>
            <span className="label-cap text-caption tabular-nums text-muted-foreground">{r.label}</span>
            <span className="label-cap text-caption tabular-nums text-muted-foreground">{r.label}</span>
          </div>
        ) : null)}
        {at != null ? (
          <div aria-hidden className="pointer-events-none absolute inset-y-0" style={{ left: `${x(at)}%` }}>
            <span className="absolute inset-y-0 border-l border-dashed border-foreground/40" />
            {series.map((s) => <span key={s.id} className={cn("absolute -ml-[5px] -mt-[5px] size-2.5 rounded-full border-2 border-current bg-background", s.className)} style={{ top: `${(y(heldAt(s.points, at)) / 40) * 100}%` }} />)}
          </div>
        ) : null}
      </div>
    </div>
  );
}
