// One 3 s timer for mobile screens that are actually showing live content.
// The ordinary live query polls at 15 s when no relevant match is visible; this only adds the fast path while a
// component calls useLiveHot(true). That keeps discovery (upcoming -> live, new markets, recovery) on the normal
// interval and avoids upgrading every page to 3 s merely because some match, elsewhere, is live.
import { useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { LIVE_SCORE_TTL_MS } from "@cricket/engine/live.js";

let hot = 0;
const waiters = new Set<() => void>();
const notify = () => waiters.forEach((wake) => wake());

/** Mark a mount as showing a live match. The returned stop is idempotent and balances StrictMode remounts. */
export function registerLiveHot(): () => void {
  hot += 1;
  notify();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    hot = Math.max(0, hot - 1);
    notify();
  };
}

/** Mark this mount as showing a live match. */
export function useLiveHot(active: boolean): void {
  useEffect(() => (active ? registerLiveHot() : undefined), [active]);
}

/** Read-only count, exported for tests and diagnostics only. */
export function liveHotCount(): number {
  return hot;
}

function subscribe(callback: () => void) {
  waiters.add(callback);
  return () => waiters.delete(callback);
}

const hidden = () => AppState.currentState === "background" || AppState.currentState === "inactive";

/**
 * Mounted once by the app. It invokes the existing live query at the score cadence only while at least one
 * relevant component has registered. It never replaces the query's normal 15 s refetch or initial fetch, so a
 * screen with no live content can still discover a later live match. Backgrounded apps stop polling; becoming
 * active again does one immediate catch-up then resumes at 3 s.
 */
export function LiveHotPoller() {
  const count = useSyncExternalStore(subscribe, liveHotCount, () => 0);
  const qc = useQueryClient();

  useEffect(() => {
    if (!count) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const stop = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    };
    const run = async () => {
      if (stopped || hidden()) return;
      try {
        await qc.refetchQueries({ queryKey: ["live-scores"], exact: true });
      } catch {
        // The normal query error state (and its retry/backoff) owns display. The next tick still retries.
      }
    };
    const schedule = () => {
      stop();
      if (stopped || hidden()) return;
      timer = setTimeout(async () => {
        await run();
        schedule();
      }, LIVE_SCORE_TTL_MS);
    };
    const kick = () => {
      stop();
      void run().finally(schedule);
    };
    const onAppState = (state: string) => {
      if (state === "active") kick();
      else stop();
    };

    schedule();
    const sub = AppState.addEventListener("change", onAppState);
    return () => {
      stopped = true;
      stop();
      sub.remove();
    };
  }, [count, qc]);

  return null;
}
