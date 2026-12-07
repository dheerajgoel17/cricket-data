/* eslint-disable @typescript-eslint/no-explicit-any */
import { seriesKey, upcomingEvents } from "@cricket/engine/tournament.js";
import { norm } from "@cricket/engine/util.js";
import { seriesName } from "@/lib/format";

/** A competition a search text names: an event in the data (`e`), or a tournament only the schedule has yet (`key`, its seriesKey). */
export type LeagueHit = { e?: number; key?: string; name: string };

/** The event indices in the Resolver's answer, whichever shape it has (`{ idx }` or the older bare array). Never throws. */
function indices(rz: { event?: (text: string) => unknown }, text: string, limit: number): number[] {
  const e = rz.event?.(text) as { idx?: unknown } | unknown[] | null | undefined;
  const idx = Array.isArray(e) ? e : e && typeof e === "object" ? (e as { idx?: unknown }).idx : undefined;
  return Array.isArray(idx) ? (idx as number[]).slice(0, limit) : [];
}

/**
 * The competitions a search text names, the Resolver's events first, then the schedule's series (a tournament that has not started, or a
 * season whose own name the data does not carry yet). A fixture series that meets an event by `seriesKey` is that event, never a second league.
 */
export function leaguesOf(rz: { event?: (text: string) => unknown }, store: { events?: string[] } | undefined, fixtures: any[] | undefined, text: string, limit = 4, now = Date.now()): LeagueHit[] {
  const events = store?.events ?? [];
  const out: LeagueHit[] = [], seen = new Set<string>();
  const add = (hit: LeagueHit) => {
    if (out.length >= limit) return;
    const k = hit.e != null ? `e:${hit.e}` : `k:${hit.key}`;
    if (seen.has(k)) return;
    seen.add(k); out.push(hit);
  };
  for (const e of indices(rz, text, limit)) if (Number.isInteger(e) && e >= 0 && e < events.length) add({ e, name: events[e] });

  const q = norm(text);
  if (q.length < 3) return out;
  const eventOf = new Map<string, number>();
  events.forEach((name, e) => { const k = name ? seriesKey(name) : ""; if (k && !eventOf.has(k)) eventOf.set(k, e); });
  const list = fixtures ?? [];
  const seenSeries = new Set<string>();
  let due: Set<string> | null = null;
  for (const f of list) {
    const series = typeof f?.series === "string" ? f.series : "";
    const key = series ? seriesKey(series, f.gender === "female") : "";
    if (!key || seenSeries.has(key) || !norm(series).includes(q)) continue;
    const e = eventOf.get(key);
    if (e == null) {
      // a series with no event is only a league while it is on the schedule now: a finished or long-past one is not "upcoming"
      due ??= new Set(upcomingEvents(store ?? {}, list, { now }).map((x) => x.key));
      if (!due.has(key)) continue;
    }
    seenSeries.add(key);
    add(e != null ? { e, name: events[e] } : { key, name: seriesName(f) });
  }
  return out;
}
