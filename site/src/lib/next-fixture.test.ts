import { describe, expect, it } from "vitest";
import { currentOrNext, hasStarted } from "./next-fixture";

const NOW = Date.parse("2026-12-13T16:00:00Z");
const mine = (f: { a_ix: number }) => f.a_ix === 1;

describe("currentOrNext", () => {
  it("leads with the T20 on today over a later Test", () => {
    const list = [
      { a_ix: 1, fmt: "Test", start: "2026-12-17T08:00:00Z", status: "Scheduled" },
      { a_ix: 1, fmt: "T20", start: "2026-12-13T13:30:00Z", status: "Live" },
    ];
    expect(currentOrNext(list, mine, NOW)?.fmt).toBe("T20");
  });
  it("skips a completed match and one that ended long ago", () => {
    const list = [
      { a_ix: 1, fmt: "T20", start: "2026-12-13T09:00:00Z", status: "Completed" },
      { a_ix: 1, fmt: "T20", start: "2026-12-12T09:00:00Z", status: "Scheduled" },
      { a_ix: 1, fmt: "ODI", start: "2026-12-20", status: "Scheduled" },
    ];
    expect(currentOrNext(list, mine, NOW)?.fmt).toBe("ODI");
  });
  it("keeps a Test that started three days ago", () => {
    const list = [{ a_ix: 1, fmt: "Test", start: "2026-12-10T04:00:00Z", status: "Live" }, { a_ix: 2, fmt: "T20", start: "2026-12-14T09:00:00Z" }];
    expect(currentOrNext(list, mine, NOW)?.fmt).toBe("Test");
  });
  it("returns null with nothing of this team", () => {
    expect(currentOrNext([{ a_ix: 2, fmt: "T20", start: "2026-12-14T09:00:00Z" }], mine, NOW)).toBeNull();
    expect(hasStarted({ start: "2026-12-13T13:30:00Z" }, NOW)).toBe(true);
  });
});
