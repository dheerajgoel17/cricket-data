import { burstOffset, coverOpacity, hash01, layerDrift, MAX_SPARKS, LAYERS, sparkField } from "./spoiler-math";

describe("spoiler math", () => {
  test("hash01 is stable and in range", () => {
    expect(hash01(3, 4)).toBe(hash01(3, 4));
    for (let i = 0; i < 50; i++) { const v = hash01(i, i * 7); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
  });
  test("sparkField is deterministic, inside the box and capped", () => {
    const a = sparkField(120, 20), b = sparkField(120, 20);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(100);
    for (const s of a) { expect(s.x).toBeGreaterThanOrEqual(0); expect(s.x).toBeLessThanOrEqual(120); expect(s.y).toBeLessThanOrEqual(20); expect(s.layer).toBeLessThan(LAYERS); }
    expect(sparkField(4000, 400).length).toBeLessThanOrEqual(MAX_SPARKS * LAYERS);
    expect(sparkField(0, 10)).toEqual([]);
  });
  test("layerDrift loops without a seam and stays within the amplitude", () => {
    for (let l = 0; l < LAYERS; l++) {
      const s = layerDrift(0, l), e = layerDrift(1, l);
      expect(e.x).toBeCloseTo(s.x, 9); expect(e.y).toBeCloseTo(s.y, 9);
      for (let p = 0; p <= 1; p += 0.1) expect(Math.abs(layerDrift(p, l).x)).toBeLessThanOrEqual(2.2 + 1e-9);
    }
  });
  test("burstOffset pushes away from the tap, by at most push, and not at all without a tap", () => {
    expect(burstOffset(1, { x: 10, y: 0 }, { x: 0, y: 0 }, 14)).toEqual({ x: 14, y: 0 });
    const half = burstOffset(0.5, { x: 0, y: 6 }, { x: 0, y: 0 }, 14);
    expect(half.x).toBeCloseTo(0); expect(half.y).toBeCloseTo(7);
    expect(burstOffset(1, { x: 1, y: 1 }, null)).toEqual({ x: 0, y: 0 });
    expect(Number.isFinite(burstOffset(1, { x: 3, y: 3 }, { x: 3, y: 3 }).x)).toBe(true);
  });
  test("coverOpacity is 1 at rest and 0 before the end", () => {
    expect(coverOpacity(0)).toBe(1); expect(coverOpacity(1)).toBe(0); expect(coverOpacity(0.5)).toBeCloseTo(0.425);
  });
});
