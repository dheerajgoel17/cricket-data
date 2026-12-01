import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { teamColor, teamColors } from "./team-colors";

describe("team colours", () => {
  it("one colour for a club's men, women and age-group sides", () => {
    expect(teamColor("India Women")).toBe(teamColor("India"));
    expect(teamColor("Afghanistan U19")).toBe(teamColor("Afghanistan"));
    expect(teamColor("Australia A")).toBe(teamColor("Australia"));
  });
  it("known teams are listed, unknown ones get a stable hash colour", () => {
    expect(teamColor("Mumbai Indians")).toMatch(/^#/);
    expect(teamColor("Ace Capital Cricket Club")).toMatch(/^hsl/);
    expect(teamColor("Ace Capital Cricket Club")).toBe(teamColor("Ace Capital Cricket Club"));
  });
  it("two similar colours never meet in one header", () => {
    const [a, b] = teamColors("South Africa", "Bangladesh");
    expect(a).not.toBe(b);
    expect(b).toBe("#a3263a");
    const [c, d] = teamColors("Pakistan", "Bangladesh");
    expect(c).not.toBe(d);
  });
  it("covers the common leagues by listed colour", () => {
    const listed = ["Chennai Super Kings", "Sydney Sixers", "Karachi Kings", "Trent Rockets", "Surrey", "Joburg Super Kings", "Barbados Royals", "Dhaka Capitals", "Colombo Strikers", "New South Wales", "Zimbabwe Women"];
    for (const n of listed) expect(teamColor(n), n).toMatch(/^#/);
  });
  const file = join(process.cwd(), "public/data/index.json");
  it.skipIf(!existsSync(file))("every team in the data resolves to a colour", () => {
    const teams: { n: string }[] = JSON.parse(readFileSync(file, "utf8")).teams;
    for (const t of teams) expect(teamColor(t.n), t.n).toMatch(/^(#|hsl)/);
  });
});
