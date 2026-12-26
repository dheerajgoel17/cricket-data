import { describe, expect, it } from "vitest";
import { matchIndexForFixture } from "@cricket/engine/innings-charts.js";
import { historyAtVenue, historyFixture } from "./ground";

const teams = [{ n: "India A", g: 1 }, { n: "England A", g: 1 }];
const store = {
  n: 2, teams, venues: ["Mumbai"], events: ["England A Women tour of India"],
  teamName: (i: number) => `${teams[i].n} (W)`,
  venueName: () => "Mumbai",
  // two meetings on one day
  M: { id: ["x", "y"], d: ["2026-12-05", "2026-12-05"], a: [0, 0], b: [1, 1], f: [0, 0], g: [1, 1], v: [0, 0], e: [0, 0], w: [0, 1], r: [0, 0], inn: [[[1, 195, 5, 120], [0, 196, 2, 98]], []] },
};

describe("history fixtures", () => {
  it("opens a past match from the id its card links to", () => {
    const fx = historyFixture(store, "2026-12-05-india-a-w-v-england-a-w");
    expect(fx).toMatchObject({ a: "India A (W)", b: "England A (W)", status: "Completed", gender: "female", storeMatch: 0, result: "India A (W) won" });
  });
  it("keeps the two games of a double-header apart", () => {
    const ids = historyAtVenue(store, "Mumbai").map((f) => f.id);
    expect(new Set(ids).size).toBe(2);
    const second = historyFixture(store, "2026-12-05-india-a-w-v-england-a-w-2");
    expect(second?.storeMatch).toBe(1);
    expect(matchIndexForFixture(store, second)).toBe(1);
  });
  it("is null for a match the history does not hold", () => {
    expect(historyFixture(store, "2026-12-06-india-a-w-v-england-a-w")).toBeNull();
    expect(historyFixture(store, "nonsense")).toBeNull();
  });
});

describe("a schedule's own id for a past match", () => {
  const one = { ...store, n: 1 };
  it("finds it whatever the women tag, side order, or a next-day date", () => {
    for (const id of ["2026-12-05-india-a-women-v-england-a-women", "2026-12-05-england-a-women-v-india-a-women", "2026-12-04-india-a-women-v-england-a-women"]) expect(historyFixture(one, id)?.storeMatch).toBe(0);
  });
  it("never crosses men and women, or guesses between two games", () => {
    expect(historyFixture(one, "2026-12-05-india-a-v-england-a")).toBeNull();
    expect(historyFixture(store, "2026-12-05-england-a-women-v-india-a-women")).toBeNull();
  });
});
