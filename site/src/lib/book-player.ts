/* eslint-disable @typescript-eslint/no-explicit-any */
export type ResolvedPlayer = { pid: string; name: string; team: string; idx: number };

/** How much a player's own side (and, reversed, the other side) moves a name hit; the resolver already adds its own +3 for a team it is asked about. */
const SIDE = 3;

/** A side named as a women's team ("Pakistan Women", "India A W"): only a woman can be meant. A side with no such mark says nothing, so it is not filtered. */
const WOMEN = /\(w\)|\bwomen(?:'s|s)?\b|\sw$/i;

/**
 * Link a book's spelling of a player ("Yasir Ali") to one of our players for a fixture, given its two sides.
 * Every name hit (the resolver's own bar: score 8) from either side is ranked together: its score, plus a bonus when the player
 * belongs to that side, minus the same when he belongs to the other side. So a namesake of another team (Bangladesh A's "Yasir Ali",
 * Spain's) cannot take the name and file it under the wrong side, while a strong name hit from a franchise player still wins over a
 * weak hit that merely shares the side. The audit over every priced name (501 on 2026-12-01) went from 25 wrong links to 17.
 * In a women's match no man is a candidate ("M Ali" for Pakistan Women is Muneeba Ali, never Moeen Ali), and each side is its women's team.
 */
export function resolveBookPlayer(
  name: string,
  sides: string[],
  rz: { players: (text: string, opts?: Record<string, unknown>, limit?: number) => { idx: number; score: number }[] },
  store: { P: { id: string[]; nm: string[]; tm?: number[]; g?: number[] }; teams?: { n: string; g?: number }[] },
  teamIdx: (team: string) => number,
  /** Players who cannot be meant. */
  skip?: (idx: number) => boolean,
): ResolvedPlayer | null {
  const women = sides.some((s) => WOMEN.test(s));
  // the caller finds a team by its name alone, which gives the men's side of that name
  const tis = sides.map((side) => {
    const ti = teamIdx(side), found = store.teams?.[ti];
    return women && found ? store.teams!.findIndex((t) => t.g === 1 && t.n === found.n) : ti;
  });
  let best: { score: number; idx: number; side: string } | null = null;
  let unfiltered = false; // sides with no team index search the same unfiltered way once, not once per side
  sides.forEach((side, k) => {
    const ti = tis[k], other = sides.length === 2 ? tis[1 - k] : -1;
    if (ti < 0) { if (unfiltered) return; unfiltered = true; }
    // a women's match asks for more hits, so men of the same surname cannot crowd her out of the list
    for (const h of rz.players(name, ti >= 0 ? { team: ti } : {}, women ? 50 : 8)) {
      if (h.score < 8 || (women && store.P.g && store.P.g[h.idx] !== 1) || skip?.(h.idx)) continue;
      const tm = store.P.tm?.[h.idx];
      const score = h.score + (ti >= 0 && tm === ti ? SIDE : 0) - (other >= 0 && tm === other ? SIDE : 0);
      if (!best || score > best.score) best = { score, idx: h.idx, side };
    }
  });
  const hit = best as { idx: number; side: string } | null;
  return hit ? { pid: store.P.id[hit.idx], name: store.P.nm[hit.idx], team: hit.side, idx: hit.idx } : null;
}

/** The live source's own id for a name on its card, from that match's squads, card and player list; "" when none, or two players share the name. */
export function sourceIdOf(match: any, name: string): string {
  const rows = [
    ...(match?.players || []),
    ...(match?.squads || []).flatMap((s: any) => s.players || []),
    ...(match?.card || []).flatMap((i: any) => [...(i.xi || []), ...(i.batters || []), ...(i.bowlers || [])]),
  ];
  const ids = new Set(rows.filter((p: any) => p?.id && p.name === name).map((p: any) => String(p.id)));
  return ids.size === 1 ? [...ids][0] : "";
}

/**
 * The player a scorecard names. The source's id decides (the player-identity table); the name is only the fallback, and it can then never land on a player
 * the table already ties to a different source id ("Thomas Rogers", id 204, is not the Tom Rogers who holds another).
 */
export function resolveCardPlayer(
  name: string,
  sides: string[],
  match: any,
  identity: { pidOf: (sid: string) => string; sourceOf: (pid: string) => string } | null | undefined,
  rz: Parameters<typeof resolveBookPlayer>[2],
  store: Parameters<typeof resolveBookPlayer>[3],
  teamIdx: (team: string) => number,
): ResolvedPlayer | null {
  const sid = sourceIdOf(match, name), pid = sid ? identity?.pidOf(sid) : "";
  const idx = pid ? store.P.id.indexOf(pid) : -1;
  if (idx >= 0) return { pid: store.P.id[idx], name: store.P.nm[idx], team: sides[0] || "", idx };
  const taken = sid && identity ? (i: number) => { const own = identity.sourceOf(store.P.id[i]); return !!own && own !== sid; } : undefined;
  return resolveBookPlayer(name, sides, rz, store, teamIdx, taken);
}
