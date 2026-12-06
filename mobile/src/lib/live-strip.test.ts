import { liveStrip } from "@/lib/live-strip";

const fx = [{ id: "m1", a: "Nepal", b: "Uganda", fmt: "ODI", start: "2026-12-06T04:00:00Z" }, { id: "m2", a: "Italy", b: "Namibia", fmt: "ODI", start: "2026-12-06T04:00:00Z" }];
const m = (a: string, b: string, status: string, ra?: number) => ({ status, fmt: "ODI", start: "2026-12-06T04:00:00Z", teams: [{ name: a, runs: ra, wkts: 3, display: ra != null ? `${ra}/3` : "" }, { name: b, display: "" }] });

describe("live strip", () => {
  it("is empty when nothing is in play or the schedule is not in", () => {
    expect(liveStrip({ matches: [m("Nepal", "Uganda", "upcoming")] }, fx)).toBeNull();
    expect(liveStrip({ matches: [m("Nepal", "Uganda", "live")] }, undefined)).toBeNull();
    expect(liveStrip(null, fx)).toBeNull();
  });
  it("names the match, its scores and how many others are on", () => {
    const s = liveStrip({ matches: [m("Nepal", "Uganda", "live", 209), m("Italy", "Namibia", "live", 90)] }, fx)!;
    expect(s.id).toBe("m1");
    expect(s.sides.map((x) => x.name)).toEqual(["Nepal", "Uganda"]);
    expect(s.sides[0].score).toBe("209/3");
    expect(s.more).toBe(1);
  });
  it("skips a live match the schedule does not list", () => {
    expect(liveStrip({ matches: [m("Peru", "Chile", "live"), m("Italy", "Namibia", "live", 5)] }, fx)!.id).toBe("m2");
  });
  it("puts a match the books price before one they do not", () => {
    const live = { matches: [m("Italy", "Namibia", "live", 5), { ...m("Nepal", "Uganda", "live", 9), inplayPriced: true }] };
    expect(liveStrip(live, fx)!.id).toBe("m1");
  });
});
