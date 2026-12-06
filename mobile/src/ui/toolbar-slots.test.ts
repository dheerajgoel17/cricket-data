import { CHAR_W, PAD, pillWidth, rowWidth, slotAt, slotRight } from "@/ui/toolbar-slots";

describe("animated-toolbar", () => {
  test("rowWidth is slots plus gaps", () => {
    expect(rowWidth(0, 40, 8)).toBe(0);
    expect(rowWidth(1, 40, 8)).toBe(40);
    expect(rowWidth(2, 40, 8)).toBe(88);
  });
  test("slotAt picks the slot under the finger, splits a gap in half, clamps the ends", () => {
    expect(slotAt(0, 2, 40, 8)).toBe(0);
    expect(slotAt(39, 2, 40, 8)).toBe(0);
    expect(slotAt(43, 2, 40, 8)).toBe(0); // first half of the gap
    expect(slotAt(45, 2, 40, 8)).toBe(1); // second half of the gap
    expect(slotAt(87, 2, 40, 8)).toBe(1);
    expect(slotAt(-50, 2, 40, 8)).toBe(0);
    expect(slotAt(500, 2, 40, 8)).toBe(1);
    expect(slotAt(10, 0, 40, 8)).toBe(-1);
  });
  test("slotRight is the right edge of the slot", () => {
    expect(slotRight(0, 40, 8)).toBe(40);
    expect(slotRight(1, 40, 8)).toBe(88);
  });
  test("pillWidth grows with the label and is wider than the slot", () => {
    expect(pillWidth("Share", 40)).toBe(Math.round(40 + 5 * CHAR_W + PAD));
    expect(pillWidth("Save", 40)).toBeLessThan(pillWidth("Add to watchlist", 40));
    expect(pillWidth("", 40)).toBeGreaterThan(40);
  });
});
