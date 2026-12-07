import { areaPath, heldAt, monotonePath, snapTime, unionTimes } from "@cricket/engine/smooth-line.js";

describe("smooth-line", () => {
  test("unionTimes merges and sorts", () => {
    expect(unionTimes([[{ t: 5, y: 1 }, { t: 9, y: 2 }], [{ t: 1, y: 3 }, { t: 5, y: 4 }]])).toEqual([1, 5, 9]);
    expect(unionTimes([])).toEqual([]);
  });
  test("heldAt holds the latest logged value, the first before the series began", () => {
    const p = [{ t: 10, y: 1.5 }, { t: 20, y: 1.8 }];
    expect(heldAt(p, 5)).toBe(1.5);
    expect(heldAt(p, 10)).toBe(1.5);
    expect(heldAt(p, 19)).toBe(1.5);
    expect(heldAt(p, 20)).toBe(1.8);
    expect(heldAt(p, 99)).toBe(1.8);
  });
  test("snapTime picks the nearest logged time, the earlier on a tie", () => {
    expect(snapTime([0, 10, 40], 4)).toBe(0);
    expect(snapTime([0, 10, 40], 6)).toBe(10);
    expect(snapTime([0, 10, 40], 5)).toBe(0);
    expect(snapTime([0, 10, 40], 99)).toBe(40);
  });
  test("monotonePath: empty, one point, a straight run stays straight", () => {
    expect(monotonePath([], [])).toBe("");
    expect(monotonePath([3], [7])).toBe("M3 7h0");
    expect(monotonePath([0, 10, 20], [0, 10, 20])).toBe("M0 0C3.3 3.3 6.7 6.7 10 10C13.3 13.3 16.7 16.7 20 20");
  });
  test("monotonePath never overshoots: a flat step has flat tangents and control y stays inside the neighbours", () => {
    const d = monotonePath([0, 10, 20, 30], [10, 10, 40, 40]);
    const ys = [...d.matchAll(/C([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/g)].flatMap((m) => [m[2], m[4]].map(Number));
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(10);
    expect(Math.max(...ys)).toBeLessThanOrEqual(40);
    expect(d.startsWith("M0 10C3.3 10 ")).toBe(true);
  });
  test("areaPath closes down to the floor", () => {
    expect(areaPath("M0 5L10 8", 0, 10, 20)).toBe("M0 5L10 8L10 20L0 20Z");
    expect(areaPath("", 0, 10, 20)).toBe("");
  });
});
