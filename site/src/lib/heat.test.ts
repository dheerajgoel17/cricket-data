import { describe, expect, it } from "vitest";
import { heatClass, heatGridRows, heatStep, rateClass, rateStep, relativeHeat } from "./heat";

describe("heat", () => {
  it("steps a value against the line by how far it cleared or missed", () => {
    expect(heatStep(60, 39.5)).toBe(2);
    expect(heatStep(45, 39.5)).toBe(1);
    expect(heatStep(39.5, 39.5)).toBe(0);
    expect(heatStep(30, 39.5)).toBe(-1);
    expect(heatStep(10, 39.5)).toBe(-2);
  });

  it("uses the same steps for a hit rate", () => {
    expect(rateStep(0.8)).toBe(2);
    expect(rateStep(0.5)).toBe(0);
    expect(rateStep(0.1)).toBe(-2);
    expect(rateStep(null)).toBeNull();
  });

  it("maps steps onto token classes", () => {
    expect(heatClass(2)).toContain("bg-primary");
    expect(heatClass(-2)).toContain("bg-miss");
    expect(rateClass(null)).toContain("bg-muted");
  });

  it("keeps the value in foreground ink on every coloured heat fill", () => {
    for (const step of [-2, -1, 0, 1, 2] as const) {
      expect(heatClass(step)).toContain("text-foreground");
      expect(heatClass(step)).not.toMatch(/text-(?:primary|miss|amber)\b/);
    }
  });

  it("scales a grid min–max onto 0–1 and leaves gaps null", () => {
    expect(relativeHeat([10, 20, null, 30])).toEqual([0, 0.5, null, 1]);
    expect(relativeHeat([4, 4, 4])).toEqual([0.5, 0.5, 0.5]);
    expect(relativeHeat([null, null])).toEqual([null, null]);
  });

  it("builds HeatGrid cells from numeric rows", () => {
    const rows = heatGridRows([
      { label: "PP", values: [12, 24] },
      { label: "Death", values: [null, 36] },
    ]);
    expect(rows[0].cells[0]).toEqual({ text: "12", p: 0 });
    expect(rows[1].cells[0]).toEqual({ text: "–", p: null });
    expect(rows[1].cells[1].text).toBe("36");
    expect(rows[1].cells[1].p).toBe(1);
  });

  it("relativeHeat min–max maps and heatGridRows keep nulls", () => {
    expect(relativeHeat([10, 20, null])).toEqual([0, 1, null]);
    const rows = heatGridRows([{ label: "SR", values: [100, 140] }]);
    expect(rows[0].cells[0].text).toBe("100");
    expect(rows[0].cells[1].p).toBe(1);
  });
});
