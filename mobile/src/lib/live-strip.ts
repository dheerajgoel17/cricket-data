import { bookFixtures, fixtureInBooks, liveForFixture, scoreLabel, teamScore } from "@cricket/engine/live.js";

export interface LiveStripModel { id: string; sides: { name: string; score: string }[]; more: number }

/**
 * The one match the live strip above the dock shows: the first match the live feed calls live that the schedule also lists (so a tap can open its page), with each side's score.
 * Matches the books price come first (as on the Home rail), then the rest in the feed's order. `more` is how many other matches are in play. Null when nothing is.
 */
export function liveStrip(live: any, fixtures: any[] | undefined, lines?: any): LiveStripModel | null {
  const on = (live?.matches || []).filter((m: any) => m.status === "live");
  if (!on.length || !fixtures?.length) return null;
  const feed = bookFixtures(lines);
  const hits = on.map((m: any) => ({ m, f: fixtures.find((x: any) => x.id && liveForFixture({ matches: [m] }, x)) })).filter((h: any) => h.f);
  const priced = ({ m, f }: any) => (m.inplayPriced || fixtureInBooks(feed, f) ? 0 : 1);
  hits.sort((a: any, b: any) => priced(a) - priced(b)); // stable: ties keep the feed's order
  if (!hits.length) return null;
  const { m, f } = hits[0];
  return { id: f.id, sides: [f.a, f.b].map((name: string) => ({ name, score: scoreLabel(teamScore(m, name)) })), more: on.length - 1 };
}
