/* eslint-disable @typescript-eslint/no-explicit-any */
import { withAgedHeld } from "@cricket/engine/inplay-lines.js";
import { getJson } from "@/lib/net";

/** How often the full in-play view (aged held rows) is read: the short view is the 15 s poll. */
const FULL_MS = 5 * 60e3;
/** Stop using the last full read when it is this old (its held lines have had time to leave the 20 h snapshot). */
const FULL_MAX_MS = 15 * 60e3;
let full: { t: number; doc: any } | null = null;
let inflight: Promise<any | null> | null = null;

/** Clear the slow full snapshot (tests, or a fresh session). */
export function resetInplayFull(): void { full = null; inflight = null; }

/** In-play lines: the short view every poll, the full read slowly so the aged rows the tables still show stay in the tables. */
export async function loadInplay(now = Date.now()): Promise<any | null> {
  if (inflight) return inflight;
  inflight = (async () => {
    const due = !full || now - full.t >= FULL_MS;
    const [shortDoc, fullDoc] = await Promise.all([
      getJson("/api/inplay?v=2").catch(() => null),
      due ? getJson("/api/inplay").catch(() => null) : Promise.resolve(null),
    ]);
    if (fullDoc && Array.isArray(fullDoc.matches)) full = { t: now, doc: fullDoc };
    const base = shortDoc || fullDoc || null;
    return base && full && now - full.t <= FULL_MAX_MS ? withAgedHeld(base, full.doc) : base;
  })().finally(() => { inflight = null; });
  return inflight;
}
