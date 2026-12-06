import { clampRate, litAmount, rateBand, rateLabel, tickDir } from "@/ui/ring-math";

describe("ring-math", () => {
  test("ticks light clockwise, the leading one part-lit", () => {
    expect(litAmount(0, 0, 20)).toBe(0);
    expect(litAmount(0.5, 9, 20)).toBe(1);
    expect(litAmount(0.5, 10, 20)).toBe(0);
    expect(litAmount(0.525, 10, 20)).toBeCloseTo(0.5, 10);
    expect(litAmount(1, 19, 20)).toBe(1);
  });
  test("tick directions start at 12 o'clock and go clockwise", () => {
    const top = tickDir(0, 20), right = tickDir(5, 20), bottom = tickDir(10, 20), left = tickDir(15, 20);
    expect(top.x).toBeCloseTo(0, 10); expect(top.y).toBeCloseTo(-1, 10);
    expect(right.x).toBeCloseTo(1, 10); expect(right.y).toBeCloseTo(0, 10);
    expect(bottom.y).toBeCloseTo(1, 10);
    expect(left.x).toBeCloseTo(-1, 10);
  });
  test("bands match the hit-rate colours: green from 60%, amber from 40%, red below", () => {
    expect(rateBand(0.6)).toBe("hit");
    expect(rateBand(0.599)).toBe("mid");
    expect(rateBand(0.4)).toBe("mid");
    expect(rateBand(0.399)).toBe("miss");
    expect(rateBand(null)).toBe("none");
  });
  test("labels and clamping", () => {
    expect(rateLabel(0.555)).toBe("56%");
    expect(rateLabel(null)).toBe("–");
    expect(rateLabel(NaN)).toBe("–");
    expect(clampRate(1.4)).toBe(1);
    expect(clampRate(-1)).toBe(0);
  });
});
