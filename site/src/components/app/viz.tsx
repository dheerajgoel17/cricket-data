import { cn } from "@/lib/utils";
import { rateClass } from "@/lib/heat";
import { pc } from "@/lib/format";
import { motion } from "motion/react";
import { howOutSlices, toneVar, UNKNOWN_KIND } from "@cricket/engine/how-out.js";

type Slice = { key: string; n: number; color: string };
type MixProfile = { n: number; unknown?: number; buckets: { key: string; n: number }[] };

/** Donut of mixed outcomes (cleared / missed / push / not counted). Skip when fewer than three slices would show — a two-way split is the gauge. */
export function OutcomeDonut({ slices, center, caption }: { slices: Slice[]; center: string; caption: string }) {
  const live = slices.filter((s) => s.n > 0);
  if (live.length < 3) return null;
  const total = live.reduce((t, s) => t + s.n, 0);
  const r = 18, c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div className="grid shrink-0 justify-items-center gap-hair">
      <svg viewBox="0 0 48 48" className="size-20" role="img" aria-label={`${caption} ${center}`}>
        <circle cx="24" cy="24" r={r} fill="none" stroke="var(--border)" strokeWidth="4" />
        {live.map((s) => {
          const frac = s.n / total, dash = frac * c, gap = c - dash, rot = acc * 360 - 90;
          acc += frac;
          return <motion.circle key={s.key} cx="24" cy="24" r={r} fill="none" stroke={s.color} strokeWidth="4" initial={{ strokeDasharray: `0 ${c}` }} animate={{ strokeDasharray: `${dash} ${gap}` }} transition={{ duration: 0.7, delay: 0.2 }} transform={`rotate(${rot} 24 24)`} />;
        })}
        <text x="24" y="28" textAnchor="middle" fontSize="11" fontWeight="700" fill="currentColor">{center}</text>
      </svg>
      <span className="text-caption text-muted-foreground">{caption}</span>
    </div>
  );
}

/** What each colour of a mix stands for: name, count, share. */
function KindKey({ slices, className }: { slices: Slice[]; className?: string }) {
  const total = slices.reduce((t, s) => t + s.n, 0) || 1;
  return (
    <ul className={cn("grid min-w-0 gap-x-section gap-y-tight", className)}>
      {slices.map((s) => (
        <li key={s.key} className="flex min-w-0 items-center gap-snug text-footnote">
          <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: s.color }} />
          <span className="min-w-0 flex-1 truncate text-muted-foreground first-letter:uppercase">{s.key}</span>
          <b className="font-condensed text-callout tabular-nums">{s.n}</b>
          <span className="w-8 text-right font-condensed tabular-nums text-muted-foreground">{Math.round((s.n / total) * 100)}%</span>
        </li>
      ))}
    </ul>
  );
}

function KindBars({ slices, caption }: { slices: Slice[]; caption: string }) {
  const total = slices.reduce((t, s) => t + s.n, 0) || 1;
  return (
    <div className="grid min-w-[7.5rem] shrink-0 gap-hair">
      <div className="flex h-2 overflow-hidden rounded-full bg-border" role="img" aria-label={caption}>
        {slices.map((s) => (
          <span key={s.key} className="h-full" style={{ width: `${(s.n / total) * 100}%`, background: s.color }} />
        ))}
      </div>
      <ul className="grid gap-hair">
        {slices.map((s) => (
          <li key={s.key} className="flex items-center justify-between gap-snug text-caption">
            <span className="truncate text-muted-foreground">{s.key}</span>
            <b className="font-condensed tabular-nums">{s.n}</b>
          </li>
        ))}
      </ul>
      <span className="text-caption text-muted-foreground">{caption}</span>
    </div>
  );
}

/**
 * Batter how-out (or bowler-credited kinds): donut with every kind named beside it when three or more slices, bars otherwise.
 * All-unknown (provisional k=-1) reads "not recorded", never guessed zeros.
 */
export function DismissalMix({ profile, caption }: { profile: MixProfile | null | undefined; caption: string }) {
  if (!profile?.n) return null;
  const slices = howOutSlices(profile).map((s: { key: string; n: number; tone: string }) => ({ key: s.key, n: s.n, color: toneVar(s.tone) }));
  if (!slices.length) return null;
  if (slices.length === 1 && slices[0].key === UNKNOWN_KIND) {
    return (
      <div className="grid shrink-0 justify-items-center gap-hair" role="status">
        <span className="text-callout text-muted-foreground">{UNKNOWN_KIND}</span>
        <span className="text-caption text-muted-foreground">{caption}</span>
      </div>
    );
  }
  const total = slices.reduce((t: number, s: { n: number }) => t + s.n, 0);
  if (slices.length >= 3) return (
    <div className="flex items-center gap-section">
      <OutcomeDonut slices={slices} center={String(total)} caption={caption} />
      <KindKey slices={slices} className={cn("flex-1", slices.length > 3 && "sm:grid-cols-2")} />
    </div>
  );
  return <KindBars slices={slices} caption={caption} />;
}

/** One-dimensional heat strip: each cell is a split's hit rate. Only used when there are enough rows to scan. */
export function RateHeatStrip({ rows, title }: { rows: { label: string; pOver: number | null; n: number }[]; title: string }) {
  if (rows.length < 5) return null;
  return (
    <div className="flex flex-col gap-snug" aria-label={title}>
      <p className="label-cap text-footnote text-muted-foreground">{title}</p>
      <div className="flex gap-hair overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {rows.map((r, ri) => (
          <span key={`${r.label}-${ri}`} title={`${r.label} ${r.pOver == null ? "–" : pc(r.pOver)} · ${r.n}`}
            className={cn("grid h-10 min-w-10 shrink-0 place-items-center rounded-md text-caption font-label tabular-nums", rateClass(r.pOver))}>
            {r.pOver == null ? "–" : `${Math.round(r.pOver * 100)}`}
          </span>
        ))}
      </div>
    </div>
  );
}
