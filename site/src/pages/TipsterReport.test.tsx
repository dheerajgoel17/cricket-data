import { render, renderHook, screen, waitFor } from "@testing-library/react";
import { buildReport } from "@cricket/engine/tip-report.js";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReportBody, useReportNews } from "./TipsterReport";
import type { Report } from "@/lib/tip-report-feed";

// a place may toss to a Google unit (`Shared`): these tests are about the sponsor, so none is allowed here
vi.mock("@/lib/ads", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/ads")>()), adsAllowed: () => false }));
vi.mock("@/components/app/sponsor-banner", async (orig) => ({ ...(await orig<object>()), SponsorStory: () => null }));

const posted_at = "2026-12-15T10:00:00Z";
const base = { tipster_key: "one", tipster_name: "One", posted_at, match_key: "India vs Australia",
  kind: "prop", player_name: "Batter", stat: "runs", side: "over", line: 24.5, odds: 2 };

describe("tipster report article", () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; vi.useRealTimers(); });

  it("leads with published calls and prose without a record appendix", () => {
    const report = buildReport({ kind: "week", key: "2026-12-14", now: Date.parse("2026-12-21T00:00:00Z"), tips: [
      { ...base, id: "settled", status: "won", pnl_u: 1, note: "Batting position changed before the match." },
      { ...base, id: "open", status: "open", pnl_u: null, posted_at: "2026-12-16T10:00:00Z", note: "The next game is at a different ground." },
    ] as never[] }) as unknown as Report;
    render(<ReportBody report={report} news={[{ title: "Match preview", url: "https://example.invalid/story", snippet: '<a href="https://example.invalid">Read more</a>' }]} />);
    expect(screen.getByRole("heading", { name: "The week in context" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Tips still on the board" })).toBeInTheDocument();
    expect(screen.getByText(/The next game is at a different ground/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "The calls behind the record" })).toBeInTheDocument();
    expect(screen.getByText(/Batting position changed before the match/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Match preview" })).toHaveAttribute("href", "https://example.invalid/story");
    expect(screen.queryByText(/<a href/)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "The record book" })).not.toBeInTheDocument();
    expect(screen.queryByText("Markets, prices and every settled tip")).not.toBeInTheDocument();
    expect(screen.getAllByRole("table")).toHaveLength(1);
  });

  it("shows the full tipster form and names the basis of a closed position", () => {
    const report = buildReport({ kind: "week", key: "2026-12-14", now: Date.parse("2026-12-21T00:00:00Z"), tips: [
      ...["one", "two", "three", "four"].map((name, i) => ({ ...base, id: name, tipster_key: name, tipster_name: name.toUpperCase(), posted_at: new Date(Date.parse(posted_at) + i * 3_600_000).toISOString(), status: i === 0 ? "won" : "lost", pnl_u: i === 0 ? 1 : -1, result_value: i === 3 ? null : 31 })),
    ] as never[] }) as unknown as Report;
    render(<ReportBody report={report} />);
    expect(screen.getByRole("heading", { name: "Where the calls clustered" })).toBeInTheDocument();
    expect(screen.getByText(/FOUR went 0-1/)).toBeInTheDocument();
    expect(screen.getByText(/recorded position close returned -1\.00u/)).toBeInTheDocument();
    expect(screen.getByText(/Recorded results and linked position closes determine the grades/)).toBeInTheDocument();
  });

  it("includes only dated, relevant external coverage when a fixture is named", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });  // news is only fetched for 7 days after the report's week ends
    vi.setSystemTime(new Date("2026-12-22T00:00:00Z"));
    const report = buildReport({ kind: "week", key: "2026-12-14", tips: [
      { ...base, id: "settled", match_key: "Sydney Thunder vs Sydney Sixers", status: "won", pnl_u: 1 },
    ] as never[] }) as unknown as Report;
    globalThis.fetch = vi.fn(async () => Response.json({ items: [
      { title: "Sydney Thunder v Sydney Sixers selection update", url: "https://example.invalid/relevant", published: "2026-12-16T08:00:00Z" },
      { title: "Other cricket preview", url: "https://example.invalid/other", published: "2026-12-16T08:00:00Z" },
      { title: "Sydney Thunder v Sydney Sixers later update", url: "https://example.invalid/later", published: "2026-12-24T08:00:00Z" },
    ] })) as typeof fetch;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(() => useReportNews(report), { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
    await waitFor(() => expect(result.current.data).toHaveLength(1));
    expect(result.current.data?.[0].title).toBe("Sydney Thunder v Sydney Sixers selection update");
  });
});
