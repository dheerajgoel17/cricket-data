/* eslint-disable @typescript-eslint/no-explicit-any */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Store } from "@cricket/engine/store.js";
import { PlayerHeadToHead } from "./matchup-splits";

vi.mock("./player-name", () => ({ PlayerName: ({ idx }: { idx: number }) => <>{`Player ${idx}`}</> }));

// Player 0 bats in two official matches and one scraped one (pv 1, no ball-by-ball); eleven bowlers have met him, the eleventh for four balls.
const M = {
  id: ["a", "b", "c"], d: ["2025-03-01", "2025-03-05", "2025-03-10"], f: [0, 0, 0], g: [0, 0, 0], i: [0, 0, 0], e: [0, 0, 0], v: [0, 0, 0],
  a: [0, 0, 0], b: [1, 1, 1], w: [0, 0, 0], r: [0, 0, 0], q: [1, 1, 1], fi: [0, 0, 0], h: [-1, -1, -1], pv: [0, 0, 1], inn: [[], [], []],
};
const ids = Array.from({ length: 12 }, (_, i) => `0000000${i.toString(16)}`);
const index = { players: { id: ids, nm: ids.map((_, i) => `Player ${i}`) }, teams: [{ n: "Reds", g: 0 }, { n: "Blues", g: 0 }], venues: ["Ground"], events: ["League"], hosts: [], nshard: 1, vs: 1 };
const col = (cols: string[], rows: number[][]) => Object.fromEntries(cols.map((c, j) => [c, rows.map((r) => r[j])]));
const bat = col(["p", "m", "i", "t", "q", "o", "r", "b", "f", "s", "k", "tb", "mt"], [0, 1, 2].map((m) => [0, m, 1, 0, 1, 1, 20, 15, 2, 0, 0, 0, 0]));
const rows = Array.from({ length: 11 }, (_, k) => [0, 0, k + 1, 1, k < 10 ? 30 - k : 4, 36, 1, 9, 3, 1]);
const vs = col(["p", "f", "o", "n", "b", "r", "w", "d", "x4", "x6"], rows);

function open(extra: Record<string, unknown> = {}, facing?: { team: string; confirmed: boolean; ids: Set<number> }) {
  const asked: string[] = [];
  const store = new Store({}, { ...index, ...extra }, M, async (path: string) => { asked.push(path); return path === "p/00-vs.json" ? { vs } : { bat, bowl: {}, fld: {} }; });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter><PlayerHeadToHead store={store} playerIdx={0} fmt="T20" facing={facing} /></MemoryRouter>
    </QueryClientProvider>,
  );
  return asked;
}

describe("player head to head", () => {
  it("lists the most-met bowlers, says what the ball-by-ball covers and shows the rest on request", async () => {
    const asked = open();
    const table = await screen.findByLabelText("Bowlers faced");
    expect(within(table).getByText("Bowlers faced · 11")).toBeTruthy();
    expect(within(table).getByText(/Ball-by-ball 2\/3 T20 innings\./)).toBeTruthy();
    expect(within(table).getAllByRole("row")).toHaveLength(6); // the header and five
    const first = within(within(table).getAllByRole("row")[1]).getAllByRole("cell").map((c) => c.textContent);
    expect(first).toEqual(["Player 1", "36 (30)", "1", "120", ""]); // 36 off 30
    fireEvent.click(within(table).getAllByRole("button", { name: "Dot and boundary shares" })[0]);
    expect(within(table).getByText("Dot balls 30% · hit for 4 or 6 13%")).toBeTruthy(); // 9 dots, 3 + 1 boundaries
    fireEvent.click(within(table).getAllByRole("button", { name: "Dot and boundary shares" })[0]);
    fireEvent.click(within(table).getByRole("button", { name: "Show all 11" }));
    const last = within(within(table).getAllByRole("row")[11]).getAllByRole("cell").map((c) => c.textContent);
    expect(last).toEqual(["Player 11", "36 (4)", "1", "-", ""]); // under six balls: folded until asked for, and no rates
    expect(asked).toEqual(["p/00.json", "p/00-vs.json"]); // he has not bowled, so no bowling file is fetched
  });

  it("lists the next opponent's players first, above the full record", async () => {
    open({}, { team: "Blues", confirmed: false, ids: new Set([11, 2, 99]) }); // 99 has never bowled to him
    const next = await screen.findByLabelText("In the Blues squad: bowlers faced");
    expect(within(next).getByText("In the Blues squad: bowlers faced · 2")).toBeTruthy();
    expect(within(next).getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[0].textContent)).toEqual(["Player 2", "Player 11"]); // most balls first
    expect(within(next).queryByText(/Ball-by-ball/)).toBeNull(); // the coverage note stays on the full table
    expect(screen.queryByLabelText("Bowlers faced")).toBeNull(); // the full record waits to be asked for
    fireEvent.click(screen.getByRole("button", { name: "All opponents" }));
    expect(within(screen.getByLabelText("Bowlers faced")).getByText("Bowlers faced · 11")).toBeTruthy();
  });

  it("says so when nobody in the next opponent's eleven is on record", async () => {
    open({}, { team: "Blues", confirmed: true, ids: new Set([99]) });
    expect(await screen.findByText("No balls on record against anyone in the Blues XI.")).toBeTruthy();
  });

  it("draws nothing on a build without the records", async () => {
    const asked = open({ vs: 0 });
    await Promise.resolve();
    expect(screen.queryByText("Head to head")).toBeNull();
    expect(asked).toEqual([]);
  });
});
