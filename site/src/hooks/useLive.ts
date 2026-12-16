import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { bookFixtures, fixtureInBooks, fixtureScoreMatch, liveForFixture } from "@cricket/engine/live.js";
import { archivedFinalFromStore } from "@cricket/engine/innings-charts.js";
import { useDataMaybe } from "@/lib/data";
import { linesQuery, liveQuery } from "@/lib/queries";

/** The /api/live body, polled every ~3 s while a match is live (see `liveQuery`). */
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
  // Schedule `archivedFinal` first; when that row has aged off, rebuild totals from matches.json.
  const archived = useMemo(() => {
    if (fixture?.archivedFinal) return fixture.archivedFinal;
    if (!fixture || !data?.matchesReady) return null;
    return archivedFinalFromStore(data.store, fixture);
  }, [fixture, data?.matchesReady, data?.store]);
  return { ...q, match: fixtureScoreMatch(eligible, archived) };
}
