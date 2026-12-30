import { useState, type ReactNode } from "react";
import { figureNote, rateText } from "@cricket/engine/props-view.js";
import { rateTone } from "@/lib/rate-tone";
import { cn } from "@/lib/utils";

const BAR: Record<string, string> = { hit: "bg-primary", miss: "bg-miss", push: "bg-amber", dnp: "bg-dnp/50", void: "bg-dnp/50", na: "bg-dnp/50" };

/** Always this many bar slots so short L-histories do not look chunkier than full L10. */
export const MINI_BARS_SLOTS = 10;

/** Shared scan-row bars / status slot (PropLines compact + fancy OverviewRow). */
export const MINI_BARS_SLOT = "h-9 w-[72px] shrink-0 sm:w-[104px]";

/** Fixed figure column so each row's own `auto` track does not shift MiniBars (Home mixed list). Rows with no figure keep it with `SCAN_FIGURE_GAP`. */
export const SCAN_FIGURE_COL = "grid w-12 shrink-0 justify-items-center gap-hair whitespace-nowrap";
export const SCAN_FIGURE_GAP = "w-12 shrink-0";

/** Scan row grid: avatar · copy · hit rate · MiniBars — same tracks on props and fancy. */
export const SCAN_ROW_GRID = "grid min-h-row w-full grid-cols-[var(--control)_minmax(0,1fr)_auto_auto] items-center gap-snug px-gutter py-snug";

/** Last-games bars against a dashed line (green hit, red miss, amber push, grey DNP). `last` is oldest to newest; `max` is the bar-height scale. */
export function MiniBars({ last, line, max, className }: { last: { v: number | null; s: string }[]; line: number; max?: number; className?: string }) {
  const shown = last.slice(-MINI_BARS_SLOTS);
  const pad = Math.max(0, MINI_BARS_SLOTS - shown.length);
  const top = max ?? Math.max(line * 1.5, ...shown.map((x) => x.v ?? 0), 1);
  return (
    <div className={cn("relative flex items-end gap-[2px] sm:gap-[3px]", MINI_BARS_SLOT, className)} role="img" aria-label={`Last ${last.length}: ${last.map((x) => x.v ?? "DNP").join(", ")} against a line of ${line}`}>
      {Array.from({ length: pad }, (_, i) => <span key={`pad-${i}`} className="flex-1" aria-hidden />)}
      {shown.map((x, i) => <span key={i} className={cn("flex-1 rounded-[2px]", BAR[x.s] || "bg-dnp/50")} style={{ height: `${Math.max(x.v == null ? 8 : (x.v / top) * 100, 8)}%` }} />)}
      <span aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-dashed border-foreground/40" style={{ bottom: `${Math.min(100, (line / top) * 100)}%` }} />
    </div>
  );
}

/** Placeholder that keeps the MiniBars column width (Not in XI / VOID). */
export function MiniBarsSlot({ children, className }: { children?: ReactNode; className?: string }) {
  return <span className={cn("grid place-items-center text-center", MINI_BARS_SLOT, className)}>{children}</span>;
}

/**
 * The phone scan row's figure, shared by prop and fancy rows: the hit rate on the side the row shows, over the window named by `label`, with the model edge under it.
 * Under `MIN_EDGE_GAMES` no edge is worked out, so the games held are said instead (`rateText` writes the thinnest samples as a count). `out` leaves the edge off (another line of the market leads).
 */
export function ScanFigure({ label, p, n, edge, out }: { label: string; p: number | null; n: number; edge: number | null | undefined; out?: boolean }) {
  const note = figureNote(p, n, edge, out);
  return (
    <span className={SCAN_FIGURE_COL}>
      <span className="label-cap text-caption text-muted-foreground">{label}</span>
      <span className={cn("font-condensed text-title font-emphasis leading-none tabular-nums", rateTone(p, n))}>{rateText(p, n)}</span>
      {note ? <span className={cn("font-condensed text-caption tabular-nums", note.band === "good" ? "text-primary" : note.band === "bad" ? "text-miss" : "text-muted-foreground")}>{note.text}</span> : null}
    </span>
  );
}

export type BarLabel = { date: string; text: string };

/**
 * One bar per recent match (oldest left) against the chosen line: green over, red under, amber push. The bars fill the width, and with up to `LABELLED` matches each has its date and
 * opponent under it (more than that would not fit: then the first and last dates only). Plain height bars (no Motion scaleY — that left the oldest bar invisible on phone Chrome).
 */
export const LABELLED = 14;
export function ValueBars({ values, line, labels }: { values: number[]; line: number; labels?: BarLabel[] }) {
  const top = Math.max(line * 1.25, ...values, 1);
  const each = !!labels && labels.length === values.length && values.length <= LABELLED;
  const [pick, setPick] = useState<number | null>(null); // with more bars than fit labels, a tap (or hover) on a bar says which match it is
  const picked = !each && pick != null && labels?.[pick] ? { l: labels[pick], v: values[pick] } : null;
  return (
    <div className="flex flex-col gap-tight" role="img" aria-label={`Last ${values.length} matches: ${values.join(", ")}; line ${line}`}>
      <div className="relative flex h-28 items-end gap-tight">
        {values.map((v, i) => (
          <span key={`${i}-${v}`} onClick={() => setPick(i)} onMouseEnter={() => setPick(i)} title={labels?.[i] ? `${labels[i].date} ${labels[i].text}: ${v}` : String(v)} className={cn("min-w-0 flex-1 rounded-[3px]", v > line ? "bg-primary" : v < line ? "bg-miss" : "bg-amber")}
            style={{ height: `${Math.max((v / top) * 100, 4)}%` }} />
        ))}
        <span aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-dashed border-foreground/50" style={{ bottom: `${Math.min(100, (line / top) * 100)}%` }}>
          <span className="absolute -top-2.5 right-0 rounded bg-background/80 px-1 text-caption font-label tabular-nums text-muted-foreground">{line}</span>
        </span>
      </div>
      {each ? (
        <div className="flex gap-tight text-center text-caption leading-tight text-muted-foreground">
          {labels!.map((l, i) => <span key={i} className="grid min-w-0 flex-1"><span className="truncate tabular-nums">{values[i]}</span><span className="truncate">{l.text}</span><span className="truncate tabular-nums">{l.date}</span></span>)}
        </div>
      ) : (
        picked ? <div className="flex justify-between gap-snug text-footnote"><span className="min-w-0 truncate font-label">{picked.l.text}</span><span className="shrink-0 tabular-nums text-muted-foreground">{picked.l.date} · <b className={cn("font-label", picked.v > line ? "text-primary" : picked.v < line ? "text-miss" : "text-foreground")}>{picked.v}</b></span></div>
        : <div className="flex justify-between text-caption text-muted-foreground"><span>{labels?.[0] ? `Oldest · ${labels[0].date}` : "Oldest"}</span><span>{labels?.length ? `${labels[labels.length - 1].date} · Latest` : "Latest"}</span></div>
      )}
    </div>
  );
}
