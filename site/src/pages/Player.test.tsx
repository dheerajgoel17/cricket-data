/* eslint-disable @typescript-eslint/no-explicit-any */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createStore } from "@cricket/engine/store.js";
import { Resolver } from "@cricket/engine/resolve.js";

// The page on the committed site fixture (scripts/make_site_fixture.py): no book lines, no live feed.
const data = vi.hoisted(() => ({ store: null as any, rz: null as any }));
vi.mock("@/lib/data", () => ({
  useData: () => ({ store: data.store, rz: data.rz, names: {}, photos: {}, identity: null }),
  useDataMaybe: () => ({ store: data.store, names: {} }),
  loadJson: async () => null,
}));
vi.mock("@/lib/feeds", () => ({ loadLines: async () => null, loadLive: async () => null, loadRail: async () => null, loadState: async () => null, loadArchive: async () => null, loadInplay: async () => null }));
vi.mock("@/hooks/useLinesLive", () => ({ useLinesLive: () => ({ data: null, isLoading: false }) }));
vi.mock("@/hooks/useLive", () => ({ useLiveDoc: () => ({ data: null, isLoading: false }) }));
vi.mock("@/hooks/useEngine", async (orig) => ({ ...(await orig<any>()), useFixtures: () => ({ data: [], isLoading: false }) }));

import { PlayerPage } from "./Player";

Element.prototype.scrollTo = () => {};
window.scrollTo = () => {};
const base = join(import.meta.dirname, "../../tests/fixtures/data");

beforeAll(async () => {
  data.store = await createStore({ fetchJson: async (p: string) => JSON.parse(readFileSync(join(base, p), "utf8")) });
  await data.store.loadColumns(["ov", "fow", "fowb"]);
  data.rz = new Resolver(data.store);
});

function Address() {
  const { pathname, search } = useLocation();
  return <output data-testid="address">{pathname + search}</output>;
}

function visit(url: string) {
  window.history.replaceState({}, "", url);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <Routes><Route path="/player/:id" element={<PlayerPage />} /></Routes>
        <Address />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const indexOf = (name: string) => {
  const idx = data.store.P.nm.indexOf(name);
  expect(idx).toBeGreaterThanOrEqual(0);
  return idx as number;
};
const open = (name: string, query: string) => visit(`/player/${data.store.P.id[indexOf(name)]}?${query}`);

describe("Player page widgets", () => {
  it("a batter's page keeps the hit-rate curve, how-out mix and phase runs behind their tabs", async () => {
    open("HC Brook", "stat=runs&fmt=0");
    await screen.findByRole("figure", { name: /^Runs (over|under)/ }, { timeout: 5000 });
    expect(screen.queryByLabelText("Runs hit rate by line")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Game log, phases, matchups" }));
    fireEvent.click(screen.getByRole("radio", { name: "Splits" }));
    expect(await screen.findByLabelText("Runs hit rate by line")).toBeInTheDocument();
    // ten scripted T20 innings, every one bowled: one kind, so the mix draws bars captioned "How out"
    expect(screen.getByText("How out")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Phases" }));
    const [heat] = await screen.findAllByLabelText("Phase runs", {}, { timeout: 5000 });
    expect(within(heat).getByText("Last 8")).toBeInTheDocument();
    expect(within(heat).getByText("PP")).toBeInTheDocument();
    expect(within(heat).getByText("Death")).toBeInTheDocument();
  }, 15_000);

  it("reads top to bottom: the figures, the chart, the window, the filters; history waits behind one row", async () => {
    open("HC Brook", "stat=runs&fmt=0");
    const chart = await screen.findByRole("figure", { name: /^Runs (over|under)/ }, { timeout: 5000 });
    expect(screen.getByText("Fair price").compareDocumentPosition(chart) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(chart.compareDocumentPosition(screen.getByRole("radiogroup", { name: "Games" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("button", { name: "Game log, phases, matchups" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("radio", { name: "Game log" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Change the line" }));
    expect(screen.getByRole("radiogroup", { name: "Side" })).toBeInTheDocument();
  }, 15_000);

  it("a bowler's page shows the wicket kinds from the spells' kd", async () => {
    open("B Bowl1", "stat=wickets&fmt=0&tab=splits");
    expect(await screen.findByText("Wicket kinds", {}, { timeout: 5000 })).toBeInTheDocument();
  }, 15_000);
});

describe("Player page address", () => {
  it("never shows a position-only link as the player it may once have named", () => {
    const at = indexOf("HC Brook"), pid = data.store.P.id[at];
    visit(`/player/${at}?stat=runs&fmt=0`);
    expect(screen.getByRole("heading", { name: "This is an old player link" })).toBeInTheDocument();
    // the holder of the number today is offered by name, with the rest of the link kept; nothing is opened for the reader
    expect(screen.getByRole("link", { name: /^Open .*Brook/ })).toHaveAttribute("href", `/player/${pid}?stat=runs&fmt=0`);
    expect(screen.getByTestId("address")).toHaveTextContent(`/player/${at}?stat=runs&fmt=0`);
    expect(screen.queryByRole("figure", { name: /^Runs (over|under)/ })).not.toBeInTheDocument();
  });

  it("goes by the id a link carries, not its position, and rewrites the address to it", async () => {
    const pid = data.store.P.id[indexOf("HC Brook")], stale = indexOf("B Bowl1"); // an older build's number, now someone else's
    visit(`/player/${stale}?stat=runs&fmt=0&pid=${pid}`);
    expect(await screen.findByRole("figure", { name: /^Runs (over|under)/ }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByTestId("address")).toHaveTextContent(`/player/${pid}?stat=runs&fmt=0`);
    expect(screen.getByTestId("address").textContent).not.toContain("pid=");
  }, 15_000);

  it("says a player is unknown rather than picking one", () => {
    visit("/player/ffffffff");
    expect(screen.getByRole("heading", { name: "Unknown player" })).toBeInTheDocument();
  });
});
