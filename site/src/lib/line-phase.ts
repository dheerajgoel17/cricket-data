/** Pre-match vs In-play line lists on fixture Props / Match Fancy (and home when a match chip is selected). Not the home rail's match-phase bar. */
export type LinePhase = "inplay" | "pre";

export const LINE_PHASES: [LinePhase, string][] = [
  ["inplay", "In-play"],
  ["pre", "Pre-match"],
];

export function isLinePhase(v: unknown): v is LinePhase {
  return v === "inplay" || v === "pre";
}

/** Honour a requested phase; else In-play when `auto` (by default: when any live rows remain), else Pre-match. */
export function pickLinePhase(hasInplay: boolean, requested?: string | null, auto = hasInplay): LinePhase {
  if (isLinePhase(requested)) {
    if (requested === "inplay" && !hasInplay) return "pre";
    return requested;
  }
  return hasInplay && auto ? "inplay" : "pre";
}

/**
 * Whether In-play is the tab to open on: a line is offered now, or there is nothing pre-match to show instead. Once a line has been open under `key` it stays
 * so (`seen`, the caller's), or the tab would flip each time the books pause between overs.
 */
export function opensInplay(seen: Set<string>, key: string, open: number, pre: number): boolean {
  if (open > 0) seen.add(key);
  return seen.has(key) || pre === 0;
}
