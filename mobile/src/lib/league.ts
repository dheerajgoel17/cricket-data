/* eslint-disable @typescript-eslint/no-explicit-any */
// A competition's page, as the site's LeaguePage works it out (site/src/pages/Markets.tsx, a React page): its matches, the format most of them were played in, its seasons, the sides'
// records, the summary markets and the latest results. Pure over the store.
import { MATCH_MARKETS, marketReport, selectMatches } from "@cricket/engine/markets.js";
import { upcomingEvents } from "@cricket/engine/tournament.js";
import { FORMATS } from "@cricket/engine/util.js";
import { num } from "@site/lib/format";
import { seriesName } from "@/lib/format";

/** A tournament only the schedule has: a series the match data has no event for yet (see the engine's `upcomingEvents`). */
export type UpcomingEvent = { key: string; name: string; start: string; tag: "live" | "soon" | ""; fixtures: any[] };

/** One chip of the Leagues tab: an event in the data (`e`) or a schedule-only tournament (`upcoming`). */
export type LeaguePick = { key: string; e?: number; name: string; tag: "live" | "soon" | ""; upcoming?: UpcomingEvent };

/** The chips: the featured leagues in their own order, the schedule-only ones after the last that is live or due and before the finished ones. */
export function leaguePicks(featured: { e: number; name: string; tag: "live" | "soon" | "" }[], upcoming: UpcomingEvent[]): LeaguePick[] {
  const picks: LeaguePick[] = featured.map((x) => ({ key: `e:${x.e}`, e: x.e, name: x.name, tag: x.tag }));
  const done = picks.findIndex((x) => !x.tag);
  picks.splice(done < 0 ? picks.length : done, 0, ...upcoming.map((x) => ({ key: `u:${x.key}`, name: x.name, tag: x.tag, upcoming: x })));
  return picks;
}

/** The schedule's competitions the data has no event for yet, live / nearest first. Needs only `store.events` (not the match rows). */
export function upcomingLeagues(store: any, fixtures: any[], now = Date.now()): UpcomingEvent[] {
  return (upcomingEvents(store, fixtures, { now }) as UpcomingEvent[])
    .map((x) => ({ ...x, name: seriesName(x.fixtures[0] ?? { series: x.name }) }));
}

/** Competitions with at least this many matches are listed. */
export const MIN_MATCHES = 8;

/** Every competition and how many matches it has, the biggest first. Needs `store.M` (matchesReady). */
export function competitions(store: any): [number, number][] {
  if (!store?.M) return [];
  const cnt = new Map<number, number>();
  for (let m = 0; m < store.n; m++) { const e = store.M.e[m]; if (e) cnt.set(e, (cnt.get(e) || 0) + 1); }
  return [...cnt.entries()].filter(([, c]) => c >= MIN_MATCHES).sort((a, b) => b[1] - a[1]);
}

/** Needs `store.M` (matchesReady). */
export function leagueData(store: any, e: number) {
  if (!store?.M) return null;
  const ms: number[] = [];
  for (let m = 0; m < store.n; m++) if (store.M.e[m] === e) ms.push(m);
  const fc = FORMATS.map(() => 0);
  for (const m of ms) fc[store.M.f[m]]++;
  const fmt = fc.indexOf(Math.max(...fc)), fmtName = FORMATS[fmt];
  const vm = selectMatches(store, { fmt, event: [e] });
  const seasons = [...new Set(ms.map((m) => store.M.d[m].slice(0, 4)))].sort().reverse();
  const tt = new Map<number, { n: number; w: number; l: number }>();
  for (const m of ms) for (const t of [store.M.a[m], store.M.b[m]]) {
    const r = tt.get(t) || { n: 0, w: 0, l: 0 };
    r.n++;
    if (store.M.w[m] === t) r.w++; else if (store.M.w[m] >= 0) r.l++;
    tt.set(t, r);
  }
  const teams = [...tt.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 40);
  const markets = ["match_runs", "match_sixes", "match_fours", "match_50s", "highest_over", "top_score"].map((k) => {
    const r = marketReport(store, vm, k);
    return { label: (MATCH_MARKETS as any)[k].label as string, median: num(r.summary.median) as string, mean: num(r.summary.mean) as string, n: r.n as number };
  });
  const results = ms.slice(-15).reverse().map((m) => {
    const inn = store.M.inn[m], sc = (i: number) => (inn[i] ? `${inn[i][1]}/${inn[i][2]}` : "–");
    return { m, date: store.M.d[m] as string, match: `${store.teamName(store.M.a[m], true)} v ${store.teamName(store.M.b[m], true)}`, venue: store.venueName(store.M.v[m]) as string, score: inn.length ? `${sc(0)} · ${sc(1)}` : "–", winner: store.M.w[m] >= 0 ? (store.teamName(store.M.w[m], true) as string) : "–" };
  });
  return { ms, fmtName, seasons, teams, tt, markets, results };
}
