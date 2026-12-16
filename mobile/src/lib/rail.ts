/* eslint-disable @typescript-eslint/no-explicit-any */
// The Home rail's order, built from the shared pieces: engine matching (`live.js`, `lines.js`) and the ranking in site/src/lib/priority.ts.
// The composition below mirrors `usePricedFixtures` (site/src/hooks/useEngine.ts) and `useHomeRail` (site/src/hooks/useHomeRail.ts), which are
// React hooks and cannot be imported. Phase 1 moves it into the engine so there is one copy; until then a change to those two files needs the same change here.
import { fixtureInBooks, bookFixtures, homeRailLive, liveForFixture, teamTotalsPresent } from "@cricket/engine/live.js";
import { keepMsFor } from "@cricket/engine/lines.js";
import { seriesChips as sharedSeriesChips } from "@cricket/engine/props-view.js";
import { countPhases, phaseOf, pickHomePhase, type HomePhase } from "@site/lib/home-phase";
import { arrangeFixtures, DEFAULT_RAIL, rankFixtures, type RailConfig } from "@site/lib/priority";

/** Upcoming priced matches this far ahead stay on the rail. */
export const SHOW_AHEAD_MS = 10 * 86400e3;
/** Display-only extra: on a quiet day, finished limited-overs matches stay up to 4 days so the rail is not bare. */
const QUIET_FILL_MS = 96 * 3600e3;

export const fixtureStart = (f: { start: string }) => (f.start.length > 10 ? new Date(f.start) : new Date(`${f.start}T12:00:00`));

const startedSince = (f: any, ms: number, now: number) => (f.start.length > 10 ? f.start : `${f.start}T23:59Z`) >= new Date(now - ms).toISOString();

/** A multi-day match the schedule calls "Completed" at the close of a day, with no result yet, is still on. */
const betweenDays = (f: any, now: number) => (f.fmt === "Test" || f.fmt === "FC") && f.status === "Completed" && !String(f.result || "").trim() && startedSince(f, keepMsFor(f.fmt), now);

/**
 * A fixture's state: the live feed's word for it when it has one, else what the schedule file says. `started` is a match whose start has passed with no result and no word that play is
 * on (the builder publishes `status: "Started"` for a priced match neither the schedule nor the live feed lists): shown as started with no score, never as live.
 */
export type FixtureState = "live" | "started" | "final" | "upcoming";
export const fixtureState = (f: any, live?: string, now = Date.now()): FixtureState =>
  live === "live" || live === "final" ? live : f.status === "Completed" ? (betweenDays(f, now) ? "live" : "final") : f.status === "Live" ? "live" : f.status === "Started" ? "started" : "upcoming";
/** A match that has begun and has no result keeps its place among the ones in play whether or not a score is available. */
const begun = (s: string) => s === "live" || s === "started";

export function shownFixtures(fx: any[], stateOf: (f: any) => string, inBooks: (f: any) => boolean = () => true, now = Date.now()) {
  const active = fx.filter((f) => stateOf(f) !== "final" && (startedSince(f, 12 * 3600e3, now) || (begun(stateOf(f)) && startedSince(f, keepMsFor(f.fmt), now))) && inBooks(f));
  const window = active.length >= 3 ? keepMsFor("T20") : QUIET_FILL_MS;
  // `inBooks` / showable applies to finished too (priced + scores), not only active rows.
  const finished = fx.filter((f) => stateOf(f) === "final" && startedSince(f, Math.max(window, keepMsFor(f.fmt)), now) && inBooks(f));
  return [...active, ...finished].sort((x, y) => (x.start < y.start ? -1 : x.start > y.start ? 1 : 0));
}

/** Finished matches the rail still shows: 24 hours from the start (6 days for a Test). Newest first. */
export const keepFinished = (finished: any[], now = Date.now()) =>
  finished.filter((f) => Date.parse(f.start) > now - keepMsFor(f.fmt)).sort((a, b) => Date.parse(b.start) - Date.parse(a.start));

// What the page says when a bucket is empty (site/src/components/app/home-phase-bar.tsx).
export const EMPTY_PHASE: Record<HomePhase, { title: string; body: string }> = {
  live: { title: "Nothing in play", body: "Pre-match lists the next games with priced lines." },
  pre: { title: "No pre-match props yet", body: "Lines usually land a few hours before the toss." },
  final: { title: "No resulted matches", body: "Finished priced games stay listed for a day after the start." },
};

export interface RailItem { fixture: any; state: FixtureState; live: any | null; noProps: boolean }

/**
 * The rail in display order: matches in play, then those starting within 24 hours, then later games up to 10 days, then finished ones (`rankFixtures` / `arrangeFixtures`).
 * Books-priced, then the live matches nobody prices (`noProps`). Finished rows need live/board team totals. Live/started with a session interruption or still
 * inside the keep window stay without totals (toss/rain delay, pre-first-ball). Upcoming priced stays.
 */
export function buildRail({ fixtures, lines, live, rail = DEFAULT_RAIL, home = null, now = Date.now() }: { fixtures: any[]; lines: any; live: any; rail?: RailConfig; home?: string | null; now?: number }): RailItem[] {
  const feed = feedOf(lines);
  // the ranking asks for a fixture's state many times, and each ask looks through the live matches: once per fixture is enough
  const liveHit = new Map<any, any>(), states = new Map<any, FixtureState>();
  const liveOf = (f: any) => { if (!liveHit.has(f)) liveHit.set(f, liveForFixture(live, f)); return liveHit.get(f); };
  const stateOf = (f: any): FixtureState => { let s = states.get(f); if (!s) { s = fixtureState(f, liveOf(f)?.status, now); states.set(f, s); } return s; };
  const hasPrices = (f: any) => { const hit = liveOf(f); return (hit?.status === "live" && !!hit.inplayPriced) || fixtureInBooks(feed, f); };
  const showable = (f: any) => {
    const hit = liveOf(f);
    if (!hasPrices(f)) return hit?.status === "live";
    const st = stateOf(f);
    if (st === "upcoming") return true;
    if (hit?.session || ((st === "live" || st === "started") && startedSince(f, keepMsFor(f.fmt), now))) return true;
    return teamTotalsPresent(hit);
  };
  const list = shownFixtures(fixtures, stateOf, showable, now);
  const ranked = rankFixtures(list, home, stateOf, rail);
  // matches with prices first; the live ones nobody prices follow them, ordered the same way
  const priced = ranked.filter(hasPrices);
  const arranged = arrangeFixtures(keepFinished(priced.filter((f) => stateOf(f) === "final"), now).concat(priced.filter((f) => stateOf(f) !== "final")), stateOf, home, rail, now)
    .concat(arrangeFixtures(ranked.filter((f) => !hasPrices(f) && stateOf(f) === "live"), stateOf, home, rail, now));
  const upcoming = new Set(arranged.filter((f) => stateOf(f) === "upcoming" && Date.parse(f.start) < now + SHOW_AHEAD_MS));
  const shown = arranged.filter((f) => {
    const state = stateOf(f);
    if (state === "upcoming") return upcoming.has(f);
    if (state === "live") {
      const hit = liveOf(f);
      if (hit && !homeRailLive(hit)) return false;
    }
    return true;
  });
  // Match the price eligibility used by the web fixture page.
  const matchOf = (f: any) => { const hit = liveOf(f); return hit && (hit.status === "live" || hasPrices(f)) ? hit : null; };
  return shown.map((f) => ({ fixture: f, state: stateOf(f), live: matchOf(f), noProps: !hasPrices(f) }));
}

/** The series chips for the matches under a bucket (the shared `seriesChips`): a series the books price first, then by matches. */
export const seriesChips = (items: RailItem[], nameOf: (f: any) => string): [string, number][] => sharedSeriesChips(items, (i: RailItem) => nameOf(i.fixture), (i: RailItem) => !i.noProps);

// the fixtures the books price, worked out once per books file (it is asked for once per card)
let lastFeed: { lines: any; feed: ReturnType<typeof bookFixtures> } | null = null;
const feedOf = (lines: any) => (lastFeed && lastFeed.lines === lines ? lastFeed.feed : (lastFeed = { lines, feed: bookFixtures(lines) }).feed);

/** The live feed's match for a fixture, kept only when the books price it too (as the site's `useLiveMatch`). */
export function liveMatchFor(live: any, lines: any, f: any) {
  const feed = feedOf(lines), hit = liveForFixture(live, f);
  return hit && (hit.status === "live" || hit.inplayPriced || !feed.length || fixtureInBooks(feed, f)) ? hit : null;
}

/**
 * Which games Home shows under In play / Pre-match / Resulted (site Home): priced games, and under In play the unpriced live ones after them.
 * `asked` is the bucket the viewer tapped; with none, the first that holds anything.
 */
export function phaseView(items: RailItem[], asked?: HomePhase) {
  const listed = items.filter((i) => !i.noProps || i.state === "live");
  const counts = countPhases(listed, (i) => phaseOf(i.state));
  const phase = pickHomePhase(counts, asked);
  return { counts, phase, shown: listed.filter((i) => phaseOf(i.state) === phase) };
}
