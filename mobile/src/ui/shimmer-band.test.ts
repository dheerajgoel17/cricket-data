import { BANDS, MAX_SWEEP_MS, MIN_SWEEP_MS, bandWidth, sweepMs, sweepRange, visibleShare } from "@/ui/shimmer-band";

describe("shimmer-text", () => {
  test("band width is a share of the text, never below 12 pt, zero for an unmeasured text", () => {
    expect(bandWidth(200, 0.5)).toBe(100);
    expect(bandWidth(200, 0.22)).toBe(44);
    expect(bandWidth(20, 0.22)).toBe(12);
    expect(bandWidth(0, 0.5)).toBe(0);
    expect(bandWidth(NaN, 0.5)).toBe(0);
    expect(bandWidth(Infinity, 0.5)).toBe(0);
  });

  test("the bright core is narrower than the shoulder it sits on", () => {
    expect(BANDS[0].frac).toBeGreaterThan(BANDS[1].frac);
  });

  test("a sweep runs from fully off the left edge to fully off the right one", () => {
    expect(sweepRange(200, 100)).toEqual({ from: -100, to: 200 });
  });

  test("a sweep takes the distance at the speed, clamped", () => {
    expect(sweepMs(200, 100)).toBe(1875); // (200 + 100) / 160 s
    expect(sweepMs(40, 12)).toBe(MIN_SWEEP_MS);
    expect(sweepMs(900, 450)).toBe(MAX_SWEEP_MS);
    expect(sweepMs(0, 10)).toBe(MAX_SWEEP_MS);
    expect(sweepMs(NaN, 10)).toBe(MAX_SWEEP_MS);
  });

  test("the visible share is 0 off the ends, 1 inside and partial at the edges", () => {
    expect(visibleShare(-100, 100, 200)).toBe(0);
    expect(visibleShare(200, 100, 200)).toBe(0);
    expect(visibleShare(50, 100, 200)).toBe(1);
    expect(visibleShare(-50, 100, 200)).toBe(0.5);
    expect(visibleShare(150, 100, 200)).toBe(0.5);
    expect(visibleShare(10, 0, 200)).toBe(0);
  });
});
