import { Fragment, type HTMLAttributes, type ReactNode } from "react";
import { usePageWashColor, useScrolled } from "@/lib/header-slot";
import { Link } from "react-router-dom";
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { feedSpots } from "@/lib/sponsor";
import { cn } from "@/lib/utils";
import { SponsorFeed, useFeedAds } from "./sponsor-banner";
import { EmptyState } from "./empty-state";

export const PageTitle = ({ children, sub }: { children: ReactNode; sub?: ReactNode }) => (
  <header className="flex flex-col gap-tight">
    <h1 className="large-title">{children}</h1>
    {sub ? <p className="text-callout text-muted-foreground">{sub}</p> : null}
  </header>
);

export const Muted = ({ children, className }: { children: ReactNode; className?: string }) => (
  <p className={cn("text-callout text-muted-foreground", className)}>{children}</p>
);

export function Crumbs({ items }: { items: [string, string?][] }) {
  return (
    <nav aria-label="Breadcrumb" className="hidden flex-wrap items-center gap-hair text-callout text-muted-foreground lg:flex">
      {items.map(([label, to], i) => (
        <Fragment key={label + i}>
          {i > 0 && <ChevronRightIcon className="size-3.5 opacity-50" aria-hidden />}
          {i === items.length - 1 || !to ? (
            <span className="font-label text-foreground" aria-current="page">{label}</span>
          ) : (
            <Link to={to} className="hover:text-foreground">{label}</Link>
          )}
        </Fragment>
      ))}
    </nav>
  );
}

/** shadcn Card with an optional titled header (hairline under the title) and padded body. */
export function Panel({ title, children, className, flat }: { title?: ReactNode; children: ReactNode; className?: string; flat?: boolean }) {
  return (
    <Card className={cn("gap-0 overflow-hidden py-0 shadow-none", className)}>
      {title ? <h3 className="border-b border-hairline px-inset py-snug text-body font-label">{title}</h3> : null}
      <div className={flat ? "p-0" : "p-inset"}>{children}</div>
    </Card>
  );
}

export const StatTile = ({ k, v, s }: { k: string; v: ReactNode; s?: ReactNode }) => (
  <Card className="gap-0 px-inset py-snug shadow-none">
    <div className="label-cap text-footnote text-muted-foreground">{k}</div>
    <div className="text-stat font-label leading-tight">{v}</div>
    {s ? <div className="text-footnote text-muted-foreground">{s}</div> : null}
  </Card>
);

/** One flat band of divided figures (small-caps key over a condensed number), edge to edge between hairlines like the KPI row of an analytics dashboard, no card: League season facts. `tone` colours a figure up / down. */
export function StatStrip({ cells, className }: { cells: [string, ReactNode, ("up" | "down")?][]; className?: string }) {
  return (
    <dl className={cn("-mx-gutter grid divide-x divide-hairline border-y border-hairline py-snug lg:mx-0 lg:rounded-2xl lg:border", className)} style={{ gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))` }}>
      {cells.map(([k, v, tone]) => (
        <div key={k} className="flex min-w-0 flex-col gap-hair px-snug first:pl-gutter last:pr-gutter lg:first:pl-snug lg:last:pr-snug">
          <dt className="label-cap truncate text-caption font-copy text-muted-foreground">{k}</dt>
          <dd className={cn("num-cond truncate text-metric font-emphasis", tone === "up" && "text-primary", tone === "down" && "text-miss")}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export const StatGridCards = ({ children }: { children: ReactNode }) => (
  <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-stack">{children}</div>
);

/**
 * Sticky chip / filter band under the shell header (Player, Match Fancy detail, Props, Ground).
 * Pair with `useHeaderFlush(true)` so the top bar uses `bg-card` and drops its hairline — one continuous surface.
 */
export function StickyFilterBand({ children, className }: { children: ReactNode; className?: string }) {
  const wash = usePageWashColor(), scrolled = useScrolled();
  const clear = !!wash && !scrolled; // over a page wash the band is clear until it sticks
  return (
    <div className={cn("sticky top-header z-30 -mx-gutter transition-colors duration-200", "border-b", clear ? "border-transparent bg-transparent" : "border-hairline chrome-bar", className)}>
      {children}
    </div>
  );
}

/** Desktop detail board: chart / primary column + sticky Lines rail. Phone stacks. */
export function DetailSplit({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-snug lg:grid lg:grid-cols-[minmax(0,1.35fr)_minmax(18rem,0.85fr)] lg:items-start lg:gap-section", className)}>
      {children}
    </div>
  );
}

/** Sticky side rail for detail boards — phone bleeds edge-to-edge; from `lg` bordered panel that scrolls inside the viewport. */
export function StickyPanel({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <section
      aria-label={label}
      className={cn(
        "-mx-gutter min-w-0 border-y border-hairline lg:mx-0 lg:sticky lg:top-[calc(var(--header-h)+var(--space-stack))] lg:max-h-[calc(100dvh-var(--header-h)-5rem)] lg:overflow-y-auto lg:border lg:border-hairline",
        className,
      )}
    >
      {children}
    </section>
  );
}

/** Directory / card surfaces: one column on phone, two from `md`, three from `xl`. */
export function CardGrid({ children, className, ...rest }: { children: ReactNode; className?: string } & HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("grid grid-cols-1 gap-stack md:grid-cols-2 xl:grid-cols-3 min-[1400px]:max-[1700px]:group-has-data-rail/page:grid-cols-2", className)} {...rest}>{children}</div>;
}

export const Chips = ({ list }: { list: [string, unknown][] }) => (
  <div className="flex flex-wrap gap-hair">
    {list.map(([k, v], i) => (
      <Badge key={i} variant="secondary" className="rounded-full px-snug py-tight text-callout font-copy">
        {k ? <b className="mr-hair font-label text-muted-foreground">{k}:</b> : null}
        {String(v)}
      </Badge>
    ))}
  </div>
);

export const OddsText = ({ children }: { children: ReactNode }) => <span className="font-label tabular-nums text-primary">{children}</span>;

/** Dense stats-table header: label-cap + footnote. Shared by DataTable and the Player Lines ladder. */
export const TABLE_HEAD =
  "h-auto px-snug py-tight text-left label-cap text-footnote font-label text-muted-foreground";

/** Phone edge bleed for stats tables / game logs: full-bleed hairlines, inset again from `lg`. */
export const TABLE_BLEED = "border border-hairline";

/** Simple data table on shadcn's Table: columns are labels, rows are arrays of cells. `bleed` applies the Player Props edge contract. */
export function DataTable({
  columns,
  rows,
  className,
  bleed,
  onRowClick,
}: {
  columns: ReactNode[];
  rows: ReactNode[][];
  className?: string;
  /** Boxed in the page margin with a hairline on all four sides (`TABLE_BLEED`). */
  bleed?: boolean;
  /** When set, rows are clickable (e.g. Player game log → sheet). */
  onRowClick?: (index: number) => void;
}) {
  const table = (
    <Table className={cn(bleed && "[&_td]:px-tight [&_th]:px-tight", className)}>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          {columns.map((c, i) => (
            <TableHead key={i} className={cn(TABLE_HEAD, i > 0 && "text-right",)}>
              {c}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r, i) => (
          <TableRow
            key={i}
            className={cn("min-h-row", onRowClick && "cursor-pointer transition-colors hover:bg-accent")}
            onClick={onRowClick ? () => onRowClick(i) : undefined}
          >
            {r.map((c, j) => (
              <TableCell key={j} className={cn("whitespace-nowrap tabular-nums", j > 0 && "text-right",)}>
                {c ?? "–"}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
  return bleed ? <div className={TABLE_BLEED}>{table}</div> : table;
}

/** @deprecated Prefer `EmptyState` with a title and body. */
export const EmptyNote = ({ children, title }: { children: ReactNode; title?: string }) => (
  <EmptyState compact title={title || children} body={title ? children : undefined} />
);


/** A tab-page section: one small-caps heading (optional aside on the right) over its content. The one heading style of the fixture tabs (Preview, Ground, Toss). */
export function Section({ title, count, aside, children, label, className }: { title: ReactNode; count?: number; aside?: ReactNode; children: ReactNode; label?: string; className?: string }) {
  return (
    <section className={cn("flex min-w-0 flex-col gap-snug", className)} aria-label={label || (typeof title === "string" ? title : undefined)}>
      <div className="flex min-w-0 items-center gap-snug">
        <h2 className="label-cap min-w-0 flex-1 text-footnote text-muted-foreground">{title}{count ? <span className="num-cond ml-tight text-foreground/70">{count}</span> : null}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}


/** The inset grouped card (`DirectoryList`'s shape) a tab section's content sits in. */
export function GroupCard({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return <div aria-label={label} className={cn("min-w-0 overflow-hidden rounded-2xl bg-card", className)}>{children}</div>;
}

/** Label / value rows (match info, a past game's details): quiet label left, value right. */
export function FactRows({ rows, className }: { rows: [string, ReactNode][]; className?: string }) {
  return (
    <dl className={cn("divide-y divide-hairline", className)}>
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-baseline justify-between gap-gutter px-gutter py-snug text-callout">
          <dt className="shrink-0 text-muted-foreground">{k}</dt>
          <dd className="min-w-0 text-right tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}


/** Directory rows (teams, venues, players): inset grouped card (iOS Settings style) with separators inset to the text (they start after the crest / face), crest / face, name, one quiet line, count and chevron. One list shape for every "pick one" page. */
export function DirectoryList({ rows, label }: { rows: { key: string | number; to: string; media?: ReactNode; title: string; sub?: ReactNode; end?: ReactNode }[]; label: string }) {
  const ads = useFeedAds() ? feedSpots(rows.length, 6, 15) : [];
  return (
    <ul aria-label={label} className="animate-in fade-in-0 duration-200 motion-reduce:animate-none overflow-hidden rounded-2xl bg-card">
      {rows.map((r, i) => (
        <Fragment key={r.key}>
        <li className={cn("relative before:absolute before:right-0 before:top-0 before:h-px before:bg-hairline first:before:hidden", r.media ? "before:left-[calc(var(--gutter)+3.75rem)]" : "before:left-gutter")}>
          <Item asChild size="sm" className="min-h-row rounded-none border-0 px-gutter py-snug transition-colors hover:bg-accent/40 active:bg-accent">
            <Link to={r.to}>
              {r.media ? <ItemMedia>{r.media}</ItemMedia> : null}
              <ItemContent className="min-w-0 gap-hair">
                <ItemTitle className="max-w-full text-body font-label leading-snug"><span className="truncate">{r.title}</span></ItemTitle>
                {r.sub ? <ItemDescription className="truncate text-callout text-muted-foreground">{r.sub}</ItemDescription> : null}
              </ItemContent>
              <ItemActions className="gap-tight text-footnote tabular-nums text-muted-foreground">{r.end}<ChevronRightIcon className="size-4" aria-hidden /></ItemActions>
            </Link>
          </Item>
        </li>
        {ads.includes(i) ? <li className="p-snug"><SponsorFeed slot={`list_feed_${ads.indexOf(i) + 1}`} /></li> : null}
        </Fragment>
      ))}
    </ul>
  );
}
