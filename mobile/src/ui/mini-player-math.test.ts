import { dragProgress, DRAG_SPAN, HEAD_H, lerp, MAX_ROWS, panelHeight, panelWidth, ROW_H, staysOpen, visibleRows } from "@/ui/mini-player-math";

describe("mini player maths", () => {
  it("lerps and clamps", () => {
    expect(lerp(40, 200, 0)).toBe(40);
    expect(lerp(40, 200, 0.5)).toBe(120);
    expect(lerp(40, 200, 1)).toBe(200);
  });
  it("drag progress follows the finger down and ignores an upward drag", () => {
    expect(dragProgress(0)).toBe(1);
    expect(dragProgress(DRAG_SPAN / 2)).toBe(0.5);
    expect(dragProgress(DRAG_SPAN * 3)).toBe(0);
    expect(dragProgress(-50)).toBe(1);
  });
  it("release: stays open past 0.8, closes below it or on a fast fling", () => {
    expect(staysOpen(0.9, 0)).toBe(true);
    expect(staysOpen(0.8, 0)).toBe(false);
    expect(staysOpen(0.5, 0)).toBe(false);
    expect(staysOpen(0.95, 1200)).toBe(false);
  });
  it("shows at most MAX_ROWS rows and counts the rest", () => {
    expect(visibleRows([1, 2, 3])).toEqual({ rows: [1, 2, 3], hidden: 0 });
    expect(visibleRows([1, 2, 3, 4, 5, 6, 7])).toEqual({ rows: [1, 2, 3, 4, 5], hidden: 2 });
    expect(MAX_ROWS).toBe(5);
  });
  it("sizes the panel", () => {
    expect(panelHeight(2)).toBe(HEAD_H + 2 * ROW_H);
    expect(panelHeight(5, 2)).toBe(HEAD_H * 2 + 5 * ROW_H);
    expect(panelWidth(390, 16)).toBe(358);
    expect(panelWidth(800, 16)).toBe(360);
  });
});
