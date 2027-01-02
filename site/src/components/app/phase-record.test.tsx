/* eslint-disable @typescript-eslint/no-explicit-any */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { Store } from "@cricket/engine/store.js";
import { PlayerPhaseRecord } from "./phase-heat";

// Player 0 bats in an official and a scraped match (pv 1, no ball-by-ball) and bowls in the official one.
const M = {
  id: ["a", "b"], d: ["2025-03-01", "2025-03-05"], f: [0, 0], g: [0, 0], i: [0, 0], e: [0, 0], v: [0, 0],
  a: [0, 0], b: [1, 1], w: [0, 0], r: [0, 0], q: [1, 1], fi: [0, 0], h: [-1, -1], pv: [0, 1], inn: [[], []],
};
const index = { players: { id: ["00000000"], nm: ["Player 0"] }, teams: [{ n: "Reds", g: 0 }, { n: "Blues", g: 0 }], venues: ["Ground"], events: ["League"], hosts: [], nshard: 1 };
const col = (cols: string[], rows: number[][]) => Object.fromEntries(cols.map((c, j) => [c, rows.map((r) => r[j])]));
const bat = col(["p", "m", "i", "t", "q", "o", "r", "b", "f", "s", "k", "tb", "mt"], [0, 1].map((m) => [0, m, 1, 0, 1, 1, 20, 15, 2, 0, 0, 0, 0]));
const bowl = col(["p", "m", "i", "t", "q", "w", "c", "n", "kd"], [[0, 0, 1, 0, 1, 1, 9, 3, 0]]);
const phs = col(["p", "f", "s", "k", "n", "b", "r", "d", "x4", "x6", "w"], [[0, 0, 0, 0, 1, 20, 30, 8, 4, 1, 1], [0, 0, 1, 2, 1, 3, 9, 1, 1, 0, 0]]);

function open(extra: Record<string, unknown> = {}) {
  const asked: string[] = [];
  const store = new Store({}, { ...index, ...extra } as any, M, async (path: string) => { asked.push(path); return path === "p/00-phs.json" ? { phs } : { bat, bowl, fld: {} }; });
  const view = render(<QueryClientProvider client={new QueryClient()}><PlayerPhaseRecord store={store} playerIdx={0} fmt="T20" /></QueryClientProvider>);
  return { asked, view };
}

describe("PlayerPhaseRecord", () => {
  it("shows batting and bowling by phase with coverage, and no rates under six balls", async () => {
    const { asked } = open({ phs: 1 });
    const batting = await screen.findByLabelText("Batting");
    expect(within(batting).getByText("Ball-by-ball 1/2 T20 innings")).toBeTruthy();
    fireEvent.click(within(batting).getByRole("button", { name: "More" }));
    fireEvent.click(within(screen.getByLabelText("Bowling")).getByRole("button", { name: "More" }));
    const row = (table: HTMLElement, name: string) => within(table).getByText(name).closest("tr")?.textContent;
    expect([row(batting, "Balls"), row(batting, "Strike rate"), row(batting, "Dot balls")]).toEqual(["Balls20--", "Strike rate150--", "Dot balls40%--"]);
    const bowling = screen.getByLabelText("Bowling");
    expect([row(bowling, "Balls"), row(bowling, "Economy")]).toEqual(["Balls--3", "Economy---"]);
    expect(screen.getByText(/PP overs 1-6, middle 7-15, death 16-20/)).toBeTruthy();
    expect(asked.sort()).toEqual(["p/00-phs.json", "p/00.json"]);
  });

  it("draws and fetches nothing when the data has no phase records", () => {
    const { asked, view } = open();
    expect(view.container.textContent).toBe("");
    expect(asked).toEqual([]);
  });
});
