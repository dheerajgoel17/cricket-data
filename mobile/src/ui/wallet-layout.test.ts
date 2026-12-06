import { BELOW_PEEK, BEHIND_SCALE, CARD_HEIGHT, PEEK, closes, dragOffset, roleOf, scaleOf, slideTarget, stackHeight, stackTop } from "@/ui/wallet-layout";

describe("wallet-stack layout", () => {
  test("cards rest one peek apart", () => {
    expect([0, 1, 2].map((i) => stackTop(i))).toEqual([0, PEEK, 2 * PEEK]);
  });

  test("the content is as tall as the stack: the last card in full, the rest their peek", () => {
    expect(stackHeight(0)).toBe(0); // empty
    expect(stackHeight(1)).toBe(CARD_HEIGHT); // one card shows whole
    expect(stackHeight(4)).toBe(CARD_HEIGHT + 3 * PEEK);
  });

  test("roles follow the open card", () => {
    expect([0, 1, 2, 3].map((i) => roleOf(i, -1))).toEqual(["idle", "idle", "idle", "idle"]);
    expect([0, 1, 2, 3].map((i) => roleOf(i, 2))).toEqual(["above", "above", "selected", "below"]);
    expect(roleOf(0, 0)).toBe("selected"); // a lone card opens like any other
  });

  test("the opened card and those above go to the top of the screen, below ones to the bottom", () => {
    const top = stackTop(2), anchor = 30, viewport = 800;
    expect(slideTarget("idle", top, anchor, viewport)).toBe(0);
    expect(slideTarget("selected", top, anchor, viewport)).toBe(anchor - top); // lands at scroll offset
    expect(top + slideTarget("selected", top, anchor, viewport)).toBe(anchor);
    expect(slideTarget("above", stackTop(0), anchor, viewport)).toBe(anchor); // behind it, same spot
    expect(stackTop(3) + slideTarget("below", stackTop(3), anchor, viewport)).toBe(anchor + viewport - BELOW_PEEK);
  });

  test("only cards above shrink", () => {
    expect(scaleOf("above")).toBe(BEHIND_SCALE);
    expect(["idle", "selected", "below"].map((r) => scaleOf(r as never))).toEqual([1, 1, 1]);
  });

  test("a drag closes past 11% of the viewport and not at it", () => {
    expect(closes(88, 800)).toBe(false);
    expect(closes(89, 800)).toBe(true);
    expect(closes(-300, 800)).toBe(false);
  });

  test("the opened card only follows a downward drag", () => {
    expect(dragOffset(-20)).toBe(0);
    expect(dragOffset(35)).toBe(35);
  });
});
