import { describe, expect, it } from "vitest";
import { isLinePhase, pickLinePhase } from "./line-phase";

describe("line phase", () => {
  it("recognises inplay and pre only", () => {
    expect(isLinePhase("inplay")).toBe(true);
    expect(isLinePhase("pre")).toBe(true);
    expect(isLinePhase("live")).toBe(false);
  });

  it("defaults to In-play when live rows exist, else Pre-match", () => {
    expect(pickLinePhase(true)).toBe("inplay");
    expect(pickLinePhase(false)).toBe("pre");
  });

  it("honours a requested phase and falls back when In-play is empty", () => {
    expect(pickLinePhase(true, "pre")).toBe("pre");
    expect(pickLinePhase(false, "inplay")).toBe("pre");
    expect(pickLinePhase(true, "inplay")).toBe("inplay");
  });
});
