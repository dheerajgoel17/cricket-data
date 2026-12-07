import { leaguesOf } from "./search-leagues";

const store = { events: ["", "Ban League", "Nepal Premier League"] };

describe("leaguesOf", () => {
  it("reads the Resolver's { idx, name } answer and names the events", () => {
    expect(leaguesOf({ event: () => ({ idx: [1, 5, 2], name: "ban" }) }, store, [], "ban")).toEqual([
      { e: 1, name: "Ban League" },
      { e: 2, name: "Nepal Premier League" },
    ]);
  });

  it("is empty when nothing matches (null) and never throws", () => {
    expect(leaguesOf({ event: () => null }, store, [], "zz")).toEqual([]);
    expect(leaguesOf({}, store, [], "zz")).toEqual([]);
    expect(leaguesOf({ event: () => undefined }, store, [], "zz")).toEqual([]);
  });

  it("still accepts a bare array", () => {
    expect(leaguesOf({ event: () => [1, 2] }, store, [], "x")).toEqual([{ e: 1, name: "Ban League" }, { e: 2, name: "Nepal Premier League" }]);
  });

  it("finds an upcoming tournament in the schedule, once, with its series key", () => {
    const fixtures = [
      { series: "Big Bash League 2026-27", gender: "male", start: "2026-12-10T09:00Z" },
      { series: "Big Bash League 2026-27", gender: "male", start: "2026-12-12T09:00Z" },
      { series: "Nepal Premier League 2026", gender: "male", start: "2026-12-11T09:00Z" },
    ];
    expect(leaguesOf({ event: () => null }, store, fixtures, "big bash", 4, Date.parse("2026-12-01T00:00:00Z"))).toEqual([{ key: "big bash", name: "Big Bash League 2026-27" }]);
  });

  it("leaves a finished or long-past schedule series out", () => {
    const fixtures = [
      { series: "Old Cup 2026", gender: "male", start: "2026-01-10T09:00Z", status: "Upcoming" },
      { series: "Done Cup 2026", gender: "male", start: "2026-12-20T09:00Z", status: "Completed" },
    ];
    const now = Date.parse("2026-12-01T00:00:00Z");
    expect(leaguesOf({ event: () => null }, store, fixtures, "old cup", 4, now)).toEqual([]);
    expect(leaguesOf({ event: () => null }, store, fixtures, "done cup", 4, now)).toEqual([]);
  });

  it("takes a schedule series to its event when the data already has it", () => {
    const fixtures = [{ series: "Nepal Premier League 2027", gender: "male", start: "2027-01-10T09:00Z" }];
    expect(leaguesOf({ event: () => null }, store, fixtures, "nepal premier")).toEqual([{ e: 2, name: "Nepal Premier League" }]);
  });

  it("stops at the limit and puts the Resolver's events first", () => {
    const fixtures = [{ series: "Big Bash League 2026-27", gender: "male", start: "2026-12-10T09:00Z" }];
    expect(leaguesOf({ event: () => ({ idx: [2] }) }, store, fixtures, "big bash", 2, Date.parse("2026-12-01T00:00:00Z"))).toEqual([
      { e: 2, name: "Nepal Premier League" },
      { key: "big bash", name: "Big Bash League 2026-27" },
    ]);
  });
});
