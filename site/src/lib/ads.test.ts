import { describe, expect, it } from "vitest";
import { adsAllowed } from "./ads";
import { slotForPath, AD_SLOTS } from "./ad-slots";

describe("adsAllowed / slotForPath", () => {
  it("allows the shared unit on public pages", () => {
    expect(AD_SLOTS.map((s) => s.id)).toEqual(["tiprun_places"]);
    for (const p of ["/", "/props", "/fancy", "/tips", "/player/42", "/fixture/x/fancy", "/leagues", "/blog", "/blog/a-story", "/about"]) expect(slotForPath(p)).toBe("tiprun_places");
  });

  it("mounts nothing on admin, sign-in or design-system pages", () => {
    for (const p of ["/admin/ads", "/admin/card", "/auth/callback", "/design-system"]) expect(adsAllowed(p)).toBe(false);
  });
});
