import { useEffect, useState } from "react";

/**
 * The current time, refreshed every `ms` (the cards' "Starts in 2h" counts down). `paused` stops the timer (a screen the user has left must not keep re-rendering every
 * second); the time is brought up to date as soon as it starts again.
 */
export function useNow(ms = 30_000, paused = false): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (paused) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms, paused]);
  return now;
}
