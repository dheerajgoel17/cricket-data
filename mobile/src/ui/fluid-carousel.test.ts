import { DRIFT, NEIGHBOUR_OPACITY, NEIGHBOUR_SCALE, fluidLook, slideProgress } from "@/ui/fluid-carousel";

describe("fluid-carousel", () => {
  test("progress is the signed slot distance from the focused card", () => {
    expect(slideProgress(0, 300, 0)).toBe(0);
    expect(slideProgress(0, 300, 1)).toBe(1);
    expect(slideProgress(300, 300, 1)).toBe(0);
    expect(slideProgress(450, 300, 1)).toBe(-0.5);
    expect(slideProgress(100, 0, 3)).toBe(0); // no size yet: nothing moves
  });

  test("the focused card is full size, fully opaque and in place", () => {
    expect(fluidLook(0, 300)).toEqual({ scale: 1, opacity: 1, translateX: -0 });
  });

  test("a neighbour one slot away takes the neighbour look and drifts toward the focus", () => {
    const right = fluidLook(1, 300);
    expect(right.scale).toBeCloseTo(NEIGHBOUR_SCALE);
    expect(right.opacity).toBeCloseTo(NEIGHBOUR_OPACITY);
    expect(right.translateX).toBeCloseTo(-DRIFT * 300);
    expect(fluidLook(-1, 300).translateX).toBeCloseTo(DRIFT * 300);
  });

  test("halfway is halfway, and further away is held (no overshoot)", () => {
    expect(fluidLook(0.5, 300).scale).toBeCloseTo(1 - (1 - NEIGHBOUR_SCALE) / 2);
    expect(fluidLook(0.5, 300).opacity).toBeCloseTo(1 - (1 - NEIGHBOUR_OPACITY) / 2);
    expect(fluidLook(5, 300)).toEqual(fluidLook(1, 300));
    expect(fluidLook(-5, 300)).toEqual(fluidLook(-1, 300));
  });
});
