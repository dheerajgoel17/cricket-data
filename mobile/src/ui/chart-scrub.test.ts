import { barCenter, barPct, clampTipX, formatReadout, formatScrubValue, scrubIndex, valueAtY } from "./chart-scrub";

// 5 bars, gap 4, plot 100 wide: each bar is (100 - 16) / 5 = 16.8, pitch 20.8
describe("scrubIndex", () => {
  it("finds the bar under the finger and the nearest across a gap", () => {
    expect(scrubIndex(0, 100, 5, 4)).toBe(0);
    expect(scrubIndex(10, 100, 5, 4)).toBe(0);
    expect(scrubIndex(20.8, 100, 5, 4)).toBe(1);
    expect(scrubIndex(18.5, 100, 5, 4)).toBe(0); // in the gap, 18.5 + 2 < 20.8
    expect(scrubIndex(19.0, 100, 5, 4)).toBe(1); // past the gap's midpoint
  });
  it("clamps past either end and survives a single bar", () => {
    expect(scrubIndex(-50, 100, 5, 4)).toBe(0);
    expect(scrubIndex(500, 100, 5, 4)).toBe(4);
    expect(scrubIndex(40, 100, 1, 4)).toBe(0);
    expect(scrubIndex(40, 100, 0, 4)).toBe(0);
  });
});

describe("barCenter", () => {
  it("is the middle of the bar", () => {
    expect(barCenter(0, 100, 5, 4)).toBeCloseTo(8.4);
    expect(barCenter(4, 100, 5, 4)).toBeCloseTo(91.6);
  });
});

describe("clampTipX", () => {
  it("centres, then stays inside the plot", () => {
    expect(clampTipX(50, 200, 100)).toBe(0);
    expect(clampTipX(100, 300, 100)).toBe(50);
    expect(clampTipX(290, 300, 100)).toBe(200);
  });
});

describe("valueAtY", () => {
  it("maps the finger height to the axis in halves, clamped", () => {
    expect(valueAtY(0, 200, 10)).toBe(10);
    expect(valueAtY(200, 200, 10)).toBe(0);
    expect(valueAtY(100, 200, 10)).toBe(5);
    expect(valueAtY(-30, 200, 10)).toBe(10);
    expect(valueAtY(999, 200, 10)).toBe(0);
    expect(valueAtY(88, 200, 10)).toBe(5.5); // 5.6 -> nearest half
    expect(valueAtY(50, 0, 10)).toBe(0);
  });
});

describe("readout", () => {
  it("drops a trailing .0 and names a missed game", () => {
    expect(formatScrubValue(42)).toBe("42");
    expect(formatScrubValue(4.5)).toBe("4.5");
    expect(formatReadout(42, "6/9", "IND")).toBe("42 · 6/9 IND");
    expect(formatReadout(null, "6/9")).toBe("DNP · 6/9");
    expect(formatReadout(0, "6/9", "")).toBe("0 · 6/9");
  });
});

describe("barPct", () => {
  it("is the share of the axis, capped at the top", () => {
    expect(barPct(5, 10)).toBe(50);
    expect(barPct(12, 10)).toBe(100);
  });
  it("keeps a sliver for zero and survives a flat axis", () => {
    expect(barPct(0, 10)).toBe(1.5);
    expect(barPct(3, 0)).toBe(1.5);
  });
});
