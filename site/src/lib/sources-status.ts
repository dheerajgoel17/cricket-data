/* eslint-disable @typescript-eslint/no-explicit-any */
// The internal source-status page (/admin/sources): the per-source status the hourly odds job writes into value_bets_latest.json, as rows.

export type SourceState = "ok" | "error" | "skipped";
export type SourceRow = { key: string; label: string; state: SourceState; detail: string; rows: number | null; events: number | null; lastOk: string | null };

const RANK: Record<SourceState, number> = { error: 0, skipped: 1, ok: 2 };

/** The failing sources first, then the skipped ones, then the working ones (each by name). A source that priced nothing is shown as failing: "ok" with 0 prices is a feed that answered with nothing. */
export function sourceRows(sources: Record<string, any> | null | undefined): SourceRow[] {
  const out: SourceRow[] = Object.entries(sources || {}).map(([key, s]: [string, any]) => {
    const raw = s?.status === "ok" || s?.status === "skipped" ? s.status : "error";
    const rows = Number.isFinite(s?.rows) ? Number(s.rows) : null;
    const empty = raw === "ok" && rows === 0;
    const state: SourceState = empty ? "error" : raw;
    const detail = empty ? "Answered with no prices" : raw === "ok" ? (s?.stopped ? `Stopped early: ${s.stopped}` : "") : String(s?.reason || (raw === "skipped" ? "Not set up" : "Failed")).slice(0, 240);
    const books: string[] = Array.isArray(s?.books) ? s.books : [];
    return { key, label: books.length ? books.join(" · ") : key, state, detail, rows, events: Number.isFinite(s?.events) ? Number(s.events) : null, lastOk: typeof s?.last_ok_utc === "string" ? s.last_ok_utc : null };
  });
  return out.sort((a, b) => RANK[a.state] - RANK[b.state] || a.label.localeCompare(b.label));
}

/** "5 min ago", "3 h ago", "2 d ago"; empty for a time that cannot be read. */
export function agoLabel(iso: string | null | undefined, now = Date.now()): string {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return "";
  const m = Math.max(0, Math.round((now - t) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 48 * 60) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} d ago`;
}
