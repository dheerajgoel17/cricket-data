import { liveStrip, liveStripList } from "@/lib/live-strip";

const fixture = (id: string, a: string, b: string) => ({ id, a, b, fmt: "ODI", start: "2026-12-06T04:00:00Z" });
const feed = (a: string, b: string, ra?: number) => ({ status: "live", fmt: "ODI", teams: [{ name: a, runs: ra, wkts: 3, display: ra != null ? `${ra}/3` : "" }, { name: b, display: "" }] });

describe("live strip", () => {
  it("is empty when nothing on the rail is in play", () => {
    expect(liveStrip([])).toBeNull();
    expect(liveStrip([{ fixture: fixture("m1", "Nepal", "Uganda"), live: { ...feed("Nepal", "Uganda"), status: "upcoming" } }] as any)).toBeNull();
  });
  it("takes the first live match of the rail, with scores and the count of the others", () => {
    const items = [
      { fixture: fixture("m1", "Nepal", "Uganda"), live: feed("Nepal", "Uganda", 209) },
      { fixture: fixture("m2", "Italy", "Namibia"), live: feed("Italy", "Namibia", 90) },
    ] as any;
    const s = liveStrip(items)!;
    expect(s.id).toBe("m1");
    expect(s.sides.map((x) => x.name)).toEqual(["Nepal", "Uganda"]);
    expect(s.sides[0].score).toBe("209/3");
    expect(s.more).toBe(1);
  });
  it("skips finished and not-yet-started rows ahead of the live one", () => {
    const items = [
      { fixture: fixture("m0", "Peru", "Chile"), live: { ...feed("Peru", "Chile"), status: "final" } },
      { fixture: fixture("m2", "Italy", "Namibia"), live: feed("Italy", "Namibia", 5) },
    ] as any;
    expect(liveStrip(items)!.id).toBe("m2");
  });
});

describe("live strip list", () => {
  it("lists every match in play in rail order and nothing else", () => {
    const items = [
      { fixture: fixture("m0", "Peru", "Chile"), live: { ...feed("Peru", "Chile"), status: "final" } },
      { fixture: fixture("m1", "Nepal", "Uganda"), live: feed("Nepal", "Uganda", 209) },
      { fixture: fixture("m2", "Italy", "Namibia"), live: feed("Italy", "Namibia", 90) },
    ] as any;
    const l = liveStripList(items);
    expect(l.map((m) => m.id)).toEqual(["m1", "m2"]);
    expect(l[1].sides[0]).toEqual({ name: "Italy", score: "90/3" });
    expect(liveStripList([])).toEqual([]);
  });
});
