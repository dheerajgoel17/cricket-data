/* eslint-disable @typescript-eslint/no-explicit-any */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createStore } from "@cricket/engine/store.js";
import { Resolver } from "@cricket/engine/resolve.js";

// The page on the committed site fixture (scripts/make_site_fixture.py): no book lines, no live feed.
const data = vi.hoisted(() => ({ store: null as any, rz: null as any }));
vi.mock("@/lib/data", () => ({
  useData: () => ({ store: data.store, rz: data.rz, names: {}, photos: {}, identity: null }),
  useDataMaybe: () => null,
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

function open(name: string, query: string) {
  const idx = data.store.P.nm.indexOf(name);
  expect(idx).toBeGreaterThanOrEqual(0);
  window.history.replaceState({}, "", `/player/${idx}?${query}`);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/player/${idx}?${query}`]}>
        <Routes><Route path="/player/:id" element={<PlayerPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Player page widgets", () => {
  it("a batter's page shows the hit-rate curve, how-out mix and phase runs", async () => {
    open("HC Brook", "stat=runs&fmt=0");
    expect(await screen.findByLabelText("Runs hit rate by line", {}, { timeout: 5000 })).toBeInTheDocument();
    // ten scripted T20 innings, every one bowled: one kind, so the mix draws bars captioned "How out"
    expect(screen.getByText("How out")).toBeInTheDocument();
    const [heat] = await screen.findAllByLabelText("Phase runs", {}, { timeout: 5000 });
    expect(within(heat).getByText("Last 8")).toBeInTheDocument();
    expect(within(heat).getByText("PP")).toBeInTheDocument();
    expect(within(heat).getByText("Death")).toBeInTheDocument();
  }, 15_000);

  it("puts the chart above the stat tiles below lg, so it is on the first screen of a phone", async () => {
    open("HC Brook", "stat=runs&fmt=0");
    const tiles = (await screen.findByText("Fair price", {}, { timeout: 5000 })).closest('[class~="max-lg:order-1"]');
    expect(tiles).toBeTruthy();
    expect(screen.getByRole("figure", { name: /^Runs (over|under)/ }).className).not.toMatch(/order/);
  }, 15_000);

  it("a bowler's page shows the wicket kinds from the spells' kd", async () => {
    open("B Bowl1", "stat=wickets&fmt=0");
    expect(await screen.findByText("Wicket kinds", {}, { timeout: 5000 })).toBeInTheDocument();
  }, 15_000);
});
