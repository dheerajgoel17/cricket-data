/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { loadFixture } from "../../tests/helpers.mjs";
import { HeaderSlotProvider } from "@/lib/header-slot";

Element.prototype.scrollTo = () => {}; // jsdom has none; the tab row scrolls its active chip into view
const data = vi.hoisted(() => ({ store: null as any, rz: null as any }));
vi.mock("@/lib/data", async (orig) => ({ ...(await orig<any>()), useData: () => ({ ...data, photos: {}, names: {}, identity: null, matchesReady: true }), loadJson: async () => ({}) }));
vi.mock("@/hooks/useEngine", async (orig) => ({ ...(await orig<any>()), useFixtures: () => ({ data: [], isLoading: false }) }));
import { TeamPage } from "./Team";

beforeAll(async () => { const f = await loadFixture(); data.store = f.store; data.rz = f.rz; });

function open(query = "") {
  const id = data.store.teams.findIndex((t: any) => t.n === "Alpha");
  return render(
    <QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[`/team/${id}${query}`]}><HeaderSlotProvider>
      <Routes><Route path="/team/:id" element={<TeamPage />} /></Routes>
    </HeaderSlotProvider></MemoryRouter></QueryClientProvider>);
}

describe("team page", () => {
  it("opens on Overview with the record of one format, and the leaders of the squad", async () => {
    open("?fmt=T20");
    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
    const won = screen.getByRole("region", { name: /^Last \d+ T20$/ });
    expect(within(won).getByText("100%")).toBeInTheDocument(); // the fixture's Alpha wins every game
    expect(screen.getByRole("region", { name: "Won batting first or chasing" })).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Most runs" })).toBeInTheDocument();
  });

  it("an old ?tab=top link opens Markets on the top batter", () => {
    open("?fmt=T20&tab=top");
    expect(screen.getByRole("tab", { name: "Markets" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("region", { name: "Top batter" })).toBeInTheDocument();
  });
});
