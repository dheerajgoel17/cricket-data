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

  it("offers retry when the feed returns an error", async () => {
    vi.mocked(loadTips).mockResolvedValueOnce({ asOf: "", tips: [], tipsters: [], error: "unavailable" });
    view();
    await screen.findByText("Could not load tips");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByText("No tips yet")).toBeInTheDocument());
  });
});
