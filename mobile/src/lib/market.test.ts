import { lineSeries, oddsViews, pair, stepPath, timeAt, valueAt } from "./market";

const x = (t: number) => t, y = (v: number) => v;

describe("market graphs", () => {
  it("draws a step: hold, then jump, then run on to the end", () => {
    expect(stepPath([{ t: 0, y: 2 }, { t: 10, y: 3 }], x, y, 20)).toBe("M0.0 2.0H10.0V3.0H20.0");
    expect(stepPath([], x, y, 5)).toBe("");
  });
  it("reads the price at a moment as the last change at or before it", () => {
    const p = [{ t: 0, y: 2 }, { t: 10, y: 3 }];
    expect([valueAt(p, -5), valueAt(p, 9), valueAt(p, 10), valueAt(p, 99)]).toEqual([2, 2, 3, 3]);
    expect(timeAt(0.5, 0, 100)).toBe(50);
    expect(timeAt(2, 0, 100)).toBe(100);
  });
  it("shows a session pair lay first", () => {
    expect(pair({ a: "54", b: "52" })).toBe("52 – 54");
    expect(pair(null)).toBe("");
  });
  it("splits a line into its lower (lay) and higher (back) figure", () => {
    const [lay, back] = lineSeries({ points: [{ t: 1, a: 54, b: 52 }, { t: 2, a: 55, b: null }] });
    expect(lay.points.map((p) => p.y)).toEqual([52, 55]);
    expect(back.points.map((p) => p.y)).toEqual([54, 55]);
  });
  it("works the other side's back out of the favourite's lay and follows the favourite", () => {
    const teams = [{ abbr: "SA-A", name: "South Africa A" }, { abbr: "ENG-A", name: "England A" }];
    const o = oddsViews([{ t: 1, back: 1.5, lay: 1.6, fav: "SA-A" }], teams, ["SA", "EN"]);
    expect(o.switchable).toBe(true);
    expect(o.views.a[0].points[0].y).toBe(1.5);
    expect(o.views.b[0].points[0].y).toBe(2.67); // 1.6 / 0.6
    expect(o.home).toBe("a");
    const none = oddsViews([{ t: 1, back: 1.5, lay: 1.6, fav: "" }], teams, ["SA", "EN"]);
    expect(none.switchable).toBe(false);
    // first-class can be drawn: no other side from the lay, and the draw itself can be the favourite
    const fc = oddsViews([{ t: 1, back: 1.5, lay: 1.6, fav: "SA-A" }, { t: 2, back: 2.1, lay: 2.2, fav: "Draw" }, { t: 3, back: 1.9, lay: 2, fav: "" }], teams, ["SA", "EN"], "FC");
    expect([fc.switchable, fc.title, fc.views.b]).toEqual([false, "Draw · back odds", undefined]);
    expect(fc.views.a[0].points.map((p) => p.y)).toEqual([2.1, 1.9]);
  });
  it("selects stored draw movement on a finished fixture without a current board", () => {
    const board = (back: number) => [
      { id: "home", name: "South Africa", back: 1.8, lay: 1.9 },
      { id: "draw", name: "Draw", back, lay: back + .05 },
      { id: "away", name: "England", back: 6, lay: 6.2 },
    ];
    const points = [2.62, 2.73].map((price, t) => ({ t, back: 1.8, lay: 1.9, fav: "South Africa", match3: board(price) }));
    const view = oddsViews(points, [], ["South Africa", "England"], "Test");
    expect(view.switchable).toBe(true);
    expect(view.views.draw[0].points).toEqual([{ t: 0, y: 2.62 }, { t: 1, y: 2.73 }]);
  });

});
