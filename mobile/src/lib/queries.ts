import { withMoves } from "@cricket/engine/lines.js";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { AppState } from "react-native";
import { focusManager, queryOptions } from "@tanstack/react-query";
import { LIVE_SCORE_TTL_MS, LIVE_TTL_MS, mergeBoardLive } from "@cricket/engine/live.js";
import { API_TIMEOUT_MS, fetchWithin, forgetKept, getJson, peekJson } from "@/lib/net";
import { withKeptFallback } from "@/lib/kept-fallback";
import { loadInplay } from "@/lib/inplay";
import { readLive, saveLive } from "@/lib/storage";

const BOARD_SCORES_URL = "https://raw.githubusercontent.com/dheerajgoel17/cricket-data/main/value_bets/out/board_scores.json";
/** The board file changes a few times an hour: read it at most once a minute, and give up after 1.5 s (as the site does) so a slow read never holds the live scores. */
export const BOARD_EVERY_MS = 60_000;
export const BOARD_TIMEOUT_MS = 1_500;
let board: { t: number; body: any | null } | null = null;
export const resetBoardScores = () => { board = null; };
export async function loadBoardScores(now = Date.now()): Promise<any | null> {
  if (board && now - board.t < BOARD_EVERY_MS) return board.body;
  const body = await fetchWithin(BOARD_SCORES_URL, { headers: { "cache-control": "no-cache" } }, BOARD_TIMEOUT_MS, async (r) => (r.ok ? r.json() : null)).catch(() => undefined);
  if (body === undefined) return board?.body ?? null; // failed or slow: keep the last one, try again on the next poll
  board = { t: now, body };
  return body;
}

// Feeds the Home rail reads. Same cadence as the site: the fixture and book files are fresh for 10 minutes and the base /api/live poll is every 15 s; a visible live screen adds the shared 3 s path (`live-polling.ts`).
// Both start from the copy kept by the last launch when it is under 3 hours old (counted as stale, so the real one is asked for at once): the rail and the kept Hot rows paint while the request is out.
export const KEPT_MS = 3 * 60 * 60e3;
/** Keep shared feeds in memory after leaving a screen so back-navigation does not rebuild from empty (default react-query gc is ~5 min). */
export const FEED_GC_MS = 60 * 60_000;
export const fixturesQuery = queryOptions({
  queryKey: ["fixtures"], queryFn: (): Promise<any[]> => getJson("/data/fixtures.json"), staleTime: 10 * 60_000, gcTime: FEED_GC_MS,
  initialData: () => peekJson("/data/fixtures.json", KEPT_MS), initialDataUpdatedAt: 0,
});
export const linesQuery = queryOptions({
  // `withMoves` stamps the pre-match lines a book moved, as the site's `loadLines` does
  queryKey: ["lines"], queryFn: async (): Promise<any> => withMoves(await getJson("/data/lines.json")), staleTime: 10 * 60_000, gcTime: FEED_GC_MS,
  // Peek on Android too — without it the rail/props stay blank until network; matches.json is still never peeked.
  initialData: () => { const doc = peekJson("/data/lines.json", KEPT_MS); return doc && withMoves(doc); }, initialDataUpdatedAt: 0,
});

/** Team logos and player photos by name (crests on the cards); the flag is the fallback, so a failed load only costs the logo. */
/** Role, batting hand and bowling style per player (`lib/profile.ts`); the file is missing until the site has built it once, which only costs the profile line. */
export const profilesQuery = queryOptions({ queryKey: ["profiles"], queryFn: async (): Promise<any> => { try { return await getJson("/data/profiles.json"); } catch { return null; } }, staleTime: 60 * 60_000 });

// Starts from the copy kept by the last launch (so pictures paint at once, even offline) and never caches a failure as "no photos" for an hour (`withKeptFallback`).
export const photosQuery = queryOptions({
  queryKey: ["photos"],
  queryFn: (): Promise<any> => withKeptFallback(() => getJson("/data/photos.json"), () => peekJson("/data/photos.json", Infinity)),
  staleTime: 60 * 60_000, retry: 3,
  initialData: () => peekJson("/data/photos.json", KEPT_MS), initialDataUpdatedAt: 0,
});

/** Starts from the last body kept on the device (counted as stale, so the fresh one is asked for at once); a failed poll keeps what is on screen. */
/** Keeping the live scores on the device costs a write of the whole body: once every 30 s is enough for the next launch to paint from. */
export const LIVE_SAVE_EVERY_MS = 30_000;
let lastLive: { body: any; board: any; merged: any; saved: number } | null = null;
/**
 * The poll's answer: when neither the live body nor the board file changed (getJson hands back the very same object for an unchanged body), the very same merged object, so
 * nothing downstream re-renders or re-scores; it is kept on the device at most every 30 s.
 */
export function liveAnswer(body: any, boardDoc: any, now = Date.now(), save: (merged: any) => void = saveLive): any {
  if (lastLive && lastLive.body === body && lastLive.board === boardDoc) return lastLive.merged;
  const merged = mergeBoardLive(body, boardDoc);
  const due = !lastLive || now - lastLive.saved >= LIVE_SAVE_EVERY_MS;
  if (due) save(merged);
  lastLive = { body, board: boardDoc, merged, saved: due ? now : lastLive!.saved };
  return merged;
}
export const resetLiveAnswer = () => { lastLive = null; };
/** Polls /api/live every 15 s so a screen can always discover new live content. `useLiveHot` in a relevant live component adds a shared 3 s timer through `LiveHotPoller`. */
export const liveQuery = queryOptions({
  queryKey: ["live-scores"],
  queryFn: async (): Promise<any | null> => {
    try {
      const [body, boardDoc] = await Promise.all([getJson("/api/live"), loadBoardScores()]);
      return liveAnswer(body, boardDoc);
    } catch {
      // Soft-fail: keep MMKV / last good body so a bad poll does not blank the rail.
      forgetKept("/api/live"); // an error forces a full snapshot on the next poll
      return readLive()?.body ?? null;
    }
  },
  refetchInterval: LIVE_TTL_MS,
  staleTime: LIVE_SCORE_TTL_MS,
  gcTime: FEED_GC_MS,
  placeholderData: (p: any) => p,
  // Kept live paints scores at once; useLive({ defer }) only delays the network refetch on Android.
  initialData: () => readLive()?.body,
  initialDataUpdatedAt: () => readLive()?.t,
});

/** In-play lines (a batter's innings runs, a side's innings total, the other live markets) from /api/inplay: null when the route is down or has nothing. Polled every ~15 s, but only while a match is on (see `useLinesLive`). */
export const inplayQuery = queryOptions({
  queryKey: ["inplay-lines"],
  queryFn: () => loadInplay(),
  refetchInterval: LIVE_TTL_MS, staleTime: LIVE_TTL_MS, gcTime: FEED_GC_MS, retry: false,
});

/** Where each in-play line of a match has stood since it first appeared (/api/trail), re-read while it is on. */
export const trailQuery = (a: string, b: string, start: string, live: boolean) => queryOptions({
  queryKey: ["trail", a, b, start],
  queryFn: async (): Promise<any | null> => { try { return await getJson(`/api/trail?${new URLSearchParams({ a, b, start })}`); } catch { return null; } },
  enabled: !!a && !!b && !!start, refetchInterval: live ? LIVE_TTL_MS : false, staleTime: live ? LIVE_TTL_MS : 5 * 60_000, gcTime: FEED_GC_MS, retry: false,
});

/** Tipster feed from /api/tips (Telegram / X pollers → ingest → settle). */
export const tipsQuery = (q: { tipster?: string; status?: string; source?: string; from?: string; to?: string } = {}) => queryOptions({
  queryKey: ["tips", q.tipster || "", q.status || "", q.source || "", q.from || ""],
  queryFn: async (): Promise<any> => {
    const p = new URLSearchParams();
    if (q.tipster) p.set("tipster", q.tipster);
    if (q.status) p.set("status", q.status);
    if (q.source) p.set("source", q.source);
    if (q.from) p.set("from", q.from);
    if (q.to) p.set("to", q.to);
    p.set("limit", q.from ? "300" : "100");
    const qs = p.toString();
    try { return await getJson(`/api/tips${qs ? `?${qs}` : ""}`); }
    catch { return { tips: [], tipsters: [], error: "unavailable" }; }
  },
  refetchInterval: 60_000, staleTime: 30_000, gcTime: FEED_GC_MS, retry: false,
});

/**
 * The published history of every priced line (`/data/hot-rows.json`, built with the data: docs/PROJECT_GUIDE.md 5.11), so a cold start draws the props without the player files and the scoring pass.
 * Null when there is none or it is for another build of the data than `meta.json` names (its row numbers are positions in that build's player list); the lines are then scored on the phone.
 */
export const hotRowsQuery = queryOptions({
  queryKey: ["hot-rows-file"],
  queryFn: async (): Promise<any | null> => {
    try {
      const [meta, doc] = await Promise.all([getJson("/data/meta.json"), getJson("/data/hot-rows.json")]);
      return doc?.v === 1 && doc.build && doc.build === meta?.built_at && doc.rows && typeof doc.rows === "object" ? doc : null;
    } catch { return null; }
  },
  staleTime: 10 * 60_000, gcTime: FEED_GC_MS, retry: false,
});

/** The Home rail's published settings (`config/home_rail.json`, read at view time like the site's `loadRail`, so a change needs no release); null when it cannot be read, and the built-in ones apply. */
const RAIL_URL = "https://raw.githubusercontent.com/dheerajgoel17/cricket-data/main/config/home_rail.json";
export const railConfigQuery = queryOptions({
  queryKey: ["home-rail-config"],
  queryFn: async (): Promise<any | null> => { try { return await fetchWithin(RAIL_URL, { headers: { "cache-control": "no-cache" } }, API_TIMEOUT_MS, async (r) => (r.ok ? r.json() : null)); } catch { return null; } },
  staleTime: 10 * 60_000, gcTime: FEED_GC_MS, retry: false,
});

/** react-query on a phone: polling follows whether the app is in front, not a browser tab's focus. */
export function watchAppState(): () => void {
  const sub = AppState.addEventListener("change", (s) => {
    if (s === "active") forgetKept("/api/live"); // coming back is a reconnect: no conditional ask from the old session
    focusManager.setFocused(s === "active");
  });
  return () => sub.remove();
}

/** One match's logged source prices ({ match[], session[], lambi[] }); null when the route is down or the match has none. Polled while the match is on and the graph is `open`. */
/** Where a live match's odds stood when first logged (the tape's live entries), as the site's `oddsOpenQuery`. */
export const oddsOpenQuery = (a: string, b: string, start: string, id = "") =>
  queryOptions({
    queryKey: ["market-open", a, b, start, id],
    queryFn: async (): Promise<any | null> => { try { return await getJson(`/api/market?${new URLSearchParams({ a, b, start, ...(id ? { id } : {}), brief: "1" })}`); } catch { return null; } },
    enabled: !!a && !!b && !!start, staleTime: Infinity, gcTime: FEED_GC_MS, retry: false,
  });

/** Press on a fixture's Preview tab, from the site's `/api/match-news`. */
export const matchNewsQuery = (a: string, b: string, series: string) =>
  queryOptions({
    queryKey: ["fx-match-news", a, b, series],
    queryFn: (): Promise<any> => getJson(`/api/match-news?${new URLSearchParams({ a, b, ...(series ? { series } : {}) })}`),
    enabled: !!(a || b), staleTime: 10 * 60_000, retry: 1,
  });

export const marketQuery = (a: string, b: string, start: string, live: boolean, id = "", open = true) =>
  queryOptions({
    queryKey: ["market", a, b, start, id],
    queryFn: async (): Promise<any | null> => { try { return await getJson(`/api/market?${new URLSearchParams({ a, b, start, ...(id ? { id } : {}) })}`); } catch { return null; } },
    enabled: !!a && !!b && !!start, refetchInterval: live && open ? LIVE_TTL_MS : false, staleTime: !open ? Infinity : live ? LIVE_TTL_MS : 5 * 60_000, gcTime: FEED_GC_MS, retry: false,
  });
