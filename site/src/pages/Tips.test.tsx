import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { TipsPage } from "./Tips";

vi.mock("@/lib/analytics", () => ({ track: () => {} }));
vi.mock("@/lib/tips-feed", () => ({
  loadTips: async () => ({ asOf: "2026-11-29T00:00:00Z", tips: [], tipsters: [] }),
}));

const view = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/tips"]}><TipsPage /></MemoryRouter>
    </QueryClientProvider>,
  );
};

describe("TipsPage", () => {
  it("shows empty state when the feed has no tips", async () => {
    view();
    expect(await screen.findByText("No tips yet")).toBeInTheDocument();
    expect(screen.getByText(/Past data, not advice/)).toBeInTheDocument();
  });
});
