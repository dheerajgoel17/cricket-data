import { SHEET_CLOSE_DISTANCE, SHEET_CLOSE_VELOCITY, shouldCloseSheet } from "@/ui/sheet-rule";

describe("shouldCloseSheet", () => {
  it("closes on a long pull down", () => expect(shouldCloseSheet(SHEET_CLOSE_DISTANCE + 1, 0)).toBe(true));
  it("springs back on a short slow pull", () => expect(shouldCloseSheet(40, 100)).toBe(false));
  it("closes on a quick downward flick", () => expect(shouldCloseSheet(30, SHEET_CLOSE_VELOCITY + 1)).toBe(true));
  it("ignores a tiny jitter even when fast", () => expect(shouldCloseSheet(5, 2000)).toBe(false));
  it("never closes on an upward drag", () => expect(shouldCloseSheet(-200, -2000)).toBe(false));
});
