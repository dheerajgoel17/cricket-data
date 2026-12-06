jest.mock("expo-router", () => ({ router: { back: jest.fn(), dismiss: jest.fn() } }));

import { router } from "expo-router";
import { backEntries, fallbackTitle, getMenu, jumpBack, MAX_TRAIL, nextTrail, resetBackHistory, setMenu, setTitle, subscribeMenu, visit } from "@/lib/back-history";

beforeEach(() => { resetBackHistory(); jest.clearAllMocks(); });

describe("nextTrail", () => {
  test("appends a new page", () => {
    expect(nextTrail(["/props"], "/player/4")).toEqual(["/props", "/player/4"]);
  });
  test("a tab root starts the trail over", () => {
    expect(nextTrail(["/props", "/player/4"], "/leagues")).toEqual(["/leagues"]);
  });
  test("a page already in the trail cuts it back to there (going back)", () => {
    expect(nextTrail(["/", "/fixture/a", "/player/4"], "/fixture/a")).toEqual(["/", "/fixture/a"]);
  });
  test("is bounded: the oldest fall off, the current page stays", () => {
    let t: string[] = ["/"];
    for (let i = 0; i < 20; i++) t = nextTrail(t, `/player/${i}`);
    expect(t).toHaveLength(MAX_TRAIL + 1);
    expect(t[t.length - 1]).toBe("/player/19");
    expect(t[0]).toBe("/player/11");
  });
  test("does not change the trail it is given", () => {
    const t = ["/", "/fixture/a"];
    nextTrail(t, "/player/1");
    expect(t).toEqual(["/", "/fixture/a"]);
  });
});

describe("backEntries", () => {
  test("lists the pages behind the current one, nearest first, with their distance", () => {
    visit("/props"); visit("/player/4"); visit("/fixture/x"); visit("/team/9");
    setTitle("/player/4", "Virat Kohli");
    expect(backEntries("/team/9")).toEqual([
      { path: "/fixture/x", title: "Match", steps: 1 },
      { path: "/player/4", title: "Virat Kohli", steps: 2 },
      { path: "/props", title: "Player props", steps: 3 },
    ]);
  });
  test("is empty with nothing behind, or when the current page is not the end of the trail", () => {
    visit("/props");
    expect(backEntries("/props")).toEqual([]);
    visit("/player/4");
    expect(backEntries("/team/1")).toEqual([]);
  });
  test("the newest title wins", () => {
    visit("/props"); visit("/player/4"); visit("/team/1");
    setTitle("/player/4", "Player"); setTitle("/player/4", "Rohit Sharma");
    expect(backEntries("/team/1")[0].title).toBe("Rohit Sharma");
  });
  test("going back shortens it", () => {
    visit("/"); visit("/fixture/a"); visit("/player/1"); visit("/fixture/a");
    expect(backEntries("/fixture/a").map((e) => e.path)).toEqual(["/"]);
  });
});

describe("fallbackTitle", () => {
  test("tab names, page kinds and a match's sub-pages", () => {
    expect(fallbackTitle("/")).toBe("Fixtures");
    expect(fallbackTitle("/fixture/a")).toBe("Match");
    expect(fallbackTitle("/fixture/a/fancy")).toBe("Fancy");
    expect(fallbackTitle("/fixture/a/ground")).toBe("Ground");
    expect(fallbackTitle("/venue/3")).toBe("Ground");
    expect(fallbackTitle("/weird")).toBe("Back");
  });
});

describe("jumpBack", () => {
  test("one page is the ordinary back; more dismiss that many", () => {
    jumpBack(1);
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.dismiss).not.toHaveBeenCalled();
    jumpBack(3);
    expect(router.dismiss).toHaveBeenCalledWith(3);
  });
});

describe("menu state", () => {
  test("notifies subscribers and can be closed", () => {
    const l = jest.fn();
    const off = subscribeMenu(l);
    setMenu({ x: 16, y: 80 });
    expect(getMenu()).toEqual({ x: 16, y: 80 });
    setMenu(null);
    expect(getMenu()).toBeNull();
    expect(l).toHaveBeenCalledTimes(2);
    off();
    setMenu({ x: 1, y: 1 });
    expect(l).toHaveBeenCalledTimes(2);
  });
});
