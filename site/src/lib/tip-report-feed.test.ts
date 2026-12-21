import { afterEach, describe, expect, it, vi } from "vitest";
import { loadReport } from "./tip-report-feed";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

const tip = (id: string, posted_at: string) => ({
  id, posted_at, tipster_key: "one", tipster_name: "One", status: "won", pnl_u: 1,
  kind: "prop", player_name: "Batter", stat: "runs", side: "over", line: 20.5, odds: 2,
});

describe("tipster report feed", () => {
  it("uses the complete record response when the new API is available", async () => {
    const calls: string[] = [];
    globalThis.fetch = vi.fn(async (input) => {
      const url = String(input);
      calls.push(url);
      return Response.json({ record: url.includes("2026-12-13") ? [tip("one", "2026-12-16T10:00:00Z")] : [], open: [], first: "2026-11-01T00:00:00Z" });
    }) as typeof fetch;
    const { report } = await loadReport("week", "2026-12-14");
    expect(report.totals.settled).toBe(1);
    expect(calls).toHaveLength(2);
    expect(calls.every((url) => url.includes("record=1"))).toBe(true);
  });

  it("reads dated slices from an older feed instead of treating its missing record as no tips", async () => {
    const calls: string[] = [];
    globalThis.fetch = vi.fn(async (input) => {
      const url = String(input);
      calls.push(url);
      const current = url.includes("2026-12-13");
      const rows = current ? [tip("one", "2026-12-16T10:00:00Z"), { ...tip("two", "2026-12-17T10:00:00Z"), status: "open", pnl_u: null }] : [];
      return Response.json({ tips: rows, first: "2026-11-01T00:00:00Z" });
    }) as typeof fetch;
    const { report, first } = await loadReport("week", "2026-12-14");
    expect(report.totals.settled).toBe(1);
    expect(report.openCount).toBe(1);
    expect(first).toBe("2026-11-01T00:00:00Z");
    expect(calls.some((url) => url.includes("limit=300"))).toBe(true);
  });

  it("fails when a legacy slice reaches the cap, so it cannot publish partial totals", async () => {
    globalThis.fetch = vi.fn(async (input) => Response.json(String(input).includes("limit=300") ? { tips: Array.from({ length: 300 }, (_, i) => tip(String(i), "2026-12-16T10:00:00Z")) } : { tips: [] })) as typeof fetch;
    await expect(loadReport("week", "2026-12-14")).rejects.toThrow("Report feed unavailable");
  });
});
