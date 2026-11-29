import { useEffect, useState } from "react";
import { FilterSheet } from "./filter-sheet";
import { Chip } from "./chip";
import type { GenderFilter } from "@/lib/ground";

export type { GenderFilter } from "@/lib/ground";

/** Ground gender filter sheet — same chrome as Props / Match Fancy filters. Edits held until Apply. */
export function GroundGenderSheet({ open, onOpenChange, gender, onApply }: {
  open: boolean; onOpenChange: (o: boolean) => void; gender: GenderFilter;
  onApply: (next: GenderFilter) => void;
}) {
  const [draft, setDraft] = useState<GenderFilter>(gender);
  useEffect(() => { if (open) setDraft(gender); }, [open, gender]);

  return (
    <FilterSheet open={open} onOpenChange={onOpenChange} description="Choose which matches to show at this ground."
      canClear={!!draft} onClear={() => setDraft("")} onApply={() => onApply(draft)}>
      <section className="flex flex-col gap-snug">
        <h3 className="text-body font-label">Gender</h3>
        <div className="flex flex-wrap gap-snug">
          <Chip on={draft === ""} onClick={() => setDraft("")}>All</Chip>
          <Chip on={draft === "male"} onClick={() => setDraft("male")}>Men</Chip>
          <Chip on={draft === "female"} onClick={() => setDraft("female")}>Women</Chip>
        </div>
        <p className="text-footnote text-muted-foreground">Men's and women's cricket are never mixed in the stats. Pick one, or All for the match list only.</p>
      </section>
    </FilterSheet>
  );
}
