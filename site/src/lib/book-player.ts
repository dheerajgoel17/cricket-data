export type ResolvedPlayer = { pid: string; name: string; team: string; idx: number };

/** How much a player's own side (and, reversed, the other side) moves a name hit; the resolver already adds its own +3 for a team it is asked about. */
const SIDE = 3;

/**
 * Link a book's spelling of a player ("Yasir Ali") to one of our players for a fixture, given its two sides.
 * Every name hit (the resolver's own bar: score 8) from either side is ranked together: its score, plus a bonus when the player
 * belongs to that side, minus the same when he belongs to the other side. So a namesake of another team (Bangladesh A's "Yasir Ali",
 * Spain's) cannot take the name and file it under the wrong side, while a strong name hit from a franchise player still wins over a
 * weak hit that merely shares the side. The audit over every priced name (501 on 2026-12-01) went from 25 wrong links to 17.
 */
export function resolveBookPlayer(
  name: string,
  sides: string[],
  rz: { players: (text: string, opts?: Record<string, unknown>, limit?: number) => { idx: number; score: number }[] },
  store: { P: { id: string[]; nm: string[]; tm?: number[] } },
  teamIdx: (team: string) => number,
): ResolvedPlayer | null {
  const tis = sides.map(teamIdx);
  let best: { score: number; idx: number; side: string } | null = null;
  let unfiltered = false; // sides with no team index search the same unfiltered way once, not once per side
  sides.forEach((side, k) => {
    const ti = tis[k], other = sides.length === 2 ? tis[1 - k] : -1;
    if (ti < 0) { if (unfiltered) return; unfiltered = true; }
    for (const h of rz.players(name, ti >= 0 ? { team: ti } : {}, 8)) {
      if (h.score < 8) continue;
      const tm = store.P.tm?.[h.idx];
      const score = h.score + (ti >= 0 && tm === ti ? SIDE : 0) - (other >= 0 && tm === other ? SIDE : 0);
      if (!best || score > best.score) best = { score, idx: h.idx, side };
    }
  });
  const hit = best as { idx: number; side: string } | null;
  return hit ? { pid: store.P.id[hit.idx], name: store.P.nm[hit.idx], team: hit.side, idx: hit.idx } : null;
}
