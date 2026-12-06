import { lineOptions } from "@/lib/line-options";

describe("lineOptions", () => {
  it("runs every half run either side of the line", () => {
    const o = lineOptions(19.5, { span: 2 });
    expect(o).toEqual([18.5, 19, 19.5, 20, 20.5]);
  });
  it("never goes under the minimum", () => {
    expect(lineOptions(1, { min: 0.5, span: 4 })).toEqual([0.5, 1, 1.5, 2, 2.5, 3]);
  });
  it("uses the step of the market (fancy lines move by 5)", () => {
    expect(lineOptions(45, { step: 5, span: 2, min: 0 })).toEqual([35, 40, 45, 50, 55]);
  });
  it("always contains the current line, even off the grid", () => {
    expect(lineOptions(10.3, { span: 1 })).toContain(10.3);
  });
});
