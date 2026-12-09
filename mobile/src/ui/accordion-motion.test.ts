import { bodyHeight, bodyOpacity, chevronDeg, clamp01 } from "./accordion-motion";

describe("accordion motion maths", () => {
  it("clamps progress", () => { expect(clamp01(-0.2)).toBe(0); expect(clamp01(1.3)).toBe(1); expect(clamp01(0.4)).toBe(0.4); });
  it("height is measured × progress and never past the content", () => {
    expect(bodyHeight(0, 200)).toBe(0);
    expect(bodyHeight(0.25, 200)).toBe(50);
    expect(bodyHeight(1.12, 200)).toBe(200);
  });
  it("fades in over the first half", () => { expect(bodyOpacity(0.25)).toBe(0.5); expect(bodyOpacity(0.5)).toBe(1); expect(bodyOpacity(0.9)).toBe(1); });
  it("chevron points down when shut and up when open (may overshoot with the spring)", () => {
    expect(chevronDeg(0)).toBe(90);
    expect(chevronDeg(1)).toBe(-90);
    expect(chevronDeg(0.5)).toBe(0);
    expect(chevronDeg(1.1)).toBeCloseTo(-108);
  });
});
