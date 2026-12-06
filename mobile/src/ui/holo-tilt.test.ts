import { HOLD_MS, MAX_TILT, SHEEN_TRAVEL, norm, sheenAlpha, sheenShift, tilt } from "@/ui/holo-tilt";

describe("holo-tilt", () => {
  test("norm is -1..1 from the centre and clamps", () => {
    expect(norm(100, 200)).toBe(0);
    expect(norm(0, 200)).toBe(-1);
    expect(norm(200, 200)).toBe(1);
    expect(norm(150, 200)).toBe(0.5);
    expect(norm(-40, 200)).toBe(-1);
    expect(norm(999, 200)).toBe(1);
  });

  test("a card with no size yet does not move", () => {
    expect(norm(10, 0)).toBe(0);
    expect(norm(10, NaN)).toBe(0);
    expect(tilt(10, 10, 0, 0)).toEqual({ rx: -0, ry: 0 });
  });

  test("tilt leans away from the finger and stays within the cap", () => {
    expect(tilt(100, 50, 200, 100)).toEqual({ rx: -0, ry: 0 });
    expect(tilt(200, 50, 200, 100).ry).toBe(MAX_TILT);
    expect(tilt(0, 50, 200, 100).ry).toBe(-MAX_TILT);
    expect(tilt(100, 0, 200, 100).rx).toBe(MAX_TILT); // top edge tips the top away
    expect(tilt(100, 100, 200, 100).rx).toBe(-MAX_TILT);
    const far = tilt(5000, -5000, 200, 100);
    expect(far.ry).toBe(MAX_TILT);
    expect(far.rx).toBe(MAX_TILT);
  });

  test("the sheen trails the finger the other way, by a share of the card width", () => {
    expect(sheenShift(100, 200)).toBe(-0);
    expect(sheenShift(200, 200)).toBeCloseTo(-200 * SHEEN_TRAVEL);
    expect(sheenShift(0, 200)).toBeCloseTo(200 * SHEEN_TRAVEL);
  });

  test("sheen alpha is full at the centre, half at an edge, and scales with the hold", () => {
    expect(sheenAlpha(100, 50, 200, 100, 1)).toBe(1);
    expect(sheenAlpha(200, 50, 200, 100, 1)).toBe(0.5);
    expect(sheenAlpha(100, 50, 200, 100, 0)).toBe(0);
    expect(sheenAlpha(100, 50, 200, 100, 0.5)).toBe(0.5);
    expect(sheenAlpha(100, 50, 200, 100, 7)).toBe(1); // hold is clamped
  });

  test("the drag only takes over after a hold, so the rail keeps its swipe", () => {
    expect(HOLD_MS).toBeGreaterThanOrEqual(150);
  });
});
