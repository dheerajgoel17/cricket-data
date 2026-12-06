import { dedupeRows } from "./dedupe-rows";

const base = { idx: 3401, stat: "runs", line: 21.5, side: "over", inn: 1, start: "2026-12-06T10:00:00Z", fmt: "T20", match: "A vs B" };

describe("dedupeRows", () => {
  it("drops a repeated line and keeps the first", () => {
    const a = { ...base, tag: "first" };
    const b = { ...base, tag: "second" };
    expect(dedupeRows([a, b])).toEqual([a]);
  });
  it("keeps lines that differ in line, side, stat or innings", () => {
    const rows = [base, { ...base, line: 22.5 }, { ...base, side: "under" }, { ...base, stat: "fours" }, { ...base, inn: 0 }];
    expect(dedupeRows(rows)).toHaveLength(5);
  });
  it("keeps order and returns a new list", () => {
    const rows = [{ ...base, idx: 1 }, { ...base, idx: 2 }, { ...base, idx: 1 }];
    expect(dedupeRows(rows).map((r) => r.idx)).toEqual([1, 2]);
  });
});
