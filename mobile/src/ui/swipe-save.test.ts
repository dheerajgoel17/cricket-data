import { SAVE_THRESHOLD, SAVE_W, canSwipeSave, iconScale, iconShift, pastThreshold, reveal } from "@/ui/swipe-save";

describe("swipe-save", () => {
  test("reveal follows a left swipe and clamps", () => {
    expect(reveal(0)).toBe(0);
    expect(reveal(24)).toBe(0); // a drag to the right shows nothing
    expect(reveal(-SAVE_W / 2)).toBe(0.5);
    expect(reveal(-SAVE_W * 3)).toBe(1);
  });

  test("the threshold is 55% of the action width", () => {
    expect(SAVE_THRESHOLD).toBeCloseTo(52.8);
    expect(pastThreshold(-52)).toBe(false);
    expect(pastThreshold(-53)).toBe(true);
    expect(pastThreshold(10)).toBe(false);
  });

  test("the icon slides in from a third of the width", () => {
    expect(iconShift(0)).toBe(SAVE_W / 3);
    expect(iconShift(-SAVE_W)).toBe(0);
    expect(iconShift(-SAVE_W / 2)).toBe(SAVE_W / 6);
  });

  test("the icon grows with the swipe and is full size at the threshold", () => {
    expect(iconScale(0)).toBe(0);
    expect(iconScale(12)).toBe(0);
    expect(iconScale(-SAVE_THRESHOLD / 2)).toBeCloseTo(0.5);
    expect(iconScale(-SAVE_THRESHOLD)).toBe(1);
    expect(iconScale(-SAVE_W * 2)).toBe(1);
  });

  test("a row without a player cannot be saved", () => {
    expect(canSwipeSave(-1)).toBe(false);
    expect(canSwipeSave(0)).toBe(true);
  });
});
