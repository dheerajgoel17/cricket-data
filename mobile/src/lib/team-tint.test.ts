import { parseColour, teamTint } from "./team-tint";

describe("team tint", () => {
  it("reads #rrggbb and the hsl() fallback colour", () => {
    expect(parseColour("#1f56c4")).toEqual([31, 86, 196]);
    expect(parseColour("hsl(120 50% 30%)")).toEqual([38, 115, 38]);
    expect(parseColour("hsl(0, 100%, 50%)")).toEqual([255, 0, 0]);
  });

  it("mixes 55% of the team colour into the page", () => {
    // 0.55 * 255 + 0.45 * 16 = 147.45 → 147; the page is (16,16,20)
    expect(teamTint("#ff0000")).toBe("rgb(147,7,9)");
    expect(teamTint("#000000", 1)).toBe("rgb(0,0,0)");
    expect(teamTint("#ffffff", 0)).toBe("rgb(16,16,20)");
  });

  it("falls back to the page for a colour it cannot read", () => {
    expect(teamTint("rebeccapurple")).toBe("rgb(16,16,20)");
  });
});
