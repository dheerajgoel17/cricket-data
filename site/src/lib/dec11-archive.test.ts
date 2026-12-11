import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { archiveFixture, sameFixture, withArchive } from "@cricket/engine/lines.js";
import { loadArchive } from "./feeds";

afterEach(() => vi.unstubAllGlobals());

it.each([
  ["central-hinds", "canterbury-magicians", "central-hinds", 0],
  ["northern-districts", "wellington-blaze", "northern-brave", 7],
  ["otago-sparks", "auckland-hearts", "otago-sparks", 5],
] as const)("resolves all three saved links for %s to the official women's fixture", async (a, b, alias, count) => {
  vi.stubGlobal("fetch", async (url: string) => {
    const name = url.split("/").pop()!;
    const file = resolve("../value_bets/archive/2026-12", name);
    return { ok: true, json: async () => JSON.parse(readFileSync(file, "utf-8")) };
  });
  const canonical = "2026-12-11-" + a + "-women-v-" + b + "-women";
  for (const id of [canonical, "2026-12-11-" + alias + "-v-" + b, "2026-12-11-" + alias + "-men-v-" + b + "-men"]) {
    const entry = await loadArchive(id);
    const fx = archiveFixture(entry);
    const doc = withArchive({}, entry);
    expect(fx.id).toEqual(canonical);
    expect(fx.gender).toEqual("female");
    expect(doc.lines.filter((r: any) => sameFixture(r, fx, doc)).length).toBeGreaterThanOrEqual(count);
    expect(doc.fancy.filter((r: any) => sameFixture(r, fx, doc)).length).toBeGreaterThanOrEqual(2);
  }
});
