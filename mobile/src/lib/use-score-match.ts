/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { archivedFinalFromStore, storeScorecard } from "@cricket/engine/innings-charts.js";
import { fixtureScoreMatch } from "@cricket/engine/live.js";

const hasPlayers = (m: any) => (m?.card || []).some((i: any) => (i?.batters?.length || 0) + (i?.bowlers?.length || 0) > 0);

/**
 * The match a fixture page's scoreboard and scorecard read, as the site's `useLive`: the live feed's, else (a finished match it has let go) the final the schedule saved
 * or the one rebuilt from the stored data, with its batting and bowling rows read from the competition file.
 */
export function useScoreMatch(fixture: any, live: any, store: any, ready: boolean) {
  const archived = useMemo(() => fixture?.archivedFinal || (fixture && ready ? archivedFinalFromStore(store, fixture) : null), [fixture, store, ready]);
  const totalsOnly = !!archived && !hasPlayers(archived);
  const full = useQuery({
    queryKey: ["store-scorecard", fixture?.start, fixture?.a, fixture?.b],
    queryFn: async () => (await storeScorecard(store, fixture, archived)) ?? null,
    enabled: totalsOnly && !!fixture && ready,
    staleTime: Infinity,
  });
  return fixtureScoreMatch(live, (totalsOnly && full.data) || archived);
}
