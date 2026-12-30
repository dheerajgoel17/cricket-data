/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState, type PointerEvent } from "react";
import { motion, useReducedMotion } from "motion/react";
import { curveAt, hitRateCurve } from "@cricket/engine/windows.js";
import { MIN_TONE_GAMES, rateText } from "@cricket/engine/props-view.js";
import { pc } from "@/lib/format";
import { cn } from "@/lib/utils";
import { EASE } from "@/lib/motion";

type Pt = { line: number; hits: number; played: number; p: number | null };

/**
 * Hit rate across lines from the same ChartBars entries (engine `hitRateCurve`).
 * Exact rates at half-lines; no smoothing. Y is always 0–100%. Tap / click picks a line.
 * Player + ResultView; app twin `mobile/src/ui/hit-rate-curve.tsx`.
 */
export function HitRateCurve({ entries, n = 0, line, side, onPick, label, className }: {
  entries: any[]; n?: number; line: number; side: string; onPick?: (line: number) => void; label?: string; className?: string;
}) {
  const calm = useReducedMotion();
  const points = useMemo(() => hitRateCurve(entries, n, side, { focus: line }).filter((p: Pt) => p.p != null) as Pt[], [entries, n, side, line]);
  const [hover, setHover] = useState<Pt | null>(null);
  if (points.length < 2) return null;
  const lo = points[0].line, hi = points[points.length - 1].line;
  const x = (v: number) => (hi === lo ? 50 : ((v - lo) / (hi - lo)) * 100);
  const y = (p: number) => 36 - p * 32;
  const shown = hover ?? points.find((p) => Math.abs(p.line - line) < 1e-9) ?? curveAt(points, 0.5);
  const title = label || "Hit rate by line";
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(p.line).toFixed(2)},${y(p.p as number).toFixed(2)}`).join(" ");
  const area = `${d} L${x(hi).toFixed(2)},40 L${x(lo).toFixed(2)},40 Z`;
  const read = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width) setHover(curveAt(points, (e.clientX - r.left) / r.width));
  };
  const pick = () => { if (shown) onPick?.(shown.line); };
  return (
    <figure className={cn("flex min-w-0 flex-col gap-snug", className)} aria-label={title}>
      <p className="label-cap text-footnote text-muted-foreground">{title}</p>
      <div className="relative touch-pan-y select-none" onPointerMove={read} onPointerDown={read} onPointerLeave={() => setHover(null)} onPointerUp={(e) => { if (e.pointerType !== "mouse") { pick(); setHover(null); } }} onClick={pick} onPointerCancel={() => setHover(null)}>
        <motion.svg
          viewBox="0 0 100 40"
          preserveAspectRatio="none"
          className="block h-28 w-full text-primary"
          role="img"
          aria-label={`${title}: ${side} ${shown?.line ?? line} ${shown?.p == null ? "none" : shown.played < MIN_TONE_GAMES ? rateText(shown.p, shown.played) : pc(shown.p)}`}
          initial={calm ? false : { clipPath: "inset(0 100% 0 0)" }}
          animate={{ clipPath: "inset(0 0% 0 0)" }}
          transition={{ duration: 0.7, ease: EASE }}
        >
          <line x1="0" x2="100" y1={y(0.5)} y2={y(0.5)} stroke="currentColor" strokeOpacity="0.12" vectorEffect="non-scaling-stroke" />
          <path d={area} fill="currentColor" fillOpacity="0.14" />
          <path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          {shown ? (
            <g className="text-foreground">
              <line x1={x(shown.line)} x2={x(shown.line)} y1="0" y2="40" stroke="currentColor" strokeOpacity="0.4" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
              <circle cx={x(shown.line)} cy={y(shown.p as number)} r="1.8" fill="var(--background)" stroke="var(--primary)" strokeWidth="0.7" />
            </g>
          ) : null}
        </motion.svg>
      </div>
      <figcaption className="flex justify-between text-caption tabular-nums text-muted-foreground">
        <span className="label-cap">{lo}</span>
        <span className="label-cap">{shown ? `${side === "under" ? "U" : "O"} ${shown.line} · ${shown.played < MIN_TONE_GAMES ? rateText(shown.p, shown.played) : pc(shown.p)}` : "—"}</span>
        <span className="label-cap">{hi}</span>
      </figcaption>
    </figure>
  );
}
