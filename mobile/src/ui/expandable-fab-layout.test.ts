import { FAB_PAD, FAB_ROW, FAB_SIZE, blend, panelSize, shareText } from "@/ui/expandable-fab-layout";

describe("expandable-fab-layout", () => {
  test("panel height grows with rows and width is capped", () => {
    expect(panelSize(2, 400)).toEqual({ width: 220, height: FAB_PAD * 2 + 2 * FAB_ROW });
    expect(panelSize(0, 400).height).toBe(FAB_PAD * 2);
    expect(panelSize(2, 150).width).toBe(150);
    expect(panelSize(2, 10).width).toBe(FAB_SIZE);
  });
  test("blend runs from the circle to the panel and clamps", () => {
    const open = { width: 220, height: 120 };
    expect(blend(0, open, 20)).toEqual({ width: FAB_SIZE, height: FAB_SIZE, radius: FAB_SIZE / 2 });
    expect(blend(1, open, 20)).toEqual({ width: 220, height: 120, radius: 20 });
    expect(blend(0.5, open, 20).width).toBe(138);
    expect(blend(7, open, 20).width).toBe(220);
    expect(blend(-1, open, 20).width).toBe(FAB_SIZE);
  });
  test("share text lists one line each, empty for none", () => {
    expect(shareText([])).toBe("");
    expect(shareText([{ name: "V Kohli", stat: "Runs", line: 34.5 }, { name: "J Bumrah", stat: "Wickets", line: 1.5 }])).toBe("Saved lines\nV Kohli · Runs 34.5\nJ Bumrah · Wickets 1.5");
  });
});
