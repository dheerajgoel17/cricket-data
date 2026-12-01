import { describe, expect, it } from "vitest";
import { monthChips, monthRange } from "./tips-feed";

describe("tips month filter", () => {
  it("lists All time and a chip per month from the first tip, newest first", () => {
    expect(monthChips("2026-10-20T10:00:00Z", new Date(2026, 11, 1)).map(([k]) => k)).toEqual(["all", "2026-12", "2026-11", "2026-10"]);
  });
  it("offers nothing when the record is in one month or unknown", () => {
    expect(monthChips("2026-12-01T10:00:00Z", new Date(2026, 11, 15))).toEqual([]);
    expect(monthChips(undefined)).toEqual([]);
  });
  it("turns a month key into local-time ISO bounds", () => {
    const r = monthRange("2026-11")!;
    expect(new Date(r.from).getMonth()).toBe(10);
    expect(new Date(r.to).getMonth()).toBe(11);
    expect(monthRange("all")).toBeNull();
    expect(monthRange("2026-13")).toBeNull();
  });
});
