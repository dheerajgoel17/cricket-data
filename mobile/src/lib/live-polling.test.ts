// MMKV is a native module; in a unit test a Map stands in for it (as in live-poll.test.ts).
jest.mock("react-native-mmkv", () => {
  const m = new Map<string, string>();
  return { createMMKV: () => ({ getString: (k: string) => m.get(k), set: (k: string, v: string) => void m.set(k, v), remove: (k: string) => m.delete(k) }) };
});

import { LIVE_SCORE_TTL_MS, LIVE_TTL_MS } from "@cricket/engine/live.js";
import { liveHotCount, registerLiveHot } from "@/lib/live-polling";
import { liveQuery } from "@/lib/queries";
import { hasInplayPriced } from "@/lib/use-lines-live";

describe("interest-aware live polling", () => {
  it("keeps the ordinary live query at 15 s; the fast path is an addition", () => {
    expect(liveQuery.refetchInterval).toBe(LIVE_TTL_MS);
    expect(LIVE_TTL_MS).toBe(15_000);
    expect(LIVE_SCORE_TTL_MS).toBe(3_000);
    expect(liveHotCount()).toBe(0);
  });

  it("counts active mounts, survives remount cleanup and balances", () => {
    const a = registerLiveHot();
    expect(liveHotCount()).toBe(1);
    const b = registerLiveHot();
    expect(liveHotCount()).toBe(2);
    b();
    b();
    expect(liveHotCount()).toBe(1);
    a();
    expect(liveHotCount()).toBe(0);
    expect(liveHotCount()).toBe(0);
  });

  it("only starts in-play polling for a match the live feed marks as priced in play", () => {
    expect(hasInplayPriced({ matches: [{ status: "live", inplayPriced: true }] })).toBe(true);
    expect(hasInplayPriced({ matches: [{ status: "live", inplayPriced: false }] })).toBe(false);
    expect(hasInplayPriced({ matches: [{ status: "upcoming", inplayPriced: true }] })).toBe(false);
    expect(hasInplayPriced(null)).toBe(false);
  });
});
