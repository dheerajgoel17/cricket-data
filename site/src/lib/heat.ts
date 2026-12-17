/** Heat steps for a value versus a line: +2 comfortably over, +1 over, 0 on the line, −1 under, −2 well under. */
export function heatStep(value: number, line: number): -2 | -1 | 0 | 1 | 2 {
  if (value === line) return 0;
  const ratio = (value - line) / Math.max(line, 0.5);
  if (ratio >= 0.5) return 2;
  if (ratio > 0) return 1;
  if (ratio > -0.5) return -1;
  return -2;
}

/** Tailwind classes for a heat step. The fill carries the colour; the value stays in foreground ink
 * so its contrast does not fall as the tint gets stronger (or as the page tint changes the card). */
export function heatClass(step: -2 | -1 | 0 | 1 | 2): string {
  if (step === 2) return "bg-primary/45 text-foreground";
  if (step === 1) return "bg-primary/20 text-foreground";
  if (step === 0) return "bg-amber/25 text-foreground";
  if (step === -1) return "bg-miss/20 text-foreground";
  return "bg-miss/45 text-foreground";
}

/** Hit-rate (0–1) as the same five-step scale. Null is muted. */
export function rateStep(p: number | null): -2 | -1 | 0 | 1 | 2 | null {
  if (p == null) return null;
  if (p >= 0.7) return 2;
  if (p >= 0.55) return 1;
  if (p >= 0.45) return 0;
  if (p >= 0.3) return -1;
  return -2;
}

export function rateClass(p: number | null): string {
  const s = rateStep(p);
  return s == null ? "bg-muted text-muted-foreground" : heatClass(s);
}

/** Map a grid of numbers onto 0–1 by min–max. Equal values sit at 0.5. Null stays null. */
export function relativeHeat(values: (number | null | undefined)[]): (number | null)[] {
  const nums = values.filter((v): v is number => v != null && Number.isFinite(v));
  if (!nums.length) return values.map((v) => (v == null || !Number.isFinite(v as number) ? null : 0.5));
  const lo = Math.min(...nums), hi = Math.max(...nums);
  if (hi === lo) return values.map((v) => (v == null || !Number.isFinite(v) ? null : 0.5));
  return values.map((v) => (v == null || !Number.isFinite(v) ? null : (v - lo) / (hi - lo)));
}

export function heatText(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "–";
  const r = Math.round(v * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

export type HeatCell = { text: string; p: number | null };
export type HeatRow = { label: string; cells: HeatCell[] };

/** One colour scale across the whole grid, then `{text, p}` cells for heat tables. */
export function heatGridRows(rows: { label: string; values: (number | null)[] }[]): HeatRow[] {
  const ps = relativeHeat(rows.flatMap((r) => r.values));
  let k = 0;
  return rows.map((r) => ({
    label: r.label,
    cells: r.values.map((v) => ({ text: heatText(v), p: ps[k++] })),
  }));
}
