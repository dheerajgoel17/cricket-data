import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type EmptyArt = "rows" | "match" | "chart" | "search";

const LINE = "fill-foreground/15", FAINT = "fill-foreground/8";

/** What goes on the front card: the shape of the thing that will be listed here, with one green mark. */
const FRONT: Record<EmptyArt, ReactNode> = {
  rows: (
    <>
      <circle cx="52" cy="58" r="10" className={LINE} />
      <rect x="70" y="49" width="46" height="6" rx="3" className={LINE} />
      <rect x="70" y="61" width="28" height="5" rx="2.5" className={FAINT} />
      {[8, 14, 6, 20, 11].map((h, i) => <rect key={i} x={140 + i * 9} y={70 - h} width="5" height={h} rx="1.5" className={i === 3 ? "fill-primary" : LINE} />)}
    </>
  ),
  match: (
    <>
      <circle cx="50" cy="49" r="7" className={LINE} />
      <circle cx="50" cy="68" r="7" className={FAINT} />
      <rect x="64" y="46" width="52" height="6" rx="3" className={LINE} />
      <rect x="64" y="65" width="40" height="6" rx="3" className={FAINT} />
      <rect x="156" y="46" width="24" height="6" rx="3" className={LINE} />
      <circle cx="177" cy="68" r="3.5" className="fill-primary" />
    </>
  ),
  chart: (
    <>
      {[14, 24, 10, 30, 20, 16, 34, 22].map((h, i) => <rect key={i} x={45 + i * 17} y={76 - h} width="10" height={h} rx="2" className={i === 6 ? "fill-primary" : i % 2 ? FAINT : LINE} />)}
      <path d="M40 57H180" className="stroke-foreground/25" strokeDasharray="3 4" />
    </>
  ),
  search: (
    <>
      <circle cx="54" cy="57" r="8" className="stroke-primary" strokeWidth="2.5" fill="none" />
      <path d="M60 63l6 6" className="stroke-primary" strokeWidth="2.5" strokeLinecap="round" />
      <rect x="78" y="54" width="68" height="6" rx="3" className={LINE} />
    </>
  ),
};

/** Three stacked cards, the front one a ghost of a real row, so the space says what belongs in it. Decoration only. */
function Ghost({ art }: { art: EmptyArt }) {
  return (
    <svg viewBox="0 0 220 96" fill="none" aria-hidden data-art={art} className="h-24 w-55 max-w-full">
      <rect x="44.5" y="6.5" width="131" height="40" rx="10" className="fill-card stroke-foreground/5" />
      <rect x="34.5" y="18.5" width="151" height="44" rx="11" className="fill-card stroke-foreground/8" />
      <rect x="24.5" y="32.5" width="171" height="51" rx="12" className="fill-secondary stroke-foreground/15" />
      {FRONT[art]}
    </svg>
  );
}

/**
 * Empty section / page: a ghost of what belongs here, a short title, one supporting line and, where there is a way on, one button.
 * Centred on the page's own background, no box. `compact` (a named section under a heading) is the words alone in a dashed slot.
 */
export function EmptyState({
  art = "rows",
  title,
  body,
  action,
  compact,
  className,
  titleAs = "p",
}: {
  /** The shape drawn above the title: rows of lines, a match, a chart, or a search. */
  art?: EmptyArt;
  title: ReactNode;
  body?: ReactNode;
  /** The way out: change the day, clear the filters, try again. One button. */
  action?: ReactNode;
  /** No drawing and tighter padding, for a named section under a heading. */
  compact?: boolean;
  className?: string;
  /** A route-level empty state is the page's heading; section-level ones stay a paragraph. */
  titleAs?: "p" | "h1" | "h2";
}) {
  const Title = titleAs;
  return (
    <div
      role="status"
      className={cn("flex w-full flex-col items-center gap-stack text-center", compact ? "rounded-2xl border border-dashed border-border px-inset py-section" : "px-gutter py-group", className)}
    >
      {compact ? null : <Ghost art={art} />}
      <div className="grid min-w-0 max-w-sm gap-tight">
        <Title className={cn("text-balance text-foreground", compact ? "text-body font-label" : "text-title font-emphasis")}>{title}</Title>
        {body ? <p className="text-pretty text-callout text-muted-foreground">{body}</p> : null}
      </div>
      {action}
    </div>
  );
}
