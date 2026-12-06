import { TITLE_END, TITLE_START, titleMotion, titleProgress } from "./header-title-motion";

describe("header title motion", () => {
  it("is hidden at rest and above the top", () => {
    for (const y of [-80, 0, TITLE_START]) {
      const m = titleMotion(y);
      expect(m.title.opacity).toBe(0);
      expect(m.sub.opacity).toBe(0);
      expect(m.title.transform).toEqual([{ translateY: 10 }, { scale: 0.9 }]);
      expect(m.sub.transform).toEqual([{ translateY: 10 }, { scale: 0.75 }]);
    }
  });
  it("is settled once the hero name is gone", () => {
    const m = titleMotion(TITLE_END + 500);
    expect(m.title).toEqual({ opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] });
    expect(m.sub).toEqual({ opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] });
  });
  it("progresses linearly and the subtitle trails the title", () => {
    expect(titleProgress(80)).toBe(0.5);
    const m = titleMotion(80);
    expect(m.title.opacity).toBe(0.5);
    expect((m.title.transform[1] as { scale: number }).scale).toBeCloseTo(0.95);
    expect(m.sub.opacity).toBeLessThan(m.title.opacity);
  });
});
