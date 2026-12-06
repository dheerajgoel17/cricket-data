/**
 * Loader maths, pure (no React): see `loader.tsx`, which credits the authors.
 * `arcDash` is the Spinner Arc's ring (Ritesh, reacticx): a circle whose stroke is dashed so one arc of `arcLength` is drawn and the rest is gap.
 * `dotDelays` is the Pulsing Loader's stagger (same author): each dot starts one step after the one before.
 */

/** The ring's radius (the stroke sits inside the box) and the dash pattern that draws an arc of `arcLength` along it; the gap is the rest of the circumference. */
export function arcDash(size: number, strokeWidth: number, arcLength: number) {
  const r = Math.max(1, size / 2 - strokeWidth / 2);
  const circumference = 2 * Math.PI * r;
  const arc = Math.min(Math.max(arcLength, 1), circumference - 1);
  return { r, circumference, dash: `${arc} ${circumference - arc}` };
}

/** Start delay of each of `count` dots (at least one), `stepMs` apart. */
export function dotDelays(count: number, stepMs: number): number[] {
  const n = Math.max(1, Math.floor(count));
  return Array.from({ length: n }, (_, i) => i * stepMs);
}
