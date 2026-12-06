import { iconLayer, MIN_ICON, MIN_STRIP, stripLayer } from "./tab-morph";

describe("tab dock morph maths", () => {
  it("strip is full size and opaque when open, gone and small when folded", () => {
    expect(stripLayer(0)).toEqual({ opacity: 1, scale: 1 });
    expect(stripLayer(1)).toEqual({ opacity: 0, scale: MIN_STRIP });
  });
  it("strip is invisible by the halfway point, scale is linear", () => {
    expect(stripLayer(0.5).opacity).toBe(0);
    expect(stripLayer(0.5).scale).toBeCloseTo(1 - (1 - MIN_STRIP) / 2);
    expect(stripLayer(0.25).opacity).toBe(0.5);
  });
  it("icon is hidden and small when open, full when folded, and appears only after halfway", () => {
    expect(iconLayer(0)).toEqual({ opacity: 0, scale: MIN_ICON });
    expect(iconLayer(1)).toEqual({ opacity: 1, scale: 1 });
    expect(iconLayer(0.5).opacity).toBe(0);
    expect(iconLayer(0.75).opacity).toBe(0.5);
  });
  it("clamps progress", () => {
    expect(stripLayer(-1)).toEqual(stripLayer(0));
    expect(iconLayer(2)).toEqual(iconLayer(1));
  });
});
