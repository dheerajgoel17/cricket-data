import { beforeEach, describe, expect, it, vi } from "vitest";
import { shortInplay } from "@cricket/engine/inplay-lines.js";
import { loadInplay, resetInplayFull } from "./feeds";

const NOW = Date.parse("2026-12-17T05:30:00Z");
const doc = (line: number, held = false) => ({ asOf: new Date(NOW).toISOString(), source: "inplay", matches: [{ home: "A", away: "B", lines: [
  { kind: "ou", market: "now", line, over: 1.9, under: 1.9 },
  { kind: "ou", market: "aged", line: 2.5, over: 1.9, under: 1.9, ...(held ? { held: true, heldAt: new Date(NOW - 20 * 60e3).toISOString() } : {}) },
] }] });
const response = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

describe("the new client polls the short in-play view and reads the full one slowly", () => {
  let short: unknown, full: unknown, calls: string[] = [];
  beforeEach(() => {
    resetInplayFull();
    calls = [];
    short = shortInplay(doc(10.5, true));
    full = doc(10.5, true);
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      calls.push(url);
      if (url === "/api/inplay?v=2") return response(short);
      if (url === "/api/inplay") return full === null ? { ok: false, status: 503, json: async () => ({}) } : response(full);
      throw new Error("unexpected " + url);
    }));
  });

  it("asks both on the first call, then only the short view, and keeps the aged rows from the last full one", async () => {
    const first = await loadInplay(NOW);
    expect(calls.sort()).toEqual(["/api/inplay", "/api/inplay?v=2"].sort());
    expect(first.matches[0].lines.map((l: any) => l.market)).toEqual(["now", "aged"]);
    calls = [];
    const second = await loadInplay(NOW + 15e3);
    expect(calls).toEqual(["/api/inplay?v=2"]);
    expect(second.matches[0].lines.map((l: any) => l.market)).toEqual(["now", "aged"]);
  });

  it("reads the full view again after five minutes", async () => {
    await loadInplay(NOW);
    calls = [];
    await loadInplay(NOW + 5 * 60e3);
    expect(calls.sort()).toEqual(["/api/inplay", "/api/inplay?v=2"].sort());
  });

  it("stops restoring aged rows from a full read older than 15 minutes when the slow read keeps failing", async () => {
    await loadInplay(NOW);
    full = null;
    calls = [];
    const stale = await loadInplay(NOW + 16 * 60e3);
    expect(calls.sort()).toEqual(["/api/inplay", "/api/inplay?v=2"].sort());
    expect(stale.matches[0].lines.map((l: any) => l.market)).toEqual(["now"]);
  });

  it("uses the newest short lines, never an old full copy of a market that moved", async () => {
    await loadInplay(NOW);
    short = doc(12.5, true);
    full = doc(10.5, true);
    const next = await loadInplay(NOW + 15e3);
    expect(next.matches[0].lines.find((l: any) => l.market === "now").line).toBe(12.5);
    expect(next.matches[0].lines.filter((l: any) => l.market === "now")).toHaveLength(1);
  });
});
