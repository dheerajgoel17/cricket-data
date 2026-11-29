import { readJson } from "@/lib/wrap-key";
import type { TipRow, TipsterAgg } from "@/components/app/tip-card";

export type TipsFeed = { asOf: string; tips: TipRow[]; tipsters: TipsterAgg[]; error?: string };

export async function loadTips(query: { tipster?: string; status?: string; source?: string } = {}): Promise<TipsFeed> {
  const q = new URLSearchParams();
  if (query.tipster) q.set("tipster", query.tipster);
  if (query.status) q.set("status", query.status);
  if (query.source) q.set("source", query.source);
  q.set("limit", "100");
  const qs = q.toString();
  try {
    const r = await fetch(`/api/tips${qs ? `?${qs}` : ""}`, { credentials: "same-origin", cache: "no-store", headers: { accept: "application/json" } });
    if (!r.ok) return { asOf: new Date().toISOString(), tips: [], tipsters: [], error: `HTTP ${r.status}` };
    return (await readJson(r)) as TipsFeed;
  } catch {
    return { asOf: new Date().toISOString(), tips: [], tipsters: [], error: "unavailable" };
  }
}
