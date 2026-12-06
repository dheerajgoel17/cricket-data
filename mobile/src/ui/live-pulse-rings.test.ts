import { pulseRings, ringKeyframes } from "@/ui/live-pulse-rings";

describe("live pulse", () => {
  it("staggers rings one step apart, each lasting levels * step", () => {
    expect(pulseRings(3, 800)).toEqual([{ delayMs: 0, durationMs: 2400 }, { delayMs: 800, durationMs: 2400 }, { delayMs: 1600, durationMs: 2400 }]);
  });
  it("always has at least one ring and whole counts", () => {
    expect(pulseRings(0, 500)).toEqual([{ delayMs: 0, durationMs: 500 }]);
    expect(pulseRings(2.7, 100)).toHaveLength(2);
  });
  it("spreads from the dot's size and fades to nothing", () => {
    expect(ringKeyframes(0.55, 2.8)).toEqual({ from: { opacity: 0.55, transform: [{ scale: 1 }] }, to: { opacity: 0, transform: [{ scale: 2.8 }] } });
  });
});
