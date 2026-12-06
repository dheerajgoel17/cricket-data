import { arcDash, dotDelays } from "@/ui/loader-math";

describe("loader maths", () => {
  it("draws one arc of the asked length and leaves the rest of the circle as gap", () => {
    const d = arcDash(40, 4, 30);
    expect(d.r).toBe(18);
    expect(d.circumference).toBeCloseTo(2 * Math.PI * 18, 6);
    expect(d.dash).toBe(`30 ${d.circumference - 30}`);
  });
  it("never lets the arc fill the whole ring or vanish", () => {
    const small = arcDash(12, 2, 500), tiny = arcDash(12, 2, 0);
    expect(small.dash.split(" ")[1]).toBe("1");
    expect(tiny.dash.startsWith("1 ")).toBe(true);
  });
  it("staggers the dots one step apart, at least one dot", () => {
    expect(dotDelays(3, 160)).toEqual([0, 160, 320]);
    expect(dotDelays(0, 160)).toEqual([0]);
    expect(dotDelays(2.9, 100)).toEqual([0, 100]);
  });
});
