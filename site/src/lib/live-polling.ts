// One 3 s timer for live screens that are actually showing live content.
// The ordinary live query polls at 15 s when no relevant match is visible; this only adds the fast path while a
// component calls useLiveHot(true). That keeps discovery (upcoming -> live, new markets, recovery) on the normal
// interval and avoids upgrading every page to 3 s merely because some match, elsewhere, is live.
import { useEffect, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { LIVE_SCORE_TTL_MS } from "@cricket/engine/live.js";

let hot = 0;
const waiters = new Set<() => void>();
const notify = () => waiters.forEach((wake) => wake());

/** Mark this mount as showing a live match. Effects balance on unmount and in StrictMode, so mount/remount is safe. */
export function useLiveHot(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    hot += 1;
    notify();
    return () => {
      hot = Math.max(0, hot - 1);
      notify();
    };
  }, [active]);
}

/** Read-only count, exported for tests and diagnostics only. */
export function liveHotCount(): number {
  return hot;
}

function subscribe(callback: () => void) {
  waiters.add(callback);
  return () => waiters.delete(callback);
}

const hidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";
const offline = () => typeof navigator !== "undefined" && navigator.onLine === false;

/**
 * Mounted once by the app. It invokes the existing live query at the score cadence only while at least one
 * relevant component has registered. It never replaces the query's normal 15 s refetch or initial fetch, so a
 * page with no live content can still discover a later live match. Hidden tabs stop polling; returning
 * visible or regaining the network does one immediate catch-up then resumes at 3 s.
 */
export function LiveHotPoller() {
  const count = useSyncExternalStore(subscribe, liveHotCount, () => 0);
  const qc = useQueryClient();

  useEffect(() => {
    if (!count || typeof window === "undefined" || typeof document === "undefined") return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const stop = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    };
    const run = async () => {
      if (stopped || hidden() || offline()) return;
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
    const onVisibility = () => {
      if (hidden()) stop();
      else kick();
    };
    const onOnline = () => kick();

    schedule();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);
    return () => {
      stopped = true;
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
    };
  }, [count, qc]);

  return null;
}
