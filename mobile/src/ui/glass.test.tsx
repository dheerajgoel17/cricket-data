import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const src = join(__dirname, "..");
const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) && !/\.test\./.test(n) ? [p] : []; });

function load(mod: () => unknown) {
  let out: typeof import("@/ui/glass");
  jest.isolateModules(() => {
    jest.doMock("expo-glass-effect", mod);
    out = require("@/ui/glass");
  });
  return out!;
}

describe("glass wrapper", () => {
  afterEach(() => jest.dontMock("expo-glass-effect"));

  it("is on when the system reports Liquid Glass (iOS 26)", () => {
    expect(load(() => ({ isLiquidGlassAvailable: () => true, GlassView: () => null })).GLASS_SUPPORTED).toBe(true);
  });

  it("is off when the system has no Liquid Glass (iOS before 26, Android)", () => {
    expect(load(() => ({ isLiquidGlassAvailable: () => false, GlassView: () => null })).GLASS_SUPPORTED).toBe(false);
  });

  it("never throws when the native module is missing from the build (an over-the-air update on an older binary)", () => {
    const g = load(() => ({ isLiquidGlassAvailable: () => { throw new Error("Cannot find native module 'ExpoGlassEffect'"); } }));
    expect(g.GLASS_SUPPORTED).toBe(false);
    const gone = load(() => { throw new Error("Cannot find native module 'ExpoGlassEffect'"); });
    expect(gone.GLASS_SUPPORTED).toBe(false);
  });

  it("keeps the solid fallback on the control tokens", () => {
    const g = load(() => ({ isLiquidGlassAvailable: () => false }));
    expect(g.glassFallback).toMatchObject({ backgroundColor: "rgba(255, 255, 255, 0.10)", borderColor: "rgba(255, 255, 255, 0.14)" });
  });
});

describe("design contract", () => {
  // One place decides glass vs solid (ui/glass.tsx). A screen that imports the module itself skips the fallback and the Reduce Transparency check.
  it("imports expo-glass-effect only in ui/glass.tsx", () => {
    const hits = files(src).filter((f) => !/ui\/glass\.tsx$/.test(f) && /expo-glass-effect/.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });
});
