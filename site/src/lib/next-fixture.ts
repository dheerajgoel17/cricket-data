/* eslint-disable @typescript-eslint/no-explicit-any */
/** How long a started match can still be on: a Test or first-class match spans days, anything else a day at most. */
const ON_FOR_MS = (f: any) => (/^(Test|FC)$/i.test(String(f?.fmt || "")) ? 6 * 864e5 : 18 * 36e5);

const startMs = (f: any) => {
  const s = String(f?.start || "");
  return Date.parse(s.length > 10 ? s : `${s}T00:00:00`);
};

/**
 * The fixture a team or ground page leads with: the match on now (started, not completed, inside its usual length), else the
 * earliest one still to start. A schedule's `Completed` match never counts. `mine` picks the fixtures of this team or ground.
 */
export function currentOrNext<T>(list: T[] | null | undefined, mine: (f: T) => boolean, now = Date.now()): T | null {
  let best: T | null = null, bestMs = Infinity;
  for (const f of list || []) {
    if (!mine(f) || (f as any).status === "Completed") continue;
    const ms = startMs(f);
    if (!Number.isFinite(ms) || ms + ON_FOR_MS(f) < now) continue;
    if (ms < bestMs) { best = f; bestMs = ms; }
  }
  return best;
}

/** True once the fixture's start has passed (the page calls it "This match" rather than "Next match"). */
export const hasStarted = (f: any, now = Date.now()) => startMs(f) <= now;
