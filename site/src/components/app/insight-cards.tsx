import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** The cards of the team and ground pages: a quiet title, one figure that answers it, then the picture behind the figure. `to` is a full-width foot link ("All results"), as on the fixture card. */
export function InsightCard({ title, aside, value, unit, note, to, toLabel, className, children }: {
  title: string; aside?: ReactNode; value?: ReactNode; unit?: ReactNode; note?: ReactNode; to?: string; toLabel?: string; className?: string; children?: ReactNode;
}) {
  return (
    <Card role="region" aria-label={title} className={cn("min-w-0 gap-0 overflow-hidden py-0 shadow-none", className)}>
      <div className="flex min-w-0 flex-1 flex-col gap-snug p-inset">
        <header className="flex min-w-0 items-baseline justify-between gap-snug">
          <h2 className="min-w-0 truncate text-callout font-label">{title}</h2>
          {aside ? <span className="shrink-0 text-footnote tabular-nums text-muted-foreground">{aside}</span> : null}
        </header>
        {value != null ? (
          <p className="flex min-w-0 items-baseline gap-tight"><b className="num-cond text-stat font-emphasis leading-none">{value}</b>{unit ? <span className="min-w-0 truncate text-callout text-muted-foreground">{unit}</span> : null}</p>
        ) : null}
        {children}
        {note ? <p className="text-footnote text-muted-foreground">{note}</p> : null}
      </div>
      {to ? <Link to={to} className="flex min-h-control items-center justify-between border-t border-hairline px-inset py-snug text-callout font-label text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">{toLabel}<ChevronRightIcon className="size-4" aria-hidden /></Link> : null}
    </Card>
  );
}

const whole = (n: number) => `${Math.round(n)}%`;

/** Two shares of one whole (batting first against chasing): a figure at each end over one split bar. The larger share is the green one. */
export function SplitBar({ a, b }: { a: { label: string; pct: number; sub?: string }; b: { label: string; pct: number; sub?: string } }) {
  const up = a.pct >= b.pct;
  const end = (s: typeof a, lead: boolean, right?: boolean) => (
    <div className={cn("grid min-w-0 gap-hair", right && "justify-items-end text-right")}>
      <span className="text-footnote text-muted-foreground">{s.label}</span>
      <b className={cn("num-cond text-stat font-emphasis leading-none", lead && "text-primary")}>{whole(s.pct)}</b>
      {s.sub ? <span className="text-footnote tabular-nums text-muted-foreground">{s.sub}</span> : null}
    </div>
  );
  return (
    <div className="grid gap-snug">
      <div className="flex items-start justify-between gap-snug">{end(a, up)}{end(b, !up, true)}</div>
      <div aria-hidden className="flex h-2 gap-0.5 overflow-hidden rounded-full">
        <span className={up ? "bg-primary" : "bg-foreground/30"} style={{ width: `${a.pct}%` }} />
        <span className={cn("flex-1", up ? "bg-foreground/30" : "bg-primary")} />
      </div>
    </div>
  );
}

/** A usual range on a shared scale (8 matches in 10 fall inside the track) with a mark at the average. Rows with the same `max` line up, so a second innings reads against a first. */
export function RangeRow({ label, low, high, avg, max }: { label: string; low: number; high: number; avg: number; max: number }) {
  const at = (n: number) => `${Math.min(100, Math.max(0, (n / max) * 100))}%`;
  return (
    <div className="grid gap-tight" role="img" aria-label={`${label}: average ${Math.round(avg)}, usually ${Math.round(low)} to ${Math.round(high)}`}>
      <div className="flex items-baseline justify-between gap-snug">
        <span className="text-callout text-muted-foreground">{label}</span>
        <b className="num-cond text-metric font-emphasis leading-none">{Math.round(avg)}</b>
      </div>
      <div className="relative h-2 rounded-full bg-foreground/8">
        <span className="absolute inset-y-0 rounded-full bg-primary/45" style={{ left: at(low), right: `calc(100% - ${at(high)})` }} />
        <span className="absolute -inset-y-0.5 w-0.5 -translate-x-1/2 rounded-full bg-foreground" style={{ left: at(avg) }} />
      </div>
      <div className="relative h-4 text-caption tabular-nums text-muted-foreground">
        <span className="absolute -translate-x-1/2" style={{ left: at(low) }}>{Math.round(low)}</span>
        <span className="absolute -translate-x-1/2" style={{ left: at(high) }}>{Math.round(high)}</span>
      </div>
    </div>
  );
}

/** Label and figure rows inside an `InsightCard`. */
export const FactRows = ({ rows }: { rows: [string, ReactNode][] }) => (
  <dl className="-mb-snug">
    {rows.map(([k, v]) => (
      <div key={k} className="flex items-baseline justify-between gap-snug border-t border-hairline py-snug first:border-t-0 first:pt-0">
        <dt className="shrink-0 text-callout text-muted-foreground">{k}</dt>
        <dd className="num-cond min-w-0 text-right text-metric font-label leading-none">{v}</dd>
      </div>
    ))}
  </dl>
);

/** Separate rates one under the other (won batting first, won chasing): each has its own bar out of 100%, the best one green. */
export function RateRows({ rows }: { rows: { label: string; pct: number | null; sub: string }[] }) {
  const best = Math.max(...rows.map((r) => r.pct ?? -1));
  return (
    <ul className="grid gap-stack">
      {rows.map((r) => (
        <li key={r.label} className="grid gap-tight">
          <div className="flex items-baseline justify-between gap-snug">
            <span className="min-w-0 truncate text-callout">{r.label} <span className="text-footnote tabular-nums text-muted-foreground">{r.sub}</span></span>
            <b className={cn("num-cond text-metric font-emphasis leading-none", r.pct != null && r.pct === best && "text-primary")}>{r.pct == null ? "—" : whole(r.pct)}</b>
          </div>
          <div aria-hidden className="h-2 overflow-hidden rounded-full bg-foreground/8"><span className={cn("block h-full rounded-full", r.pct === best ? "bg-primary" : "bg-foreground/40")} style={{ width: `${r.pct ?? 0}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

/** A short ranking: face, name and one quiet line, the figure, and a bar against the leader under each row. */
export function RankRows({ rows }: { rows: { key: string | number; to: string; media: ReactNode; title: ReactNode; sub?: ReactNode; value: number }[] }) {
  const top = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ol className="-mx-inset -mb-snug">
      {rows.map((r, i) => (
        <li key={r.key}>
          <Link to={r.to} className="flex items-center gap-snug px-inset py-snug outline-none transition-colors hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:bg-accent">
            {r.media}
            <span className="grid min-w-0 flex-1 gap-tight">
              <span className="flex min-w-0 items-baseline justify-between gap-snug">
                <span className="min-w-0 truncate text-body font-label">{r.title}{r.sub ? <span className="ml-tight text-footnote font-copy tabular-nums text-muted-foreground">{r.sub}</span> : null}</span>
                <b className={cn("num-cond text-metric font-emphasis leading-none", i === 0 && "text-primary")}>{r.value}</b>
              </span>
              <span aria-hidden className="h-1 overflow-hidden rounded-full bg-foreground/8"><span className={cn("block h-full rounded-full", i === 0 ? "bg-primary" : "bg-foreground/40")} style={{ width: `${(r.value / top) * 100}%` }} /></span>
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

/** Runs in each phase of an innings, one group per phase with a bar per row (1st innings, 2nd innings, this match), all on one scale. A phase with no over tape is a dash, never zero. */
export function PhaseBars({ cols, rows }: { cols: string[]; rows: { label: string; values: (number | null)[] }[] }) {
  const max = Math.max(...rows.flatMap((r) => r.values.map((v) => v ?? 0)), 1);
  return (
    <div className="grid gap-stack">
      {cols.map((c, k) => (
        <div key={c} className="grid gap-tight" role="group" aria-label={c}>
          <span className="text-callout font-label">{c}</span>
          {rows.map((r, i) => (
            <div key={r.label} className="grid grid-cols-[6.5rem_minmax(0,1fr)_2.25rem] items-center gap-snug">
              <span className="truncate text-footnote text-muted-foreground">{r.label}</span>
              <span aria-hidden className="h-2 overflow-hidden rounded-full bg-foreground/8"><span className={cn("block h-full rounded-full", i % 2 ? "bg-foreground/40" : "bg-primary")} style={{ width: `${((r.values[k] ?? 0) / max) * 100}%` }} /></span>
              <b className="num-cond text-right text-body font-label">{r.values[k] == null ? "—" : Math.round(r.values[k]!)}</b>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
