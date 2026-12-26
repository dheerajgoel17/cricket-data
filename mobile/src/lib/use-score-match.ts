/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { archivedFinalFromStore } from "@cricket/engine/innings-charts.js";
import { fixtureScoreMatch } from "@cricket/engine/live.js";
import { finishedScorecard } from "@cricket/engine/sheet.js";

/**
 * The match a fixture page's scoreboard and scorecard read, as the site's `useLive`: the live feed's, else (a finished match it has let go) the final the schedule saved
 * or the one rebuilt from the stored data, with its full scorecard read from the build.
 */
export function useScoreMatch(fixture: any, live: any, store: any, ready: boolean) {
  const archived = useMemo(() => fixture?.archivedFinal || (fixture && ready ? archivedFinalFromStore(store, fixture) : null), [fixture, store, ready]);
  const full = useQuery({
    queryKey: ["full-scorecard", fixture?.start, fixture?.a, fixture?.b],
    queryFn: async () => (await finishedScorecard(store, fixture, archived)) ?? null,
    enabled: !!archived && !!fixture && ready,
    staleTime: Infinity,
  });
  return fixtureScoreMatch(live, full.data || archived);
}
