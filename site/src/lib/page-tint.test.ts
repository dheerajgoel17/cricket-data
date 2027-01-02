import { describe, expect, it } from "vitest";
import { fromHsl, luminance, pageTheme, parseHex, tintOf, toHsl } from "./page-tint";

const rgb = (v: string) => v.match(/\d+/g)!.slice(0, 3).map(Number) as [number, number, number];

describe("page tint", () => {
  it("parses hex and rejects anything else", () => {
    expect(parseHex("#F2B705")).toEqual([242, 183, 5]);
    expect(parseHex("var(--primary)")).toBeNull();
    expect(pageTheme("var(--primary)")).toBeNull();
  });

  it("converts to and from hue / saturation / lightness (hand-computed)", () => {
    expect(toHsl([255, 0, 0])).toEqual([0, 1, 0.5]);
    expect(toHsl([0, 0, 255])).toEqual([240, 1, 0.5]);
    expect(toHsl([128, 128, 128])[1]).toBe(0);
    expect(fromHsl(120, 1, 0.25)).toEqual([0, 128, 0]); // C = .5, so green = 127.5 -> 128
    expect(fromHsl(0, 1, 0.5)).toEqual([255, 0, 0]);
    expect(fromHsl(200, 0, 0.4)).toEqual([102, 102, 102]); // no saturation: grey at 40%
  });

  it("keeps the hue, holds saturation between 30% and 55%, and stays deep", () => {
    const blue = tintOf([26, 43, 92]); // England navy: h 224.5, s .56 -> .45, dark accent -> l .155
    expect(blue.h).toBeCloseTo(224.5, 0);
    expect(blue.s).toBeCloseTo(0.4478 + 0.0, 1);
    expect(blue.l).toBe(0.155);
    const grey = tintOf([140, 140, 140]); // a colourless accent still gets the 30% floor
    expect(grey.s).toBe(0.3);
    const vivid = tintOf([255, 0, 0]);
    expect(vivid.s).toBe(0.55); // never neon
    expect(vivid.l).toBe(0.135);
  });

  it("pulls yellows toward amber so a dark gold is bronze, not olive", () => {
    const gold = tintOf([242, 183, 5]); // h 45
    expect(gold.h).toBeCloseTo(40.5, 1); // 38 + (45 - 35) * .25
    expect(gold.s).toBeCloseTo(0.55 * 0.85, 4);
    expect(tintOf([27, 218, 142]).h).toBeCloseTo(toHsl([27, 218, 142])[0], 5); // a green is left alone
  });

  it("keeps the body near neutral and quietens the hues that turn brown", () => {
    const spread = (v: string) => Math.max(...rgb(v)) - Math.min(...rgb(v));
    const gold = pageTheme("#F2B705")!, blue = pageTheme("#1A2B5C")!;
    expect(spread(gold["--background"])).toBeLessThan(6); // 8% of a 6.5% light: 3 steps of 255
    expect(spread(blue["--background"])).toBeLessThan(8);
    expect(spread(gold["--page-wash"])).toBeGreaterThan(spread(gold["--background"]) * 3); // the colour is at the top
  });

  it("lifts every surface the same hue one step at a time, and keeps white ink readable", () => {
    const t = pageTheme("#F2B705")!;
    const L = (k: string) => luminance(rgb(t[k]));
    expect(L("--background")).toBeLessThan(L("--card"));
    expect(L("--card")).toBeLessThan(L("--popover"));
    expect(L("--popover")).toBeLessThan(L("--accent"));
    const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    for (const k of ["--background", "--card", "--popover", "--secondary", "--accent"]) expect(contrast(1, L(k))).toBeGreaterThan(7);
    // secondary ink over the wash passes AA too
    const wash = rgb(t["--page-wash"]);
    expect(contrast(luminance(wash.map((c) => Math.round(255 * 0.62 + c * 0.38)) as [number, number, number]), L("--page-wash"))).toBeGreaterThan(4.5);
    // secondary ink is white at 62%: blended over the canvas it must still pass AA
    const bg = rgb(t["--background"]);
    const ink = bg.map((c) => Math.round(255 * 0.62 + c * 0.38)) as [number, number, number];
    expect(contrast(luminance(ink), L("--background"))).toBeGreaterThan(4.5);
    expect(contrast(1, luminance(rgb(t["--action-foreground"])))).toBeGreaterThan(12);
  });
});
