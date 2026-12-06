import { axisTop, linePath, lineY, resample } from "@/ui/steddy-line";

describe("steddy-line", () => {
  test("lineY maps the axis onto the plot and clamps", () => {
    expect(lineY(0, 100, 10)).toBe(100);
    expect(lineY(10, 100, 10)).toBe(0);
    expect(lineY(2.5, 100, 10)).toBe(75);
    expect(lineY(99, 100, 10)).toBe(0);
    expect(lineY(-3, 100, 10)).toBe(100);
    expect(lineY(5, 100, 0)).toBe(100);
  });
  test("resample keeps the ends and interpolates between", () => {
    expect(resample([0, 10], 3)).toEqual([0, 5, 10]);
    expect(resample([4, 8, 12], 3)).toEqual([4, 8, 12]);
    expect(resample([2, 4, 6, 8, 10], 2)).toEqual([2, 10]);
    expect(resample([], 2)).toEqual([0, 0]);
    expect(resample([7], 3)).toEqual([7, 7, 7]);
    expect(resample([1, 2], 0)).toEqual([]);
  });
  test("linePath: empty, single value, straight when r is 0", () => {
    expect(linePath([], 100, 50, 10, 4)).toBe("");
    expect(linePath([5], 100, 50, 10, 4)).toBe("M0 25L100 25");
    expect(linePath([0, 10, 0], 100, 100, 10, 0)).toBe("M0 100L50 0L100 100");
  });
  test("linePath rounds a corner with a quadratic through the vertex", () => {
    // vertex (50,0); segments are 50 wide, 100 tall -> length ~111.8, r=10 pulls back 10 along each
    const d = linePath([0, 10, 0], 100, 100, 10, 10);
    expect(d.startsWith("M0 100L")).toBe(true);
    expect(d).toContain("Q50 0 ");
    expect(d.endsWith("L100 100")).toBe(true);
  });
  test("linePath shrinks the radius on short segments", () => {
    const d = linePath([0, 10, 0], 2, 100, 10, 50); // segments 1 wide: radius capped by half the length
    expect(d).toMatch(/^M0 100L/);
    const nums = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
    expect(Math.min(...nums)).toBeGreaterThanOrEqual(0);
  });
  test("axisTop fits the series and the line", () => {
    expect(axisTop([1, 3])).toBe(3);
    expect(axisTop([0], null)).toBe(2);
    expect(axisTop([1, 2], 2.5)).toBe(3);
    expect(axisTop([9.2], 4.5)).toBe(10);
  });
});
