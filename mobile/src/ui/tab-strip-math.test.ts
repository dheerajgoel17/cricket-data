import { centerOffset, workletEmphasis, workletSegmentAt, workletThumbAt } from "@/ui/tab-strip-math";

describe("tab strip maths", () => {
  it("finds the segment under a finger, clamped to the track", () => {
    // track 304 wide, 2 inset, 3 segments of 100
    expect(workletSegmentAt(10, 304, 3, 2)).toBe(0);
    expect(workletSegmentAt(160, 304, 3, 2)).toBe(1);
    expect(workletSegmentAt(300, 304, 3, 2)).toBe(2);
    expect(workletSegmentAt(-40, 304, 3, 2)).toBe(0);
    expect(workletSegmentAt(900, 304, 3, 2)).toBe(2);
    expect(workletSegmentAt(5, 304, 1, 2)).toBe(0);
  });
  it("places a dragged thumb by its centre and clamps it", () => {
    expect(workletThumbAt(52, 304, 3, 2)).toBeCloseTo(0, 5);
    expect(workletThumbAt(152, 304, 3, 2)).toBeCloseTo(1, 5);
    expect(workletThumbAt(0, 304, 3, 2)).toBe(0);
    expect(workletThumbAt(999, 304, 3, 2)).toBe(2);
  });
  it("fades a label's emphasis linearly with the thumb's distance", () => {
    expect(workletEmphasis(1, 1)).toBe(1);
    expect(workletEmphasis(1.25, 1)).toBeCloseTo(0.75, 5);
    expect(workletEmphasis(0.5, 1)).toBeCloseTo(0.5, 5);
    expect(workletEmphasis(0, 2)).toBe(0);
  });
  it("centres a tab in a scrolling strip without overscrolling", () => {
    expect(centerOffset(500, 80, 360, 900)).toBe(360); // 540 - 180
    expect(centerOffset(0, 80, 360, 900)).toBe(0);
    expect(centerOffset(840, 60, 360, 900)).toBe(540); // clamped to content - view
    expect(centerOffset(10, 50, 400, 300)).toBe(0); // fits: no scroll
  });
});

import { workletSwipeTarget } from "@/ui/tab-strip-math";
describe("swipe between tabs", () => {
  it("moves one tab on a long drag or a fast fling, never past the ends", () => {
    expect(workletSwipeTarget(1, 3, -90, 0, 60, 600)).toBe(2);
    expect(workletSwipeTarget(1, 3, 90, 0, 60, 600)).toBe(0);
    expect(workletSwipeTarget(1, 3, -10, -900, 60, 600)).toBe(2);
    expect(workletSwipeTarget(1, 3, -10, 100, 60, 600)).toBe(1);
    expect(workletSwipeTarget(2, 3, -200, -900, 60, 600)).toBe(2);
    expect(workletSwipeTarget(0, 3, 200, 900, 60, 600)).toBe(0);
  });
});

import { edgeFade } from "@/ui/tab-strip-math";
describe("edgeFade", () => {
  it("shows only the right fade at the start", () => expect(edgeFade(0, 300, 600)).toEqual({ left: 0, right: 1 }));
  it("shows both in the middle", () => expect(edgeFade(100, 300, 600)).toEqual({ left: 1, right: 1 }));
  it("shows only the left fade at the end", () => expect(edgeFade(300, 300, 600)).toEqual({ left: 1, right: 0 }));
  it("is off when the strip does not scroll", () => expect(edgeFade(0, 300, 300)).toEqual({ left: 0, right: 0 }));
  it("ramps in over 24px", () => expect(edgeFade(12, 300, 600).left).toBe(0.5));
});
