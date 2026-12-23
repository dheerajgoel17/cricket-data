import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

export type DateCell = { key: string; weekday: string; day: string; label: string };

/**
 * Day filter as a flat week-tracker row: weekday over the two-digit date, no cards. The selected day has a bold label, a filled
 * primary pill behind its number and an underline on the row's hairline (sliding; instant under reduced motion and on first paint).
 * From `lg` it is the segmented track of the other tabs: weekday and date on one line, every day in view, only as wide as it needs.
 * Below that seven cells share the width between the page gutters (the hairline runs edge to edge); the rest scroll. Same ToggleGroup roving focus as PillGroup; `layoutId` must be unique per strip.
 */
export function DateStrip({ cells, value, onChange, layoutId, label, className, flush }: { cells: DateCell[]; value: string; onChange: (v: string) => void; layoutId: string; label: string; className?: string; /** First thing under the page header: pull up to its hairline (the header already leaves a page gap). */ flush?: boolean }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const seen = useRef<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => { setReady(true); }, []);
  useEffect(() => {
    const root = ref.current, el = root?.querySelector<HTMLElement>('[data-state="on"]');
    if (!root || !el) return;
    const first = seen.current === null;
    seen.current = value;
    const r = el.getBoundingClientRect(), c = root.getBoundingClientRect();
    root.scrollTo({ left: root.scrollLeft + (r.left - c.left) - (c.width - r.width) / 2, behavior: first || reduce ? "auto" : "smooth" });
  }, [value, reduce]);
  const thumb = reduce || !ready ? { duration: 0 } : { type: "spring" as const, stiffness: 500, damping: 38 };
  return (
    <ToggleGroup ref={ref} type="single" value={value} onValueChange={(v) => { if (v) onChange(v); }} variant="outline" spacing={2} aria-label={label}
      className={cn("-mx-gutter h-auto w-[calc(100%+2*var(--gutter))] justify-start gap-0 overflow-x-auto rounded-none border-b border-hairline bg-transparent px-gutter [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", flush && "max-lg:-mt-stack",
        "lg:mx-0 lg:h-control lg:w-fit lg:max-w-full lg:rounded-full lg:border-b-0 lg:bg-card lg:p-0.5", className)}>
      {cells.map((c) => {
        const on = value === c.key;
        return (
          <ToggleGroupItem key={c.key} value={c.key} aria-label={c.label}
            className="relative h-auto w-[calc(100%/7)] min-w-[calc(100%/7)] flex-none flex-col gap-tight rounded-none border-0 bg-transparent px-0 pb-snug pt-snug font-label shadow-none transition-[transform,opacity] duration-150 hover:bg-transparent active:scale-95 active:opacity-70 motion-reduce:transition-none motion-reduce:active:scale-100 data-[state=on]:bg-transparent data-[state=on]:text-foreground lg:h-full lg:w-auto lg:min-w-0 lg:flex-row lg:rounded-full! lg:px-3 lg:py-0 lg:hover:text-foreground">
            {on && <motion.span layoutId={`${layoutId}-thumb`} aria-hidden className="absolute inset-0 hidden rounded-full bg-(--surface-raised) lg:block" transition={thumb} />}
            <span className={cn("relative text-callout leading-none transition-colors duration-200 motion-reduce:transition-none", on ? "font-emphasis text-foreground" : "text-muted-foreground")}>{c.weekday}</span>
            <span className={cn("relative grid h-6 min-w-6 place-items-center px-snug font-condensed text-title leading-none tabular-nums transition-colors duration-200 motion-reduce:transition-none lg:min-w-0 lg:px-0 lg:text-callout", on ? "font-emphasis text-action-foreground lg:text-action" : "text-muted-foreground")}>
              {on && <motion.span layoutId={`${layoutId}-pill`} aria-hidden className="absolute inset-0 rounded-full bg-action lg:hidden" transition={thumb} />}
              <span className="relative">{c.day}</span>
            </span>
            {on && <motion.span layoutId={`${layoutId}-bar`} aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-foreground lg:hidden" transition={thumb} />}
          </ToggleGroupItem>
        );
      })}
    </ToggleGroup>
  );
}
