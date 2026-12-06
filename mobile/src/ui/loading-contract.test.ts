import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

describe("loading contract", () => {
  it("a lazy tab's first frame carries a page-shaped skeleton, never a blank page", () => {
    const src = read("ui/lazy-tab.tsx");
    expect(src).toMatch(/<Working [^>]*shape=\{shape\}/);
  });
  it.each([["app/(tabs)/leagues.tsx", "league"], ["app/(tabs)/fancy.tsx", "fancy"], ["app/(tabs)/props.tsx", "rows"]])("%s names its skeleton shape", (rel, shape) => {
    expect(read(rel)).toMatch(new RegExp(`lazyTab\\([^)]*"${shape}"`));
  });
  it("the sign-in buttons show the busy arc while a request is in flight", () => {
    expect(read("ui/sign-in-sheet.tsx")).toMatch(/busy=\{busy === "google"\}/);
    expect(read("ui/sign-in-sheet.tsx")).toMatch(/busy=\{busy === "email"\}/);
  });
});
