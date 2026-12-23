import { type ReactNode } from "react";
import { motion } from "motion/react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { SEGMENT_THUMB, SEGMENT_TRACK } from "./pill-group";

/**
 * Section tabs of a team, ground or league page: the segmented control of the fixture page (`PillGroup sub`) over TabsContent panels. `filters` is the page's sticky `FilterBar`, set between the tabs and
 * the panels; the space around it is fixed here, so every page with tabs has the same rhythm. See docs/DESIGN_SYSTEM.md.
 */
export function PillTabs({ tabs, value, onChange, layoutId, filters, className, children }: {
  tabs: [string, ReactNode][]; value: string; onChange: (v: string) => void; layoutId: string; filters?: ReactNode; className?: string; children?: ReactNode;
}) {
  return (
    <Tabs value={value} onValueChange={onChange} className={cn("gap-0", className)}>
      <TabsList className={cn(SEGMENT_TRACK, "group-data-[orientation=horizontal]/tabs:h-auto justify-start overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden")}>
        {tabs.map(([id, label]) => (
          <TabsTrigger key={id} value={id} className="relative h-8 flex-none shrink-0 grow basis-auto rounded-[var(--chip-radius)] border-0 bg-transparent px-3 text-callout font-label text-muted-foreground shadow-none data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none">
            {value === id && <motion.span layoutId={layoutId} aria-hidden className={SEGMENT_THUMB} transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
            <span className="relative">{label}</span>
          </TabsTrigger>
        ))}
      </TabsList>
      {filters}
      <div className={filters ? "pt-tight" : "pt-stack"}>{children}</div>
    </Tabs>
  );
}
