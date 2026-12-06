import { LINE_DRAW, fadeRamp, indexAt, isMajor, nearestIndex, offsetAt, perspectiveShifts, slotOffsets } from "@/ui/line-wheel";
import { lineOptions } from "@/lib/line-options";

describe("line-wheel maths", () => {
  test("offset <-> index round trip, clamped to the list", () => {
    expect(indexAt(0, 14, 10)).toBe(0);
    expect(indexAt(14 * 3 + 6, 14, 10)).toBe(3);
    expect(indexAt(14 * 3 + 8, 14, 10)).toBe(4);
    expect(indexAt(-50, 14, 10)).toBe(0);
    expect(indexAt(9999, 14, 10)).toBe(9);
    expect(indexAt(5, 14, 0)).toBe(0);
    expect(offsetAt(4, 14)).toBe(56);
  });
  test("only real lines are selectable: the index maps into lineOptions and snaps to its step", () => {
    const o = lineOptions(19.5, { min: 0.5, step: 0.5, span: 4 }); // 17.5 .. 21.5
    expect(o[indexAt(offsetAt(nearestIndex(o, 19.5), 14), 14, o.length)]).toBe(19.5);
    expect(nearestIndex(o, 19.7)).toBe(nearestIndex(o, 19.5));
    expect(nearestIndex(o, 0)).toBe(0);
    expect(nearestIndex(o, 99)).toBe(o.length - 1);
    expect(nearestIndex([], 3)).toBe(0);
  });
  test("long marks on whole numbers (step 0.5) and on multiples of 10 (step 5)", () => {
    const h = [9.5, 10, 10.5, 11];
    expect(h.map((_, i) => isMajor(i, h, 0.5))).toEqual([false, true, false, true]);
    const f = [35, 40, 45, 50];
    expect(f.map((_, i) => isMajor(i, f, 5))).toEqual([false, true, false, true]);
    expect(isMajor(0, [1], 0)).toBe(false);
  });
  test("perspective shifts: one per slot, symmetric, zero at the centre, growing outwards", () => {
    const s = perspectiveShifts(LINE_DRAW), k = slotOffsets(LINE_DRAW);
    expect(s).toHaveLength(k.length);
    expect(s[LINE_DRAW]).toBe(0);
    expect(s.slice(0, LINE_DRAW).map((v) => 0 - v).reverse()).toEqual(s.slice(LINE_DRAW + 1));
    const right = s.slice(LINE_DRAW + 1);
    expect(right.slice(0, 3)).toEqual([0, 2, 5]);
    for (let i = 1; i < right.length; i++) expect(right[i]).toBeGreaterThan(right[i - 1]);
  });
  test("fade ramp is strictly increasing in input and symmetric in output", () => {
    const { input, output } = fadeRamp(LINE_DRAW, 0.25);
    for (let i = 1; i < input.length; i++) expect(input[i]).toBeGreaterThan(input[i - 1]);
    expect(output).toEqual([0, 0.25, 1, 1, 0.25, 0]);
    expect(input[0]).toBe(-LINE_DRAW);
  });
});
