import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { TipsPage } from "./Tips";
import { loadTips } from "@/lib/tips-feed";

Element.prototype.scrollTo = () => {};

vi.mock("@/lib/analytics", () => ({ track: () => {} }));
vi.mock("@/lib/tips-feed", () => ({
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

  it("keeps a source draft until Apply and lets users remove it from the rail", async () => {
    view();
    await screen.findByText("No tips yet");
    vi.mocked(loadTips).mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    const sheet = screen.getByRole("dialog", { name: "Filters" });
    fireEvent.click(within(sheet).getByRole("button", { name: "Telegram" }));
    expect(loadTips).not.toHaveBeenCalled();
    fireEvent.click(within(sheet).getByRole("button", { name: "Apply" }));
    await screen.findByText("No tips match these filters");
    expect(loadTips).toHaveBeenLastCalledWith(expect.objectContaining({ source: "telegram" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove Source filter" }));
    await screen.findByText("No tips yet");
  });

  it("can return from a status deep link to all statuses", async () => {
    view("/tips?s=won");
    await screen.findByText("No tips match these filters");
    fireEvent.click(screen.getByRole("radio", { name: "All statuses" }));
    await screen.findByText("No tips yet");
  });

  it("offers retry when the feed returns an error", async () => {
    vi.mocked(loadTips).mockResolvedValueOnce({ asOf: "", tips: [], tipsters: [], error: "unavailable" });
    view();
    await screen.findByText("Could not load tips");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByText("No tips yet")).toBeInTheDocument());
  });
});
