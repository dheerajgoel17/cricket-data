import { loadInplay, resetInplayFull } from "@/lib/inplay";
import { getJson } from "@/lib/net";
import { shortInplay } from "@cricket/engine/inplay-lines.js";

jest.mock("@/lib/net", () => ({ getJson: jest.fn() }));

const NOW = Date.parse("2026-12-17T05:30:00Z");
const doc = (line: number) => ({ asOf: new Date(NOW).toISOString(), matches: [{ home: "A", away: "B", lines: [
  { kind: "ou", market: "now", line, over: 1.9, under: 1.9 },
  { kind: "ou", market: "aged", line: 2.5, over: 1.9, under: 1.9, held: true, heldAt: new Date(NOW - 20 * 60e3).toISOString() },
] }] });
const mocked = getJson as jest.Mock;

describe("the new app client polls the short in-play view", () => {
  beforeEach(() => { resetInplayFull(); mocked.mockReset(); });

  test("first ask reads both views; later polls only the short one and still keep the aged rows", async () => {
    mocked.mockImplementation(async (url: string) => (url === "/api/inplay?v=2" ? shortInplay(doc(10.5)) : doc(10.5)));
    expect((await loadInplay(NOW)).matches[0].lines.map((l: { market: string }) => l.market)).toEqual(["now", "aged"]);
    expect(mocked.mock.calls.map((c) => c[0]).sort()).toEqual(["/api/inplay", "/api/inplay?v=2"]);
    mocked.mockClear();
    expect((await loadInplay(NOW + 15e3)).matches[0].lines.map((l: { market: string }) => l.market)).toEqual(["now", "aged"]);
    expect(mocked.mock.calls.map((c) => c[0])).toEqual(["/api/inplay?v=2"]);
  });

  test("stops restoring aged rows from a full read older than 15 minutes when the slow read keeps failing", async () => {
    mocked.mockImplementation(async (url: string) => (url === "/api/inplay?v=2" ? shortInplay(doc(10.5)) : doc(10.5)));
    await loadInplay(NOW);
    mocked.mockImplementation(async (url: string) => { if (url === "/api/inplay") throw new Error("down"); return shortInplay(doc(10.5)); });
    expect((await loadInplay(NOW + 16 * 60e3)).matches[0].lines.map((l: { market: string }) => l.market)).toEqual(["now"]);
  });

  test("the full view is read again after five minutes, and its newer short lines always win", async () => {
    mocked.mockImplementation(async (url: string) => (url === "/api/inplay?v=2" ? shortInplay(doc(12.5)) : doc(10.5)));
    await loadInplay(NOW);
    mocked.mockClear();
    const next = await loadInplay(NOW + 5 * 60e3);
    expect(mocked.mock.calls.map((c) => c[0]).sort()).toEqual(["/api/inplay", "/api/inplay?v=2"]);
    expect(next.matches[0].lines.find((l: { market: string }) => l.market === "now").line).toBe(12.5);
  });
});
