import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarProvider } from "@/components/ui/sidebar";
import { DEFAULT_RAIL } from "@/lib/priority";

const H = 3600e3, NOW = Date.now();
const at = (h: number) => new Date(NOW + h * H).toISOString();
const fx = (id: string, a: string, b: string, h: number, status = "Scheduled") => ({ id, a, b, start: at(h), fmt: "T20", status, gender: "male" });
const FIXTURES = [fx("late", "India", "England", 60), fx("ind", "India", "Sri Lanka", 30), fx("aus", "Australia", "Pakistan", 5), fx("on", "Kerala", "Bengal", -1, "Live"), fx("begun", "Assam", "Goa", -1, "Started"), fx("done", "Delhi", "Punjab", -6, "Completed")];
let live: unknown = { matches: [] };
vi.mock("@/hooks/useEngine", async (load) => ({ ...(await load<object>()), useFixtures: () => ({ data: FIXTURES }) }));
vi.mock("@/hooks/useRail", async () => { const { DEFAULT_RAIL: rail } = await import("@/lib/priority"); return { useRail: () => ({ rail, settled: true }) }; });
vi.mock("@/components/app/badges", () => ({ TeamAvatar: () => null }));
vi.mock("@/lib/data", async (load) => ({ ...(await load<object>()), loadLive: async () => live }));
const { AppSidebar, sideMatches, SIDE_MATCHES } = await import("./AppSidebar");

const show = (path: string, open = true) => render(
  <QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[path]}><SidebarProvider defaultOpen={open}><AppSidebar /></SidebarProvider></MemoryRouter></QueryClientProvider>);
beforeEach(() => { localStorage.clear(); live = { matches: [] }; });

describe("sideMatches", () => {
  const ids = (doc: unknown = null) => sideMatches(FIXTURES, doc, null, DEFAULT_RAIL, NOW).map((r) => r.f.id);
  it("lists the match in play first, then the next two days in starting order", () => expect(ids()).toEqual(["on", "aus", "ind"]));
  it("never calls a match live on the clock alone", () => expect(ids()).not.toContain("begun"));
  it("stops at its limit", () => {
    const many = Array.from({ length: 20 }, (_, i) => fx(`m${i}`, `Side ${i}`, `Other ${i}`, i + 1));
    expect(sideMatches(many, null, null, DEFAULT_RAIL, NOW)).toHaveLength(SIDE_MATCHES);
  });
});

it("marks the current section and links the matches", () => {
  show("/fixture/ind");
  expect(screen.getByRole("link", { name: "Fixtures" })).toHaveAttribute("data-active", "true");
  expect(screen.getByRole("link", { name: "Tips" })).toHaveAttribute("data-active", "false");
  const row = screen.getByRole("link", { name: /India.*Sri Lanka/ });
  expect(row).toHaveAttribute("href", "/fixture/ind");
  expect(row).toHaveAttribute("data-active", "true");
  expect(within(screen.getByRole("link", { name: /Kerala.*Bengal/ })).getByText("Live")).toBeInTheDocument();
});

it("shows no matches on the collapsed rail", () => {
  show("/props", false);
  expect(screen.getByRole("link", { name: "Player props" })).toHaveAttribute("data-active", "true");
  expect(screen.queryByText("Matches")).toBeNull();
});
