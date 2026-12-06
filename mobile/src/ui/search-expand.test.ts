import { CANCEL_SPACE, fieldRight, fieldWidth, submitQuery } from "@/ui/search-expand";

describe("fieldWidth", () => {
  it("is the button at rest", () => expect(fieldWidth(0, 390, 14, 40)).toBe(40));
  it("fills the bar minus gutters and Cancel room when grown", () => expect(fieldWidth(1, 390, 14, 40)).toBe(390 - 28 - CANCEL_SPACE));
  it("is halfway at 0.5", () => expect(fieldWidth(0.5, 390, 14, 40)).toBe(40 + (390 - 28 - CANCEL_SPACE - 40) / 2));
  it("never shrinks below the button on a tiny bar", () => expect(fieldWidth(1, 100, 14, 40)).toBe(40));
});

describe("fieldRight", () => {
  it("sits at the gutter at rest", () => expect(fieldRight(0, 14)).toBe(14));
  it("moves left by the Cancel room when grown", () => expect(fieldRight(1, 14)).toBe(14 + CANCEL_SPACE));
});

describe("submitQuery", () => {
  it("trims", () => expect(submitQuery("  kohli ")).toBe("kohli"));
  it("is null for blank text", () => expect(submitQuery("   ")).toBeNull());
});
