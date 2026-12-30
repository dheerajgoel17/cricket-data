import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { TipsPage } from "./Tips";
import { loadTips } from "@/lib/tips-feed";

Element.prototype.scrollTo = () => {};

vi.mock("@/lib/analytics", () => ({ track: () => {} }));
vi.mock("@/lib/tips-feed", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tips-feed")>()),
  loadTips: vi.fn(async () => ({ asOf: "2026-11-29T00:00:00Z", tips: [], tipsters: [] })),
}));

const view = (path = "/tips") => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}><TipsPage /></MemoryRouter>
    </QueryClientProvider>,
  );
};

describe("TipsPage", () => {
  it("shows empty state when the feed has no tips", async () => {
    view();
    expect(await screen.findByText("No tips yet")).toBeInTheDocument();
  });

  it("has no source filter: the status pills are the only filter", async () => {
    view();
    await screen.findByText("No tips yet");
    expect(screen.queryByRole("button", { name: "Filters" })).toBeNull();
    vi.mocked(loadTips).mockClear();
    fireEvent.click(screen.getByRole("radio", { name: "Won" }));
    await screen.findByText("No tips match these filters");
    expect(loadTips).toHaveBeenLastCalledWith({ tipster: undefined, status: "won" });
  });

  it("can return from a status deep link to all statuses", async () => {
    view("/tips?s=won");
    await screen.findByText("No tips match these filters");
    fireEvent.click(screen.getByRole("radio", { name: "All statuses" }));
    await screen.findByText("No tips yet");
  });

  it("keeps the tipster chips and the record card when a filter matches nothing", async () => {
    const agg = { tipster_key: "a", tipster_name: "Alpha", won: 3, lost: 1, push: 0, void: 0, settled: 4, pnl_u: 1.5 };
    vi.mocked(loadTips).mockResolvedValueOnce({ asOf: "", first: "2026-11-02T00:00:00Z", tips: [], tipsters: [agg] });
    view();
    await screen.findByRole("radio", { name: /Alpha/ });
    vi.mocked(loadTips).mockResolvedValueOnce({ asOf: "", first: "2026-11-02T00:00:00Z", tips: [], tipsters: [] });
    fireEvent.click(screen.getByRole("radio", { name: "Won" }));
    await screen.findByText("No tips match these filters");
    expect(screen.getByRole("radio", { name: /Alpha/ })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Record" })).toBeInTheDocument();
  });

  it("keeps the total over every settled tip and says what the latest 100 made", async () => {
    const agg = { tipster_key: "a", tipster_name: "Alpha", won: 500, lost: 371, push: 0, void: 0, settled: 871, pnl_u: 12.5 };
    vi.mocked(loadTips).mockResolvedValueOnce({ asOf: "", tips: [], tipsters: [agg], curve: Array.from({ length: 100 }, () => 0.5) } as never);
    view();
    expect(await screen.findByText("Flat stakes · +50.00u over the last 100 settled")).toBeInTheDocument();
    expect(screen.getByText("+12.50u")).toBeInTheDocument(); // the headline is the whole record
  });

  it("offers retry when the feed returns an error", async () => {
    vi.mocked(loadTips).mockResolvedValueOnce({ asOf: "", tips: [], tipsters: [], error: "unavailable" });
    view();
    await screen.findByText("Could not load tips");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByText("No tips yet")).toBeInTheDocument());
  });

  it("shows a lay by what it bets on, the exit as its own slip, and how the lay was closed", async () => {
    const lay = { id: "x:1", source: "twitter", tipster_key: "e", tipster_name: "iamenaam", posted_at: "2026-12-01T11:44:20Z", text: "AFRICA A LAID AT 1.43\n2 STAKEA",
      kind: "fancy", market: "match_winner", team: "AFRICA A", side: "under", line: 0.5, action: "lay", odds: 1.43, units: 0.86,
      status: "lost", pnl_u: -0.0876, exit_odds: 1.37, exit_how: "exit" };
    const exit = { ...lay, id: "tg:c:1", source: "telegram", posted_at: "2026-12-01T11:51:36Z", text: "EXITED AT 1.37 SA A", odds: 1.37,
      status: "exit", exit_of: "x:1", exit_odds: undefined };
    vi.mocked(loadTips).mockResolvedValueOnce({ asOf: "2026-12-01T12:00:00Z", tips: [exit, lay], tipsters: [] } as never);
    view();
    expect(await screen.findByText("Exit · AFRICA A to lose")).toBeInTheDocument();
    expect(screen.getByText("AFRICA A to lose")).toBeInTheDocument();
    expect(screen.getByText("Closed the position")).toBeInTheDocument();
    expect(screen.getByText("Lost · exited at 1.37")).toBeInTheDocument();
    expect(screen.queryByText(/to win/)).toBeNull();
  });
});
