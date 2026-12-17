import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { bookFixtures, fixtureInBooks, fixtureScoreMatch, liveForFixture } from "@cricket/engine/live.js";
import { archivedFinalFromStore, storeScorecard } from "@cricket/engine/innings-charts.js";
import { useDataMaybe } from "@/lib/data";
import { linesQuery, liveQuery } from "@/lib/queries";
import { useLiveHot } from "@/lib/live-polling";

/** The /api/live body. The query refreshes every 15 s for discovery; a live match shown here raises it to 3 s. */
export function useLiveDoc() {
  return useQuery(liveQuery);
}

export function useLiveMatch(fixture: { a?: string; b?: string; start?: string; fmt?: string; archivedFinal?: unknown } | null | undefined) {
  const q = useLiveDoc();
  const lines = useQuery(linesQuery);
  const data = useDataMaybe();
  const books = bookFixtures(lines.data);
  const hit = fixture ? liveForFixture(q.data, fixture) : null;
  const eligible = hit && (hit.status === "live" || hit.inplayPriced || !books.length || fixtureInBooks(books, fixture)) ? hit : null;
  useLiveHot(eligible?.status === "live");
  // Schedule `archivedFinal` first; when that row has aged off, rebuild totals from matches.json.
  const archived = useMemo(() => {
    if (fixture?.archivedFinal) return fixture.archivedFinal;
    if (!fixture || !data?.matchesReady) return null;
    return archivedFinalFromStore(data.store, fixture);
  }, [fixture, data?.matchesReady, data?.store]);
  // A saved final with team totals only gets its batting and bowling rows from the stored competition file, read once per fixture.
  const totalsOnly = !!archived && !hasPlayers(archived);
  const full = useQuery({
    queryKey: ["store-scorecard", fixture?.start, fixture?.a, fixture?.b],
    queryFn: async () => (await storeScorecard(data!.store, fixture, archived)) ?? null,
    enabled: totalsOnly && !!fixture && !!data?.matchesReady,
    staleTime: Infinity,
  });
  return { ...q, match: fixtureScoreMatch(eligible, (totalsOnly && full.data) || archived) };
}

function hasPlayers(m: unknown): boolean {
  const card = (m as { card?: { batters?: unknown[]; bowlers?: unknown[] }[] } | null)?.card;
  return Array.isArray(card) && card.some((i) => (i?.batters?.length || 0) + (i?.bowlers?.length || 0) > 0);
}
