import { arrowDeg, nextSort, sortableCols, sortedOrder } from "./table-sort";

describe("table sort", () => {
  it("cycles desc, asc, off and restarts on another column", () => {
    const a = nextSort(null, 2);
    expect(a).toEqual({ col: 2, dir: "desc" });
    const b = nextSort(a, 2);
    expect(b).toEqual({ col: 2, dir: "asc" });
    expect(nextSort(b, 2)).toBeNull();
    expect(nextSort(b, 1)).toEqual({ col: 1, dir: "desc" });
  });
  it("keeps the given order when nothing is chosen", () => {
    expect(sortedOrder([[3], [1], [2]], null)).toEqual([0, 1, 2]);
  });
  it("sorts numbers both ways, stable, empties last either way", () => {
    const v = [[2], [null], [5], [2], [NaN]];
    expect(sortedOrder(v, { col: 0, dir: "desc" })).toEqual([2, 0, 3, 1, 4]);
    expect(sortedOrder(v, { col: 0, dir: "asc" })).toEqual([0, 3, 2, 1, 4]);
  });
  it("sorts strings by locale", () => {
    expect(sortedOrder([["b"], ["a"], ["c"]], { col: 0, dir: "asc" })).toEqual([1, 0, 2]);
  });
  it("finds the sortable columns and turns the arrow", () => {
    expect(sortableCols([["x", null], ["y", undefined]], 2)).toEqual([true, false]);
    expect(arrowDeg("asc")).toBe(180);
    expect(arrowDeg("desc")).toBe(0);
    expect(arrowDeg(undefined)).toBe(0);
  });
});
