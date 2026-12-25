/* eslint-disable @typescript-eslint/no-explicit-any */
import { isMultiDay } from "@cricket/engine/util.js";
import { resolveBookPlayer, type ResolvedPlayer } from "@/lib/book-player";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { fancyStanding, lineStanding, liveBoard, liveForFixture, namesMatch, teamKey } from "@cricket/engine/live.js";
import { filterLiveForTables, liveMarketDone, liveMerge, sameTeam } from "@cricket/engine/inplay-lines.js";
import { useLiveDoc } from "@/hooks/useLive";
import { useData } from "@/lib/data";
import { inplayQuery, linesQuery } from "@/lib/queries";

const playerLookups = new WeakMap<object, Map<string, ResolvedPlayer | null>>();

/**
 * The book lines the tables read, with live player runs alongside the frozen pre-match rows (`liveMerge`).
 * `/api/inplay` is asked (~15 s) only while a live match has live-priced content.
 * `data.live` holds the unscored Props and Match Fancy markets. Same shape as `useQuery(linesQuery)`.
 */
export function useLinesLive() {
  const lines = useQuery(linesQuery);
  const { store, rz, identity } = useData();
  const live = useLiveDoc();
  const fixtures = useQuery({ queryKey: ["fixtures"], queryFn: () => store.loadFixtures() as Promise<any[]> }); // the same cache entry as `useFixtures`
  // The live document already computes inplayPriced server-side from the in-play snapshot (feed.js), so this gate
  // cannot hide a newly listed market: the normal 15 s live poll can raise it, then this query turns on.
  const on = useMemo(() => (live.data?.matches || []).some((m: any) => m.status === "live" && m.inplayPriced), [live.data]);
  const inplay = useQuery({ ...inplayQuery, enabled: on });
  const data = useMemo(() => {
    if (!on || !inplay.data?.matches?.length || !lines.data) return lines.data;
    const teamIdx = (n: string) => (store.teams || []).findIndex((t: any) => teamKey(t.n) === teamKey(n));
    let lookups = playerLookups.get(rz);
    if (!lookups) playerLookups.set(rz, lookups = new Map());
    const lookup = lookups;
    const resolve = (name: string, sides: string[]) => {
      const key = JSON.stringify([name, sides]);
      if (lookup.has(key)) return lookup.get(key) ?? null;
      const resolved = resolveBookPlayer(name, sides, rz, store, teamIdx);
      if (lookup.size >= 2048) lookup.clear();
      lookup.set(key, resolved);
      return resolved;
    };
    // the live match of two sides, from the 15 s snapshot
    const liveOf = (sides: string[]) => (live.data?.matches || []).find((x: any) => x.status === "live" && sides.every((s) => (x.teams || []).some((t: any) => sameTeam(t.name, s))));
    // a Test batter's live line is his side's current innings: 1 or 2, counted from the live match's innings of that side (null when the live match is not found)
    const innOf = (team: string, sides: string[]) => {
      const n = (liveOf(sides)?.innings || []).filter((i: any) => i.runs != null && sameTeam(i.team, team)).length;
      return n ? Math.min(n, 2) : null;
    };
    // a pre-match line stays the row (and is the bet we settle) until the runs so far are past it; then the live line takes over. A batter's runs, null when he is not on the board:
    const soFarOf = (name: string, sides: string[]) => {
      const b = (liveBoard(liveOf(sides))?.batters as any[] | undefined)?.find((p) => namesMatch(p.name, name));
      return b?.runs ?? null;
    };
    // ... and a side's runs in that innings (a Test side's 1st or 2nd turn; a limited-overs side has the one)
    const teamRunsOf = (team: string, inn: number, sides: string[], fmt: string) => {
      const own = (liveOf(sides)?.innings || []).filter((i: any) => i.runs != null && sameTeam(i.team, team)).sort((a: any, b: any) => a.n - b.n);
      return (isMultiDay(fmt) ? own[inn - 1] : own[0])?.runs ?? null;
    };
    const merged = liveMerge(lines.data, inplay.data, resolve, fixtures.data || [], innOf, soFarOf, teamRunsOf);
    const idn = identity || { sourceOf: () => null, bookNames: () => [], isLinked: () => false };
    const propState = (l: any) => {
      const [a, b] = String(l.match || "").split(/\s+vs\s+/i);
      const m = liveForFixture(live.data, { a: l.home || a, b: l.away || b, start: l.start_utc, fmt: l.fmt });
      const st = lineStanding(m, { pid: l.pid, player: l.player, book_name: l.book_name, team: l.team, stat: l.stat, line: l.line, inn: l.inn } as any, idn);
      return st ? { state: st.state } : null;
    };
    const fancyState = (f: any) => {
      const m = liveForFixture(live.data, { a: f.home, b: f.away, start: f.start_utc, fmt: f.fmt });
      const st = fancyStanding(m, f);
      return st ? { state: st.state } : null;
    };
    const marketDone = (e: any, x: any) => liveMarketDone(liveForFixture(live.data, { a: e.home, b: e.away, start: e.start_utc, fmt: e.fmt }), x.market, [e.home, e.away]);
    return filterLiveForTables(merged, propState as any, fancyState as any, Date.now(), marketDone);
  }, [on, inplay.data, lines.data, store, rz, fixtures.data, live.data, identity]);
  return { ...lines, data };
}
