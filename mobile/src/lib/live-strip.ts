/* eslint-disable @typescript-eslint/no-explicit-any */
import { scoreLabel, teamScore } from "@cricket/engine/live.js";
import { cardModel } from "@/lib/card";
import type { RailItem } from "@/lib/rail";

export interface LiveStripModel { id: string; sides: { name: string; score: string }[]; more: number }

/**
 * The one match the live strip above the dock shows: the first match in play on the Home rail (so it is the match Home leads with: region, then importance), with each side's score.
 * `more` is how many other matches in play the rail holds. Null when none is.
 */
export function liveStrip(items: Pick<RailItem, "fixture" | "live">[]): LiveStripModel | null {
  const on = items.filter((it) => it.fixture?.id && cardModel(it).live);
  if (!on.length) return null;
  const { fixture: f, live } = on[0];
  return { id: f.id, sides: [f.a, f.b].map((name: string) => ({ name, score: scoreLabel(teamScore(live, name)) })), more: on.length - 1 };
}
