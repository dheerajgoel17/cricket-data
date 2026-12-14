import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { track } from "@/lib/analytics";
import { HOME_PHASES, type HomePhase } from "@/lib/home-phase";

/** Match-state segmented control (In play / Pre-match / Completed) with the count beside each label. */
/** `counts` is null until the matches have loaded: the tabs then show no number rather than a 0 that is not true yet. */
export function HomePhaseBar({ value, counts, onChange }: { value: HomePhase; counts: Record<HomePhase, number> | null; onChange: (p: HomePhase) => void }) {
  const pick = (p: string) => {
    if (p === value) return;
    track("home_phase", { phase: p });
    onChange(p as HomePhase);
  };
  return (
    <nav data-flush aria-label="Match state" className="py-snug">
      <Tabs value={value} onValueChange={pick} className="min-w-0 gap-0">
        <TabsList aria-label="Fixture phase" className="w-full md:w-fit group-data-[orientation=horizontal]/tabs:h-9">
          {HOME_PHASES.map(([id, label]) => (
            <TabsTrigger key={id} value={id}>
              <span className="flex items-center gap-hair">
                {label}
                {counts ? <span className="text-caption font-label tabular-nums opacity-70">{counts[id]}</span> : null}
              </span>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
    </nav>
  );
}

export const EMPTY_PHASE: Record<HomePhase, { title: string; body: string }> = {
  live: { title: "Nothing in play", body: "Pre-match lists the next games with priced lines." },
  pre: { title: "No pre-match props yet", body: "Lines usually land a few hours before the toss." },
  final: { title: "No resulted matches", body: "Finished priced games stay listed for a day after the start." },
};
