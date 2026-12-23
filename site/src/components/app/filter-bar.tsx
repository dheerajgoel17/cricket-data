import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ActiveChip } from "./chip";
import { StickyFilterBand } from "./page";
import { ScrollRow } from "./scroll-row";

/**
 * One row of controls: chips (or a segmented switch) that scroll from screen edge to screen edge, and the page's one button (`FilterButton`, `RowEndLink`) held at the right.
 * The gutter and the gap live here: a page never writes its own row. Only inside `FilterBar`.
 */
export function ChipRow({ children, end }: { children?: ReactNode; end?: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-snug">
      <div className={cn("min-w-0 flex-1 pl-gutter has-[>[data-bleed]]:pl-0 [&>[data-bleed]]:pl-gutter", !end && "pr-gutter has-[>[data-bleed]]:pr-0 [&>[data-bleed]]:pr-gutter")}>{children}</div>
      {end ? <div className="shrink-0 pr-gutter">{end}</div> : null}
    </div>
  );
}

export type ActiveFilter = { key: string; label: string; value: string; onRemove: () => void };

/**
 * The control rows of a page or tab, the one place their spacing is set: 10 px between rows and, when `sticky`, 10 px above and below in the band under the header; otherwise 6 px above, which the count badge of `FilterButton` needs. `active` lists the applied filters
 * as removable chips with "Clear all" in a row of their own.
 */
export function FilterBar({ children, sticky, active = [], onClear }: { children: ReactNode; sticky?: boolean; active?: ActiveFilter[]; onClear?: () => void }) {
  const rows = (
    <>
      {children}
      {active.length ? (
        <ScrollRow className="flex items-center gap-snug px-gutter" aria-label="Active filters">
          {active.map((f) => <ActiveChip key={f.key} label={f.label} value={f.value} onRemove={f.onRemove} />)}
          {onClear ? <button type="button" onClick={onClear} className="h-control shrink-0 px-snug text-callout font-label text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">Clear all</button> : null}
        </ScrollRow>
      ) : null}
    </>
  );
  if (sticky) return <StickyFilterBand><div className="flex flex-col gap-snug py-snug">{rows}</div></StickyFilterBand>;
  return <div className="-mx-gutter flex flex-col gap-snug pt-tight">{rows}</div>;
}
