import { rateBand } from "@cricket/engine/props-view.js";

const TONE = { good: "text-primary", bad: "text-miss", mid: "text-foreground" } as const;

/** Text colour of a hit rate `p` over `n` games (`rateBand` in the engine, which the app shares). */
export function rateTone(p: number | null | undefined, n?: number | null, high?: number, low?: number): string {
  const band = rateBand(p, n, high, low);
  return band ? TONE[band as keyof typeof TONE] : "text-muted-foreground";
}
