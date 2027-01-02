import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { odds } from "@/lib/format";
import { cn } from "@/lib/utils";
import { BookBadge } from "./book-badge";

/** One figure in the player's stat strip. With `to` or `onClick` the whole cell is the control. */
export function StatCell({ label, value, sub, to, name }: { label: string; value: ReactNode; sub?: ReactNode; to?: string; name?: string }) {
  const body = (
    <>
      <span className="label-cap text-caption text-muted-foreground">{label}</span>
      <b className="num-cond min-w-0 truncate text-body font-emphasis">{value}</b>
      {sub ? <span className="min-w-0 text-footnote">{sub}</span> : null}
    </>
  );
  const box = "grid min-w-0 content-start justify-items-start gap-hair text-left";
  return to ? <Link to={to} aria-label={name} className={cn(box, "rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring")}>{body}</Link> : <div className={box}>{body}</div>;
}

/** Cleared out of played on the chart, as a ring; the button under it opens the matchups. */
export function HitRing({ hits, played, tone, onOpen }: { hits: number; played: number; tone: string; onOpen: () => void }) {
  const arc = played ? hits / played : 0;
  return (
    <button type="button" onClick={onOpen} className="grid shrink-0 justify-items-center gap-hair rounded-2xl border border-hairline bg-card px-snug py-snug outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <span className="relative grid size-14 place-items-center">
        <svg viewBox="0 0 48 48" className="absolute inset-0 -rotate-90" aria-hidden>
          <circle cx="24" cy="24" r="20" fill="none" stroke="var(--border)" strokeWidth="4" />
          <circle cx="24" cy="24" r="20" fill="none" stroke={tone} strokeWidth="4" strokeDasharray={`${(125.66 * arc).toFixed(1)} 126`} />
        </svg>
        <span className="num-cond text-callout font-emphasis">{hits}/{played}</span>
      </span>
      <span className="text-footnote text-muted-foreground">Matchup ›</span>
    </button>
  );
}

export type PriceRow = { source: string; line: number; over: number | null; under: number | null };
const FIRST = 4;

/** Every book's price, one row each, the line on the chart first. A row puts its line on the chart. */
export function PriceList({ rows, line, onPick }: { rows: PriceRow[]; line: number; onPick: (line: number) => void }) {
  const [all, setAll] = useState(false);
  const sorted = [...rows].sort((a, b) => Number(b.line === line) - Number(a.line === line) || a.line - b.line);
  const cols = "grid grid-cols-[minmax(0,1fr)_3.5rem_3.5rem_3.5rem] items-center gap-snug px-snug";
  return (
    <section aria-label="Book prices" className="flex min-w-0 flex-col">
      <div className={cn(cols, "label-cap py-tight text-caption text-muted-foreground")}><span>Book</span><span>Line</span><span>Over</span><span>Under</span></div>
      {(all ? sorted : sorted.slice(0, FIRST)).map((r) => (
        <button key={`${r.source}-${r.line}`} type="button" aria-pressed={r.line === line} onClick={() => onPick(r.line)}
          className={cn(cols, "num-cond min-h-row border-t border-hairline text-left text-body outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset", r.line === line && "bg-secondary/40")}>
          <span className="min-w-0 truncate"><BookBadge source={r.source} /></span><span className="font-emphasis">{r.line}</span><span>{odds(r.over)}</span><span>{odds(r.under)}</span>
        </button>
      ))}
      {sorted.length > FIRST ? <Button variant="link" className="h-auto self-start px-snug py-snug text-footnote" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Fewer" : `All ${sorted.length} prices`}</Button> : null}
    </section>
  );
}
