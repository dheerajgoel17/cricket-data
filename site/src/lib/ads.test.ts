import { describe, expect, it } from "vitest";
import { adsAllowed } from "./ads";
import { slotForPath, AD_SLOTS } from "./ad-slots";

describe("adsAllowed / slotForPath", () => {
  it("mounts only on written blog stories", () => {
    expect(AD_SLOTS.map((s) => s.id)).toEqual(["blog_article_end"]);
    expect(slotForPath("/blog/a-v-b-preview")).toBe("blog_article_end");
    for (const p of ["/blog", "/blog/tipster-report-week", "/blog/tipster-report-month-2026-11"]) expect(adsAllowed(p)).toBe(false);
  });

  it("mounts nothing on former ad paths", () => {
    for (const p of [
      "/fixture/2026-11-08-a-v-b/fancy",
      "/player/42",
      "/props",
      "/leagues",
      "/league/1",
      "/competitions",
      "/teams",
      "/team/1",
      "/venue/1",
      "/players",
      "/glossary",
      "/about",
      "/",
      "/fancy",
      "/admin/ads",
    ]) {
      expect(slotForPath(p)).toBeNull();
      expect(adsAllowed(p)).toBe(false);
    }
  });
});
