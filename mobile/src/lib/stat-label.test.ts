import { rowStatLabel } from "./stat-label";

describe("rowStatLabel", () => {
  it("shortens the long performance label for a row", () => expect(rowStatLabel("points", "Player performance")).toBe("Perf pts"));
  it("leaves other stats on the engine label", () => expect(rowStatLabel("fours", "Fours")).toBe("Fours"));
  it("falls back to the key", () => expect(rowStatLabel("mystery", undefined)).toBe("mystery"));
});
