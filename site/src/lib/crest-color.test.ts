import { beforeEach, describe, expect, it, vi } from "vitest";
import { crestColor, forgetCrestColors } from "./crest-color";

const px = (...p: number[][]) => new Uint8ClampedArray(p.flatMap(([r, g, b, a = 255]) => [r, g, b, a]));

describe("crestColor", () => {
  beforeEach(() => { forgetCrestColors(); localStorage.clear(); });

  it("reads the first image that has a colour, and hands a white crest over to the flag", async () => {
    const read = vi.fn(async (u: string) => (u === "crest" ? px([255, 255, 255], [250, 250, 250]) : px([200, 30, 30], [200, 30, 30])));
    expect(await crestColor("Argentina", ["crest", "flag"], read)).toBe("#C81E1E");
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("answers from memory, then from storage, without reading again", async () => {
    const read = vi.fn(async () => px([0, 120, 60]));
    expect(await crestColor("Baroda", ["a"], read)).toBe("#00783C");
    expect(await crestColor("Baroda", ["a"], read)).toBe("#00783C");
    forgetCrestColors();
    expect(await crestColor("Baroda", ["a"], read)).toBe("#00783C");
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("is null when no image loads or none has a colour, and does not store that", async () => {
    expect(await crestColor("Assam", ["x", "y"], async () => null)).toBeNull();
    forgetCrestColors();
    expect(localStorage.getItem("crest-color:v1:Assam")).toBeNull();
    expect(await crestColor("Assam", [], async () => px([1, 1, 1]))).toBeNull();
  });
});
