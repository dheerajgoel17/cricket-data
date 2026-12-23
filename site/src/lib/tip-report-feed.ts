import { readJson } from "@/lib/wrap-key";
import { buildReport, reportWindow } from "@cricket/engine/tip-report.js";
import type { TipRow } from "@/components/app/tip-card";

export type ReportPick = { id: string; tipster: string; tipsterKey: string; title: string; match: string; odds: number | null; status: string; units: number | null; at: number; note: string; grading: "position" | "result" | "unknown" };
type Tally = { won: number; lost: number; push: number; settled: number; units: number; staked: number; strike: number | null; roi: number | null };
export type ReportTipster = Tally & {
  key: string; name: string; rank: number; results: string[]; series: number[]; bestWin: number; worstLoss: number; story: string; vsPrev: number | null;
  form: { key: string; tone: "hot" | "cold" | "turn" | "steady" | "thin"; label: string }; best: ReportPick | null; worst: ReportPick | null;
  profitableWeeks?: number; activeWeeks?: number;
};
export type Report = {
  kind: "week" | "month"; key: string; label: string; title: string; from: string; to: string; prevKey: string; nextKey: string; live: boolean; asOf: string;
  totals: Tally; prevTotals: Tally | null; openCount: number; tipsters: ReportTipster[]; leader: string | null; laggard: string | null; hottest: string | null; coldest: string | null;
  picks: ReportPick[]; openPicks: ReportPick[]; featured: ReportPick[]; biggestHits: ReportPick[]; biggestMisses: ReportPick[]; markets: (Tally & { label: string })[]; oddsBands: (Tally & { label: string })[];
  timeline: { label: string; units: number; picks: number; future: boolean }[]; keyPoints: string[]; paragraphs: string[]; standfirst: string;
  weekly?: { key: string; name: string; weeks: { picks: number; units: number }[] }[]; weekLabels?: string[];
};

type RecordFeed = { record?: TipRow[]; open?: TipRow[]; tips?: TipRow[]; first?: string; error?: string };
async function fetchFeed(url: string): Promise<RecordFeed> {
  const r = await fetch(url, { credentials: "same-origin", headers: { accept: "application/json" } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const body = (await readJson(r)) as RecordFeed;
  if (body.error) throw new Error(body.error);
  return body;
}

async function read(from: string, to: string): Promise<RecordFeed> {
  const params = (start: string, end: string) => `from=${encodeURIComponent(start)}&to=${encodeURIComponent(end)}`;
  const body = await fetchFeed(`/api/tips?record=1&${params(from, to)}`);
  if (Array.isArray(body.record)) return body;
  // A local preview can still be proxying an older API. Read short slices so its 300-row feed cap cannot silently truncate a report.
  const rows: TipRow[] = [];
  for (let at = Date.parse(from); at < Date.parse(to); at += 7 * 86_400_000) {
    const end = Math.min(at + 7 * 86_400_000, Date.parse(to));
    const part = await fetchFeed(`/api/tips?${params(new Date(at).toISOString(), new Date(end).toISOString())}&limit=300`);
    if (!Array.isArray(part.tips) || part.tips.length >= 300) throw new Error("Report feed unavailable");
    rows.push(...part.tips);
  }
  return {
    record: rows.filter((tip) => ["won", "lost", "push"].includes(tip.status) && tip.pnl_u != null && Number.isFinite(Number(tip.pnl_u))),
    open: rows.filter((tip) => tip.status === "open"), first: body.first,
  };
}

/** One report, counted in the engine from the window's settled tips and the window before it. */
export async function loadReport(kind: "week" | "month", key: string): Promise<{ report: Report; first: string }> {
  const w = reportWindow(kind, key);
  if (!w) throw new Error("bad report");
  const p = reportWindow(kind, w.prevKey);
  const [now, before] = await Promise.all([read(w.from, w.to), p ? read(p.from, p.to) : Promise.resolve({} as RecordFeed)]);
  const report = buildReport({ kind, key, tips: [...(now.record || []), ...(now.open || [])] as never[], prev: (before.record || []) as never[], now: Date.now() }) as unknown as Report;
  return { report, first: now.first || "" };
}
