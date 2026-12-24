// MMKV is a native module; in a unit test a Map stands in for it.
jest.mock("react-native-mmkv", () => {
  const m = new Map<string, string>();
  return { createMMKV: () => ({ getString: (k: string) => m.get(k), set: (k: string, v: string) => void m.set(k, v), remove: (k: string) => m.delete(k) }) };
});

import { BOARD_EVERY_MS, LIVE_SAVE_EVERY_MS, liveAnswer, loadBoardScores, resetBoardScores, resetLiveAnswer } from "@/lib/queries";
import { fetchWithin, timeoutFor } from "@/lib/net";
import { liveMatchesKey } from "@/lib/use-lines-live";

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body), headers: { get: () => null } });

describe("a live poll that changed nothing does no work", () => {
  beforeEach(() => resetLiveAnswer());
  test("the same body and board give back the very same merged object, and nothing is saved", () => {
    const save = jest.fn();
    const body = { matches: [{ id: "m1", status: "live" }] }, board = null;
    const first = liveAnswer(body, board, 1_000, save);
    expect(save).toHaveBeenCalledTimes(1);
    expect(liveAnswer(body, board, 4_000, save)).toBe(first);
    expect(save).toHaveBeenCalledTimes(1);
  });
  test("a new body is merged again but kept on the device at most every 30 s", () => {
    const save = jest.fn();
    liveAnswer({ matches: [] }, null, 0, save);
    const next = liveAnswer({ matches: [{ id: "m1" }] }, null, 3_000, save);
    expect(next.matches).toHaveLength(1);
    expect(save).toHaveBeenCalledTimes(1);
    liveAnswer({ matches: [{ id: "m2" }] }, null, LIVE_SAVE_EVERY_MS, save);
    expect(save).toHaveBeenCalledTimes(2);
  });
});

describe("the board file", () => {
  beforeEach(() => resetBoardScores());
  afterEach(() => { delete (globalThis as any).fetch; });
  test("is read at most once a minute", async () => {
    const fetch = jest.fn(async () => ok({ v: 1 }));
    (globalThis as any).fetch = fetch;
    expect(await loadBoardScores(0)).toEqual({ v: 1 });
    await loadBoardScores(BOARD_EVERY_MS - 1);
    expect(fetch).toHaveBeenCalledTimes(1);
    await loadBoardScores(BOARD_EVERY_MS);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  test("a failed or slow read keeps the last copy instead of holding the scores", async () => {
    (globalThis as any).fetch = jest.fn(async () => ok({ v: 1 }));
    await loadBoardScores(0);
    (globalThis as any).fetch = jest.fn(async () => { throw new Error("aborted"); });
    expect(await loadBoardScores(BOARD_EVERY_MS)).toEqual({ v: 1 });
  });
});

describe("requests give up", () => {
  afterEach(() => { jest.useRealTimers(); delete (globalThis as any).fetch; });
  test("a request that never answers is aborted after its time", async () => {
    jest.useFakeTimers();
    (globalThis as any).fetch = jest.fn((_url: string, init: { signal: AbortSignal }) => new Promise((_, reject) => {
      init.signal.addEventListener("abort", () => reject(new Error("aborted")));
    }));
    const p = fetchWithin("https://x.test/api/live", {}, 8_000, async (r) => r);
    jest.advanceTimersByTime(8_000);
    await expect(p).rejects.toThrow("aborted");
  });
  test("a live route gets seconds, a data file far longer", () => {
    expect(timeoutFor("/api/live")).toBeLessThanOrEqual(10_000);
    expect(timeoutFor("/data/matches.json")).toBeGreaterThan(timeoutFor("/api/live"));
  });
  test("the press search gets longer than a score poll, less than a data file", () => {
    expect(timeoutFor("/api/match-news?a=India&b=Sri+Lanka")).toBeGreaterThan(timeoutFor("/api/live"));
    expect(timeoutFor("/api/match-news?a=India&b=Sri+Lanka")).toBeLessThan(timeoutFor("/data/matches.json"));
  });
});

describe("the in-play merge key", () => {
  test("stays the same while only the scores move, and changes when a match starts or ends", () => {
    const a = { matches: [{ id: "m1", status: "live", score: "10/0" }, { id: "m2", status: "upcoming" }] };
    const b = { matches: [{ id: "m1", status: "live", score: "24/1" }, { id: "m2", status: "upcoming" }] };
    const c = { matches: [{ id: "m1", status: "live" }, { id: "m2", status: "live" }] };
    expect(liveMatchesKey(a)).toBe(liveMatchesKey(b));
    expect(liveMatchesKey(c)).not.toBe(liveMatchesKey(a));
    expect(liveMatchesKey(null)).toBe("");
  });
});
