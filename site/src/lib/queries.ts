/* eslint-disable @typescript-eslint/no-explicit-any */
import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { LIVE_SCORE_TTL_MS, LIVE_TTL_MS } from "@cricket/engine/live.js";
import { loadInplay, loadLines, loadLive, loadMarket, loadRail, loadState, loadTrail } from "@/lib/feeds";
import { readLive } from "@/lib/live-cache";

/** Keep shared feeds after leaving a route so Back does not rebuild from empty (default gc ~5 min). */
const FEED_GC_MS = 60 * 60_000;
// The three feeds the home page reads, defined once so the hooks and the start-up prefetch share a cache entry.
export const linesQuery = queryOptions({ queryKey: ["lines"], queryFn: loadLines, staleTime: 10 * 60_000, gcTime: FEED_GC_MS });
export const railQuery = queryOptions({ queryKey: ["rail"], queryFn: loadRail, staleTime: 10 * 60_000, gcTime: FEED_GC_MS });
/** Polls /api/live every 15 s so a page can always discover new live content. `useLiveHot` in a relevant live component adds a shared 3 s timer through `LiveHotPoller`. Starts from the last body kept on the device (`live-cache.ts`), which counts as stale, so the fresh one is asked for at once. */
export const liveQuery = queryOptions({ queryKey: ["live-scores"], queryFn: loadLive, refetchInterval: LIVE_TTL_MS, staleTime: LIVE_SCORE_TTL_MS, gcTime: FEED_GC_MS, placeholderData: (p: any) => p,
  initialData: () => readLive()?.body, initialDataUpdatedAt: () => readLive()?.t });

/** Polls /api/inplay every ~15 s (the function caches the same interval). Used only while a priced match is on, see `useInplayLines`. */
export const inplayQuery = queryOptions({ queryKey: ["inplay-lines"], queryFn: () => loadInplay(), refetchInterval: LIVE_TTL_MS, staleTime: LIVE_TTL_MS, gcTime: FEED_GC_MS, retry: false });

/** A match's in-play line histories, re-read every ~15 s while it is on. */
export const trailQuery = (a: string, b: string, start: string, live: boolean) =>
  queryOptions({ queryKey: ["trail", a, b, start], queryFn: () => loadTrail(a, b, start), enabled: !!a && !!b && !!start, refetchInterval: live ? LIVE_TTL_MS : false, staleTime: live ? LIVE_TTL_MS : 5 * 60_000, gcTime: FEED_GC_MS, retry: false });

/** A match's logged source prices, re-read every ~15 s while it is on (a finished match's history does not change). */
// `open`: the graph is on screen. A closed one is read once (is there anything to open?) and never again until it is opened.
export const marketQuery = (a: string, b: string, start: string, live: boolean, id = "", open = true) =>
  queryOptions({ queryKey: ["market", a, b, start, id], queryFn: () => loadMarket(a, b, start, id), enabled: !!a && !!b && !!start, refetchInterval: live && open ? LIVE_TTL_MS : false, staleTime: !open ? Infinity : live ? LIVE_TTL_MS : 5 * 60_000, gcTime: FEED_GC_MS, retry: false });

/** The first and latest logged match odds of a live match, for the tape under the header: read once a visit (the current price is on the live body already). */
export const oddsOpenQuery = (a: string, b: string, start: string, id = "") =>
  queryOptions({ queryKey: ["market-open", a, b, start, id], queryFn: () => loadMarket(a, b, start, id, true), enabled: !!a && !!b && !!start, staleTime: Infinity, gcTime: FEED_GC_MS, retry: false });

/** The match-state table: one phase per match, refreshed by a job every few minutes. A body older than `STATE_MAX_AGE_MS` is not trusted (see `freshState`). */
export const stateQuery = queryOptions({ queryKey: ["match-state"], queryFn: loadState, refetchInterval: 30_000, staleTime: 30_000, retry: false });
export const STATE_MAX_AGE_MS = 20 * 60_000;
/** The state doc when it exists and was written recently, else null. */
export const freshState = (doc: any, now = Date.now()) => (doc?.updatedAt && now - Date.parse(doc.updatedAt) <= STATE_MAX_AGE_MS ? doc : null);

/** Starts the feeds before the data files and the page code have loaded (they need nothing from either), so they are in by the time the home page mounts instead of starting then. Live scores feed Fancy and player props too (`/fancy`, `/props`, a fixture page). */
export function prefetchFeeds(client: QueryClient, path: string) {
  void client.prefetchQuery(linesQuery);
  const live = path === "/" || path.startsWith("/fancy") || path.startsWith("/props") || path.startsWith("/fixture");
  if (path === "/") void client.prefetchQuery(railQuery);
  if (live) void client.prefetchQuery(liveQuery);
}
