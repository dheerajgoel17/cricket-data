import { describe, expect, it } from "vitest";
import { rateTone } from "./rate-tone";

describe("rateTone", () => {
  it("colours a rate only when enough games are behind it", () => {
    expect(rateTone(1, 1)).toBe("text-foreground");
    expect(rateTone(0, 4)).toBe("text-foreground");
    expect(rateTone(0.8, 5)).toBe("text-primary");
    expect(rateTone(0.2, 5)).toBe("text-miss");
    expect(rateTone(0.5, 10)).toBe("text-foreground");
    expect(rateTone(null, 0)).toBe("text-muted-foreground");
  });

  it("takes the caller's own bounds", () => {
    expect(rateTone(0.6, 10, 0.6, 0.25)).toBe("text-primary");
    expect(rateTone(0.3, 10, 0.6, 0.25)).toBe("text-foreground");
  });
});
