import type { ReactNode } from "react";
import { track } from "@/lib/analytics";
import { HOME_PHASES, type HomePhase } from "@/lib/home-phase";
import { PillGroup } from "./pill-group";

/** Match-state segmented control (In play / Pre-match / Completed) with the count beside each label. */
/** `counts` is null until the matches have loaded: the segments then show no number rather than a 0 that is not true yet. */
export function HomePhaseBar({ value, counts, onChange }: { value: HomePhase; counts: Record<HomePhase, number> | null; onChange: (p: HomePhase) => void }) {
  const pick = (p: string) => {
    if (p === value) return;
    track("home_phase", { phase: p });
    onChange(p as HomePhase);
  };
  return (
    <nav data-flush aria-label="Match state" className="py-snug">
      <PillGroup sub layoutId="home-phase" label="Fixture phase" value={value} onChange={pick}
        items={HOME_PHASES.map(([id, label]) => [id,
          <span className="flex items-center gap-hair">
            {label}{" "}
            {counts ? <span className="text-caption font-label tabular-nums">{counts[id]}</span> : null}
          </span>,
        ] as [string, ReactNode])} />
    </nav>
  );
}

export const EMPTY_PHASE: Record<HomePhase, { title: string; body: string }> = {
  live: { title: "Nothing in play", body: "Pre-match lists the next games with priced lines." },
  pre: { title: "No pre-match props yet", body: "Lines usually land a few hours before the toss." },
  final: { title: "No resulted matches", body: "Finished priced games stay listed for a day after the start." },
};
