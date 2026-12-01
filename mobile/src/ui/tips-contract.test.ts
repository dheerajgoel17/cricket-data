import { readFileSync } from "fs";
import { join } from "path";

const screen = readFileSync(join(__dirname, "../app/(tabs)/tips.tsx"), "utf8");
const card = readFileSync(join(__dirname, "tip-card.tsx"), "utf8");

describe("Tips screen contract", () => {
  it("is a recycling list, not every card mounted in a ScrollView", () => {
    expect(screen).toMatch(/<FlashList/);
    expect(screen).not.toMatch(/\.map\(\(\[day, rows\]\)/);
  });
  it("has no source filter and only the first rows animate in", () => {
    expect(screen).not.toMatch(/Source|source/);
    expect(screen).toMatch(/on=\{item\.n < 6\}/);
  });
  it("keeps card text inside the card: titles clamp, the card is memoised, wording comes from the shared helper", () => {
    expect(card).toMatch(/numberOfLines=\{2\}/);
    expect(card).toMatch(/memo\(function TipCard/);
    expect(card).toMatch(/@cricket\/engine\/tip-label\.js/);
  });
  it("sets foreground text on the dark Tips cards", () => {
    expect(card).toMatch(/foreground: \{ color: color\.foreground \}/);
    expect(card).toMatch(/style=\{\[t\.calloutStrong, styles\.foreground\]\}/);
    expect(card).toMatch(/cellValue: \{ \.\.\.dStrong\.body, color: color\.foreground \}/);
  });
  it("is a bet slip with Type, Stake, Odds and Result lines and a status strip", () => {
    expect(card).toMatch(/\["Type", tip\.action === "lay" \? "Lay" : "Back"\]/);
    expect(card).toMatch(/\["Stake", tipStake\(tip\)\.replace/);
    expect(card).toMatch(/styles\.strip/);
    expect(card).toMatch(/strokeDasharray="4 4"/);
  });
  it("uses parent pills for tipsters and sub chips for the month and status, with the head kept while a filter loads", () => {
    expect(screen).toMatch(/<TipsterPills/);
    expect(screen).toMatch(/<Chips sub flush items=\{STATUS\}/);
    expect(card).toMatch(/<Chips sub flush items=\{periods\}/);
    expect(screen).toMatch(/seen\.current\.tipsters\.set/);
  });
  it("sizes touch targets to the platform minimum (iOS 44 pt, Android 48 dp) through hitSlop", () => {
    expect(card).toMatch(/hitSlop=\{CHIP_SLOP\}/);
  });
});
