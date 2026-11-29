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
    expect(card).toMatch(/style=\{\[t\.bodyStrong, styles\.foreground\]\}/);
    expect(card).toMatch(/style=\{\[dStrong\.title, styles\.foreground\]\}/);
    expect(card).toMatch(/tileValue: \{ \.\.\.dStrong\.title, color: color\.foreground \}/);
  });
});
