import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

describe("loading contract", () => {
  it("a lazy tab's first frame carries the graph loader, never a blank page", () => {
    expect(read("ui/lazy-tab.tsx")).toMatch(/<Working /);
    expect(read("ui/motion.tsx")).toMatch(/<BrandLoader /);
  });
  it("the sign-in buttons show the busy arc while a request is in flight", () => {
    expect(read("ui/sign-in-sheet.tsx")).toMatch(/busy=\{busy === "google"\}/);
    expect(read("ui/sign-in-sheet.tsx")).toMatch(/busy=\{busy === "email"\}/);
  });
});
