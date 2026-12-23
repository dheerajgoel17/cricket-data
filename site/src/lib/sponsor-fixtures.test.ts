import { beforeEach, describe, expect, it, vi, afterEach } from "vitest";
import { fixtureCopies, leagueName, matchLabel } from "./sponsor-fixtures";
import { markCopySeen, nextCopy, resetCopy, SPONSOR_COPY } from "./sponsor-copy";

const NOW = new Date(2026, 11, 23, 12).getTime();
const at = (day: number, h: number) => new Date(2026, 11, day, h).toISOString();
const fx = (a: string, b: string, start: string, series = "", x = {}) => ({ id: `${a}-${b}`.toLowerCase().replaceAll(" ", "-"), a, b, start, series, fmt: "T20", gender: "male", status: "Upcoming", a_ix: 1, b_ix: 2, ...x });
const IND = fx("India", "Sri Lanka", at(24, 19), "SL vs IND 2026", { a_ix: 7 });
const BBL = fx("Melbourne Renegades", "Hobart Hurricanes", at(24, 14), "BBL 2026-27");
const HEAT = fx("Sydney Sixers", "Brisbane Heat", at(26, 13), "BBL 2026-27");
const CLUB = fx("Walton", "Fortune", at(24, 10), "D3 T20 2026-27");
const all = [CLUB, BBL, IND, HEAT];
const make = (list: any[], path = "/") => fixtureCopies(list, path, { now: NOW }); // eslint-disable-line @typescript-eslint/no-explicit-any

beforeEach(() => { vi.useFakeTimers({ now: NOW }); sessionStorage.clear(); resetCopy(); });
afterEach(() => vi.useRealTimers());

describe("ad messages about real matches", () => {
  it("name the teams, day, time and competition", () => {
    const [ind, bbl] = make(all);
    expect(ind!.lines[0]).toBe("*India v Sri Lanka*");
    expect(ind!.lines[1]).toMatch(/^Tomorrow, 0?7:00\sPM$/i);
    expect(ind!.sub).toMatch(/^India v Sri Lanka, tomorrow, 0?7:00\spm\. /i);
    expect(bbl!.lines[0]).toBe("*Renegades v Hurricanes*");
    expect(bbl!.sub).toMatch(/^Renegades v Hurricanes, tomorrow/);
    expect(bbl!.lines[2]).toBe("Big Bash League");
  });
  it("have one for the competition, with its next matches", () => {
    const l = make(all).find((c) => c.id === "league:Big Bash League")!;
    expect(l.lines).toEqual(["*Big Bash League*", "Renegades v Hurricanes", "Sixers v Heat"]);
    expect(l.sub).toContain("Melbourne Renegades v Hobart Hurricanes, tomorrow");
  });
  it("leave out club matches, finished ones and those over a week away", () => {
    const ids = make([...all, fx("England", "Australia", at(22, 10), "", { status: "Completed" }), fx("Pakistan", "England", new Date(2027, 0, 9, 10).toISOString())]).map((c) => c.id);
    expect(ids).toEqual(["match:india-sri-lanka", "match:melbourne-renegades-hobart-hurricanes", "match:sydney-sixers-brisbane-heat", "league:Big Bash League"]);
  });
  it("fit the phone strip and promise nothing", () => {
    const list = [...all, fx("Jammu and Kashmir Women", "South Africa Women", at(25, 9), "", { gender: "female" }), fx("Trinbago Knight Riders", "Abu Dhabi Knight Riders", at(25, 9), "CPL 2026")];
    for (const c of make(list)) {
      for (const l of c.lines) expect(l.replaceAll("*", "").length, l).toBeLessThanOrEqual(25);
      expect([...c.lines, c.sub].join(" ")).not.toMatch(/free|guarantee|\bsure\b|\bwin\b|profit|live|\$/i);
    }
  });
  it("on a match or team page start with that match, a small one too", () => {
    expect(nextCopy("match_page", "/fixture/walton-fortune", make(all, "/fixture/walton-fortune/fancy")).id).toBe("match:walton-fortune");
    for (let i = 0; i < 5; i++) markCopySeen("match:walton-fortune"); // however often it was seen
    resetCopy();
    expect(nextCopy("match_page", "/fixture/walton-fortune", make(all, "/fixture/walton-fortune")).id).toBe("match:walton-fortune");
    resetCopy();
    expect(nextCopy("team_page", "/team/7", make(all, "/team/7")).id).toBe("match:india-sri-lanka");
  });
  it("give no day for a match past its start, and never name one with a result", () => {
    const begun = { ...IND, start: at(23, 10), status: "Started" };
    const [c] = make([begun], `/fixture/${IND.id}`);
    expect(`${c!.lines.join(" ")} ${c!.sub}`).not.toMatch(/today|tomorrow|\d:\d\d/i);
    expect(make([{ ...begun, status: "Completed" }], `/fixture/${IND.id}`)).toEqual([]);
  });
  it("come round more often than the offers, which still come", () => {
    const seen: string[] = [];
    for (let i = 0; i < 23; i++) { const c = nextCopy("s", "/", make(all)); markCopySeen(c.id); seen.push(c.id); }
    expect(seen.filter((id) => /^(match|league):/.test(id))).toHaveLength(12); // 4 messages three times, then the 11 others
    expect(new Set(seen).size).toBe(4 + SPONSOR_COPY.length);
  });
});

it("names", () => {
  expect(leagueName("Big Bash League 2026-27")).toBe("Big Bash League");
  expect(leagueName("SL vs IND 2026")).toBe("");
  expect(leagueName(undefined)).toBe("");
  expect(matchLabel(fx("India Women", "Sri Lanka Women", at(24, 9), "", { gender: "female" }))).toBe("India W v Sri Lanka W");
  expect(matchLabel(fx("Melbourne Renegades", "Hobart Hurricanes", at(24, 9)))).toBe("MR v HH");
});

it("gives the day and time where the viewer is", () => {
  const m = fx("India", "Sri Lanka", "2026-12-24T19:30:00Z"), zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [c] = fixtureCopies([m], "/", { now: Date.parse("2026-12-24T06:00:00Z") });
  const want: Record<string, RegExp> = { "Asia/Kolkata": /^Tomorrow, 0?1:00/, "America/New_York": /^Today, 0?2:30/, "Australia/Sydney": /^Tomorrow, 0?6:30/, UTC: /^Today, 0?7:30/ };
  if (want[zone]) { vi.useFakeTimers({ now: Date.parse("2026-12-24T06:00:00Z") }); expect(fixtureCopies([m], "/")[0]!.lines[1]).toMatch(want[zone]!); vi.useRealTimers(); }
  expect(c).toBeTruthy();
});

it("a pick asked for twice is the same, and three ads in a list differ", () => {
  const m = fixtureCopies(all, "/teams", { now: NOW });
  const twice = ["list_feed_1", "list_feed_2", "list_feed_3"].map((s) => { const a = nextCopy(s, "/teams", m), b = nextCopy(s, "/teams", m); expect(b.id).toBe(a.id); return a.id; });
  expect(new Set(twice).size).toBe(3);
});
