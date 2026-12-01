import { readJson } from "@/lib/wrap-key";
import type { TipRow, TipsterAgg } from "@/components/app/tip-card";

export type TipsFeed = { asOf: string; first?: string; curve?: number[]; tips: TipRow[]; tipsters: TipsterAgg[]; error?: string };

export async function loadTips(query: { tipster?: string; status?: string; source?: string; from?: string; to?: string } = {}): Promise<TipsFeed> {
  const q = new URLSearchParams();
  if (query.tipster) q.set("tipster", query.tipster);
  if (query.status) q.set("status", query.status);
  if (query.source) q.set("source", query.source);
  if (query.from) q.set("from", query.from);
  if (query.to) q.set("to", query.to);
  q.set("limit", query.from ? "300" : "100");
  const qs = q.toString();
  try {
    const r = await fetch(`/api/tips${qs ? `?${qs}` : ""}`, { credentials: "same-origin", cache: "no-store", headers: { accept: "application/json" } });
    if (!r.ok) return { asOf: new Date().toISOString(), tips: [], tipsters: [], error: `HTTP ${r.status}` };
    return (await readJson(r)) as TipsFeed;
  } catch {
    return { asOf: new Date().toISOString(), tips: [], tipsters: [], error: "unavailable" };
  }
}

import { monthChips as chips, monthRange as range, cumulative as total } from "@cricket/engine/tips-period.js";

/** Month key → the feed's `from` / `to`; null for all time. Shared with the app (`tips-period.js`). */
export const monthRange = range as (key: string) => { from: string; to: string } | null;
/** All time plus a chip per month since the first settled tip; none when the record spans one month. */
export const monthChips = chips as (first?: string, now?: Date) => [string, string][];
/** Running total of per-tip units: the points of the units curve. */
export const cumulative = total as (units?: number[]) => number[];
