/**
 * Live pulse, pure part (no React): how many rings, when each one starts and how its keyframes read.
 * Adapted from Solarin Johnson's "Online Pulse" (see `live-pulse.tsx`): N rings, each started one step after the one before, each lasting `levels * step`,
 * so the rings stay evenly spaced forever.
 */

export type PulseRing = { delayMs: number; durationMs: number };

/** The schedule of `levels` rings: ring i starts i steps in and runs `levels` steps, looping. Never fewer than one ring. */
export function pulseRings(levels: number, stepMs: number): PulseRing[] {
  const n = Math.max(1, Math.floor(levels));
  return Array.from({ length: n }, (_, i) => ({ delayMs: i * stepMs, durationMs: n * stepMs }));
}

/** CSS-animation keyframes of one ring: it starts at the dot's size at `from` opacity and spreads to `scale` times as wide while fading to nothing. */
export function ringKeyframes(from: number, scale: number) {
  return { from: { opacity: from, transform: [{ scale: 1 }] }, to: { opacity: 0, transform: [{ scale }] } };
}
