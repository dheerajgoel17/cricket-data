import { blend, chartHeight, groupRect, sharesOf, stackRect, type Layout } from "@/ui/stack-bars-layout";

const l: Layout = { gap: 4, labelW: 40, groupH: 100, rowH: 20 };

describe("stack-bars layout", () => {
  test("shares add to one and clamp", () => {
    expect(sharesOf(0.25)).toEqual([0.25, 0.75]);
    expect(sharesOf(1.4)).toEqual([1, 0]);
    expect(sharesOf(-1)).toEqual([0, 1]);
  });

  test("grouped bars stand on the baseline, tall as their share, side by side", () => {
    const a = groupRect(0, 0, 4, 400, 0.6, l), b = groupRect(0, 1, 4, 400, 0.4, l);
    expect(a.h).toBe(60); expect(a.y + a.h).toBe(100); // bottom edge on the baseline
    expect(b.h).toBe(40); expect(b.y + b.h).toBe(100);
    expect(b.x).toBeGreaterThan(a.x + a.w - 0.001);
    expect(groupRect(1, 0, 4, 400, 0.5, l).x).toBeGreaterThan(b.x + b.w); // the next group is to the right
    expect(groupRect(3, 1, 4, 400, 1, l).x + groupRect(3, 1, 4, 400, 1, l).w).toBeLessThanOrEqual(400);
  });

  test("stacked: the over bar starts after the label column and the under bar fills the rest of the width", () => {
    const o = stackRect(2, 0, 400, 0.75, l), u = stackRect(2, 1, 400, 0.75, l);
    expect(o.x).toBe(40); expect(o.w).toBe(270); // 0.75 of 360
    expect(u.x).toBe(310); expect(u.w).toBe(90);
    expect(o.w + u.w).toBe(360);
    expect(o.y).toBeGreaterThanOrEqual(2 * 20); expect(o.y + o.h).toBeLessThanOrEqual(3 * 20);
  });

  test("blend runs from one layout to the other", () => {
    const a = groupRect(0, 0, 2, 200, 0.5, l), b = stackRect(0, 0, 200, 0.5, l);
    expect(blend(a, b, 0)).toEqual(a);
    expect(blend(a, b, 1)).toEqual(b);
    expect(blend(a, b, 0.5).x).toBeCloseTo((a.x + b.x) / 2);
  });

  test("the chart is as tall as the grouped chart, then as the rows", () => {
    expect(chartHeight(5, 0, l)).toBe(100);
    expect(chartHeight(5, 1, l)).toBe(100); // 5 rows of 20
    expect(chartHeight(8, 1, l)).toBe(160);
    expect(chartHeight(8, 0.5, l)).toBe(130);
  });
});
