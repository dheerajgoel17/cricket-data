import { pointX, pointY, scrubIndex } from "@/lib/curve";

describe("scrubIndex", () => {
  it("maps the ends and the middle", () => {
    expect(scrubIndex(0, 100, 5)).toBe(0);
    expect(scrubIndex(100, 100, 5)).toBe(4);
    expect(scrubIndex(50, 100, 5)).toBe(2);
  });
  it("snaps to the nearest point", () => {
    expect(scrubIndex(12, 100, 5)).toBe(0); // 0.48 of a step
    expect(scrubIndex(13, 100, 5)).toBe(1); // 0.52 of a step
  });
  it("clamps a finger that leaves the plot", () => {
    expect(scrubIndex(-40, 100, 5)).toBe(0);
    expect(scrubIndex(400, 100, 5)).toBe(4);
  });
  it("is safe with no width or fewer than two points", () => {
    expect(scrubIndex(10, 0, 5)).toBe(0);
    expect(scrubIndex(10, 100, 1)).toBe(0);
  });
});

describe("pointX / pointY", () => {
  it("places points evenly", () => {
    expect(pointX(0, 200, 5)).toBe(0);
    expect(pointX(2, 200, 5)).toBe(100);
    expect(pointX(4, 200, 5)).toBe(200);
  });
  it("puts the top value at the top pad and the bottom at the floor", () => {
    expect(pointY(10, 0, 10, 64, 4)).toBe(4);
    expect(pointY(0, 0, 10, 64, 4)).toBe(60);
    expect(pointY(5, 0, 10, 64, 4)).toBe(32);
  });
  it("a flat series sits on the floor instead of dividing by zero", () => {
    expect(Number.isFinite(pointY(3, 3, 3, 64, 4))).toBe(true);
  });
});
