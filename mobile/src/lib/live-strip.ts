/* eslint-disable @typescript-eslint/no-explicit-any */
import { scoreLabel, teamScore } from "@cricket/engine/live.js";
import { cardModel } from "@/lib/card";
import type { RailItem } from "@/lib/rail";

export interface LiveStripModel { id: string; sides: { name: string; score: string }[]; more: number }

export type LiveStripMatch = Omit<LiveStripModel, "more">;

/** Every match in play on the Home rail, in rail order (the order Home leads with: region, then importance), each with its sides' scores. The strip's pill is the first. */
export function liveStripList(items: Pick<RailItem, "fixture" | "live">[]): LiveStripMatch[] {
  return items.filter((it) => it.fixture?.id && cardModel(it).live).map(({ fixture: f, live }) => ({ id: f.id, sides: [f.a, f.b].map((name: string) => ({ name, score: scoreLabel(teamScore(live, name)) })) }));
}

/**
 * The one match the live strip above the dock shows: the first match in play on the Home rail (so it is the match Home leads with: region, then importance), with each side's score.
 * `more` is how many other matches in play the rail holds. Null when none is.
 */
export function liveStrip(items: Pick<RailItem, "fixture" | "live">[]): LiveStripModel | null {
  const all = liveStripList(items);
  return all.length ? { ...all[0], more: all.length - 1 } : null;
}
