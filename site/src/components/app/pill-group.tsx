import { useEffect, useRef, useState, type ReactNode } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { motion, useReducedMotion } from "motion/react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

/** The grey track and raised thumb of a segmented control, shared with `PillTabs` so section tabs look the same on every page. */
export const SEGMENT_TRACK = "h-auto w-full gap-0 rounded-[var(--chip-radius)] bg-fill-field p-0.5 md:w-fit md:max-w-full";
export const SEGMENT_THUMB = "absolute inset-0 rounded-[var(--chip-radius)] bg-segment-thumb shadow-[0_3px_8px_rgba(0,0,0,0.12),0_3px_1px_rgba(0,0,0,0.04)]";

/**
 * Single-select pill group (shadcn ToggleGroup). Variants:
 * - default / outlined: filled primary selected pill (parent filters)
 * - segmented: raised thumb in a track
 * - chips: small outlined filter chips (the second level under underlined section tabs; selected = primary outline, no sliding thumb)
 * - sub: iOS segmented control (grey track, raised thumb on the selected segment); scrolls sideways when the labels do not fit
 * Motion slide is instant under reduced motion and on first paint (a newly mounted row must not spring-fly in). `layoutId` must be unique per group.
 */
export function PillGroup({ items, value, onChange, layoutId, label, className, itemClassName, segmented, sub, chips, resetValue }: {
  items: [string, ReactNode][]; value: string; onChange: (v: string) => void; layoutId: string; label: string; className?: string; itemClassName?: string;
  /** One rounded track with a raised thumb (segmented control); each segment is as wide as its label. */ segmented?: boolean;
  /** Quiet text chips: selected = primary text + underline (no pill fill). */ sub?: boolean;
  /** Small outlined filter chips: selected = primary outline. */ chips?: boolean;
  /** Outlined filters. Pressing the selected filter again restores this default. */
  resetValue?: string;
}) {
  const outlined = resetValue != null;
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const seen = useRef<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => { setReady(true); }, []);
  // scroll the overflowing row only — scrollIntoView on the chip was dragging the page up to the chart.
  // First paint / newly mounted row (e.g. Test innings under format) snaps; only later value changes smooth-scroll.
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
    <ToggleGroup ref={ref} type="single" value={value} onValueChange={(v) => { if (v) onChange(v); else if (resetValue != null && value !== resetValue) onChange(resetValue); }} data-bleed={segmented || sub ? undefined : ""} variant="outline" spacing={segmented || sub ? 0 : 2} aria-label={label}
      className={cn("justify-start overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        segmented ? "h-control w-fit max-w-full rounded-[var(--chip-radius)] bg-card p-0.5"
          : chips ? "h-auto w-full gap-tight bg-transparent"
          : sub ? SEGMENT_TRACK
            : "h-auto w-full gap-tight bg-transparent",
        className)}>
      {items.map(([v, l]) => {
        const clearable = value === v && outlined && v !== resetValue;
        const on = value === v;
        return (
          <ToggleGroupItem key={v} value={v} title={clearable ? "Clear filter" : undefined}
            className={cn(
              "group relative shrink-0 font-label transition-colors",
              chips
                ? "h-control rounded-[var(--chip-radius)] border! border-hairline! bg-transparent! px-3.5 text-callout text-muted-foreground! shadow-none hover:text-foreground! data-[state=on]:border-action! data-[state=on]:bg-card! data-[state=on]:text-foreground!"
              : sub
                ? "h-8 grow shrink-0 basis-auto whitespace-nowrap rounded-[var(--chip-radius)] border-0 bg-transparent px-3 text-callout shadow-none data-[spacing=0]:rounded-[var(--chip-radius)] data-[spacing=0]:first:rounded-[var(--chip-radius)] data-[spacing=0]:last:rounded-[var(--chip-radius)] hover:bg-transparent hover:text-foreground data-[state=on]:bg-transparent data-[state=on]:text-foreground data-[state=off]:text-muted-foreground"
                : outlined
                  ? "h-control rounded-[var(--chip-radius)] border! border-hairline! bg-card! px-3.5 text-callout text-foreground! shadow-none hover:bg-surface-hover data-[state=on]:border-transparent! data-[state=on]:bg-transparent! data-[state=on]:text-action-foreground!"
                  : segmented
                    ? "h-full flex-none rounded-[var(--chip-radius)] border-0 bg-transparent px-3 text-callout data-[spacing=0]:rounded-[var(--chip-radius)] data-[spacing=0]:first:rounded-[var(--chip-radius)] data-[spacing=0]:last:rounded-[var(--chip-radius)] hover:bg-transparent hover:text-foreground data-[state=on]:bg-transparent data-[state=off]:text-muted-foreground"
                    : "h-control rounded-[var(--chip-radius)] border-0 bg-card px-3.5 text-callout hover:bg-card hover:text-foreground data-[state=on]:bg-card data-[state=on]:text-action-foreground data-[state=off]:text-foreground/80",
              itemClassName,
            )}>
            {on && !sub && !chips && <motion.span layoutId={layoutId} aria-hidden className={cn("absolute inset-0 rounded-[var(--chip-radius)]", segmented ? "bg-secondary shadow-sm" : "bg-action")} transition={thumb} />}
            {on && sub && <motion.span layoutId={layoutId} aria-hidden className={SEGMENT_THUMB} transition={thumb} />}
            <span className="relative flex items-center gap-hair">{l}{clearable && <XMarkIcon className="size-3.5 shrink-0 opacity-70" aria-hidden />}</span>
          </ToggleGroupItem>
        );
      })}
    </ToggleGroup>
  );
}
