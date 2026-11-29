import { FilterSheet } from "./filter-sheet";
import { useEffect, useState } from "react";
import { Chip } from "./chip";

const WINDOWS = [5, 10, 20, 30];

/** Match Fancy sample filters (window + ground), same sheet chrome as the Props screener. Edits are held until Apply. */
export function FancyFilters({ open, onOpenChange, win, here, venueName, hasVenue, onApply }: {
  open: boolean; onOpenChange: (o: boolean) => void; win: number; here: boolean; venueName: string; hasVenue: boolean;
  onApply: (next: { win: number; here: boolean }) => void;
}) {
  const [draftWin, setDraftWin] = useState(win);
  const [draftHere, setDraftHere] = useState(here);
  useEffect(() => { if (open) { setDraftWin(win); setDraftHere(here); } }, [open, win, here]);
  const clear = () => { setDraftWin(10); setDraftHere(false); };

  return (
    <FilterSheet {...{ open, onOpenChange }} description="Choose the recent matches used to score these markets."
      canClear={draftWin !== 10 || draftHere} onClear={clear} onApply={() => onApply({ win: draftWin, here: draftHere })}>
      <section className="flex flex-col gap-snug">
        <h3 className="text-body font-label">Hit-rate window</h3>
        <div className="flex flex-wrap gap-snug">{WINDOWS.map((n) => <Chip key={n} on={draftWin === n} onClick={() => setDraftWin(n)}>L{n}</Chip>)}</div>
      </section>
      {hasVenue && (
        <section className="flex flex-col gap-snug">
          <h3 className="text-body font-label">Matches from</h3>
          <div className="flex flex-wrap gap-snug">
            <Chip on={!draftHere} onClick={() => setDraftHere(false)}>Teams' form</Chip>
            <Chip on={draftHere} onClick={() => setDraftHere(true)}>At {venueName}</Chip>
          </div>
        </section>
      )}
    </FilterSheet>
  );
}
