/** Pre-match vs In-play line lists on fixture Props / Match Fancy (and home when a match chip is selected). Not the home rail's match-phase bar. */
export type LinePhase = "inplay" | "pre";

export const LINE_PHASES: [LinePhase, string][] = [
  ["inplay", "In-play"],
  ["pre", "Pre-match"],
];

export function isLinePhase(v: unknown): v is LinePhase {
  return v === "inplay" || v === "pre";
}

/** Honour a requested phase; default In-play when any live rows remain, else Pre-match. */
export function pickLinePhase(hasInplay: boolean, requested?: string | null): LinePhase {
  if (isLinePhase(requested)) {
    if (requested === "inplay" && !hasInplay) return "pre";
    return requested;
  }
  return hasInplay ? "inplay" : "pre";
}
