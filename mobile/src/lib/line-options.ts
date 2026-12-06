/** The lines a wheel offers around the current one: every `step` from `span` steps below (never under `min`) to `span` steps above, in order, rounded to the step's decimals. */
export function lineOptions(center: number, { min = 0, step = 0.5, span = 20 }: { min?: number; step?: number; span?: number } = {}): number[] {
  const dec = (String(step).split(".")[1] ?? "").length, fix = (v: number) => Number(v.toFixed(dec));
  const first = Math.max(min, fix(center - span * step));
  const out: number[] = [];
  for (let v = first; v <= center + span * step + 1e-9; v = fix(v + step)) out.push(v);
  if (!out.includes(center)) out.push(center), out.sort((a, b) => a - b);
  return out;
}
