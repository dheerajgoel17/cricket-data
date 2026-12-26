/* eslint-disable @typescript-eslint/no-explicit-any */
// A match's page when the live book file has let it go (a finished match): the permanent archive file for its fixture id, as the site's `useFixtureBooks` does
// (site/src/hooks/useEngine.ts, a React hook). Props are never deleted, so a link to an old match keeps working.
import { useMemo } from "react";
import { historyFixture } from "@site/lib/ground";
import { useQuery } from "@tanstack/react-query";
import { archiveFixture, preMatchBooks, isFixtureId, keepMsFor, teamKey, withArchive } from "@cricket/engine/lines.js";
import { ARCHIVE_URL, SAVED_INPLAY_URL } from "@/lib/config";
import { useStore } from "@/lib/use-store";
import { fixturesQuery } from "@/lib/queries";
import { useLinesLive } from "@/lib/use-lines-live";

/** One match's file by fixture id from a per-month folder, or null (no file, no address set, or a slow network: it gives up after 6 s). */
async function matchFile(base: string, id: string): Promise<any | null> {
  if (!base || !isFixtureId(id)) return null;
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(`${base}/${id.slice(0, 7)}/${id}.json`, { signal: ctl.signal });
    const d = r.ok ? await r.json() : null;
    return d?.id === id ? d : null;
  } catch { return null; } finally { clearTimeout(t); }
}

export const loadArchive = (id: string) => matchFile(ARCHIVE_URL, id);

const savedQuery = (id: string) => ({ queryKey: ["saved-inplay", id], queryFn: () => matchFile(SAVED_INPLAY_URL, id), staleTime: 10 * 60e3 });

/** One match's saved in-play lines with their grades, or null. */
export function useSavedInplay(id: string) {
  return useQuery(savedQuery(id)).data ?? null;
}

/**
 * The fixture for an id and the book doc to read it with: the schedule's row and the live book file while the match is listed and priced; else the archive file's (`archived` says so),
 * with the archive's lines added to the doc. A match neither has (nobody priced it) is read from the stats history, as on the site.
 */
export function useFixtureBooks(id: string) {
  const stats = useStore(), fixtures = useQuery(fixturesQuery), lines = useLinesLive();
  const store: any = stats.data?.store;
  const listed = (fixtures.data || []).find((f: any) => f.id === id);
  const books = listed ? preMatchBooks(lines.data, listed) : { props: false, fancy: false };
  const settled = !fixtures.isLoading && !lines.isLoading;
  // the price file can hold a finished match after the home has let it go; its stored results are in the archive file
  const old = listed?.status === "Completed" && Date.parse(listed.start) < Date.now() - keepMsFor(listed.fmt);
  const need = settled && (!listed || !books.props || !books.fancy || old);
  const archive = useQuery({ queryKey: ["archive", id], enabled: need, queryFn: () => loadArchive(id), staleTime: Infinity });
  const entry = need ? archive.data ?? null : null;
  // a match nobody priced before the start has no archive file; its saved in-play file still names it
  const kept = useQuery({ ...savedQuery(id), enabled: need && !listed && archive.isFetched && !entry });
  const k: any = !listed && !entry ? kept.data : null;
  const unheld = need && !listed && archive.isFetched && !entry && kept.isFetched && !kept.data;
  const waiting = unheld && !stats.matchesReady && !stats.isError;
  return useMemo(() => {
    const past = unheld && stats.matchesReady ? historyFixture(store, id) : null;
    const teamIx = (name: string, g: string) => {
      const ts: any[] = store?.teams || [], gi = g === "female" ? 1 : 0, mine = (t: any) => (t.g ?? 0) === gi;
      const i = ts.findIndex((t) => mine(t) && t.n === name);
      return i >= 0 ? i : ts.findIndex((t) => mine(t) && teamKey(t.n) === teamKey(name));
    };
    const only = k ? { id: k.id, fixture: { start: k.start, fmt: k.fmt, gender: k.gender, a: k.a, b: k.b, venue: "", series: k.league } } : null;
    return { fx: listed ?? (entry || only ? archiveFixture(entry ?? only, teamIx) : past), doc: entry ? withArchive(lines.data, entry) : lines.data, archived: !!entry, isLoading: (fixtures.isLoading && !fixtures.data) || (need && archive.isLoading && !entry) || kept.isLoading || waiting };
  }, [listed, entry, k, lines.data, fixtures.isLoading, need, archive.isLoading, kept.isLoading, store, unheld, waiting, stats.matchesReady, id]);
}
