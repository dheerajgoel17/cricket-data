/**
 * Pure maths of the Spoiler cover (tested in spoiler-math.test.ts).
 * Credit: the look and the rules are Blazej Kustra's "Telegram Spoiler" (github.com/blazejkustra/react-native-effects, MIT, via rnui.dev): a dense field of tiny sparks that wander on slow sines whose
 * whole-cycle counts divide the loop (no seam), and a tap that blows every spark away from the finger. His version is a native WGSL shader over a view-shot mask (not Skia, not usable here).
 * Ours: the same field drawn once as a few static SVG dot layers whose drift runs on the UI thread, so the cost is three animated nodes however much text is covered.
 */

/** Seconds per loop: every drift period below divides it. */
export const LOOP_S = 6;
/** Sparks per layer are capped so a long line cannot flood the SVG. */
export const MAX_SPARKS = 420;
export const LAYERS = 3;

/** Stable 0..1 hash of an integer pair (the field must not change between renders). */
export function hash01(a: number, b: number): number {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export type Spark = { x: number; y: number; r: number; o: number; layer: number };

/** One spark per `cell` px (about `density` of the cells carry one), jittered inside the cell, spread over `layers` layers; capped at `MAX_SPARKS` in total (the cell grows to fit). */
export function sparkField(w: number, h: number, cell = 2.4, density = 0.85, layers = LAYERS): Spark[] {
  if (!(w > 0) || !(h > 0)) return [];
  let c = cell;
  while (Math.ceil(w / c) * Math.ceil(h / c) * density > MAX_SPARKS * layers) c *= 1.25;
  const out: Spark[] = [];
  const cols = Math.ceil(w / c), rows = Math.ceil(h / c);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    if (hash01(i, j) > density) continue;
    out.push({ x: Math.min(w, (i + 0.15 + 0.7 * hash01(i + 91, j)) * c), y: Math.min(h, (j + 0.15 + 0.7 * hash01(i, j + 57)) * c), r: 0.45 + 0.35 * hash01(i + 7, j + 13), o: 0.55 + 0.45 * hash01(i + 31, j + 5), layer: (i + j * 3) % layers });
  }
  return out;
}

/** Drift of a layer at loop progress `p` (0..1): two sines with 1 or 2 whole cycles per loop and a per-layer phase, so p = 0 and p = 1 are the same picture. */
export function layerDrift(p: number, layer: number): { x: number; y: number } {
  "worklet"; // runs in an animated style on the UI thread; the amplitude is read here (a default parameter is not carried into a worklet)
  const amp = 2.2;
  const tau = Math.PI * 2;
  return { x: Math.sin(tau * (1 + (layer % 2)) * p + layer * 2.1) * amp, y: Math.sin(tau * (1 + ((layer + 1) % 2)) * p + layer * 1.3) * amp };
}

/** Where the cover is pushed to at reveal progress `b` (0..1): straight away from the tap, `push` px at most; no tap (a keyboard or screen-reader reveal) pushes nothing. */
export function burstOffset(b: number, centre: { x: number; y: number }, tap: { x: number; y: number } | null, push = 14): { x: number; y: number } {
  if (!tap) return { x: 0, y: 0 };
  const dx = centre.x - tap.x, dy = centre.y - tap.y, d = Math.hypot(dx, dy) || 1;
  return { x: (dx / d) * push * b, y: (dy / d) * push * b };
}

/** Cover opacity while it is blown away: full at 0, gone a little before 1 so the text is never half under dots. */
export const coverOpacity = (b: number): number => {
  "worklet"; // runs in an animated style on the UI thread
  return Math.max(0, Math.min(1, 1 - b * 1.15));
};
