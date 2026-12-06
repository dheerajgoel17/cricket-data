import { readFileSync } from "fs";
import { join } from "path";

/**
 * Pure helpers that a gesture calls on the UI thread must be worklets: a plain function there makes Reanimated throw "Tried to synchronously call a Remote Function" and crashes the app
 * (the sheet's drag-to-close did, on a phone). Every exported function of these files carries the directive.
 */
const FILES = ["src/lib/curve.ts", "src/ui/sheet-rule.ts"];

describe("UI-thread helpers are worklets", () => {
  for (const f of FILES) {
    it(`${f}: every exported function starts with "worklet"`, () => {
      const src = readFileSync(join(__dirname, "../..", f), "utf8");
      const fns = [...src.matchAll(/export function (\w+)\([^\n]*\{\n([^\n]*)\n/g)];
      expect(fns.length).toBeGreaterThan(0);
      for (const m of fns) expect({ fn: m[1], first: m[2].trim() }).toEqual({ fn: m[1], first: '"worklet";' });
    });
  }
});
