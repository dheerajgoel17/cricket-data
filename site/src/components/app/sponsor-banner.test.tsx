import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, test, vi } from "vitest";
import { adsAllowed } from "@/lib/ads";
import { sponsorAllowed } from "@/lib/sponsor";
import { SponsorBanner } from "./sponsor-banner";

const at = (country: string, region = "") => sponsorAllowed({ country, region });
const show = (geo: unknown, ok = true) => {
  const f = vi.fn().mockResolvedValue({ ok, json: async () => geo });
  vi.stubGlobal("fetch", f);
  const r = render(<QueryClientProvider client={new QueryClient()}><SponsorBanner slot="props" /></QueryClientProvider>);
  return { ...r, f };
};
afterEach(() => vi.unstubAllGlobals());

describe("sponsorAllowed", () => {
  it("shows where the sponsor accepts sign-ups", () => { for (const c of ["IN", "AE", "NZ", "ZA", "LK"]) expect(at(c), c).toBe(true); });
  it("hides in every place the sponsor's terms bar", () => { for (const c of ["US", "PR", "GB", "FR", "SG", "PL", "TH", "AU", "BE", "TW", "NL"]) expect(at(c), c).toBe(false); });
  it("hides when the place is unknown", () => { for (const c of ["", "XX", "T1"]) expect(at(c), c).toBe(false); });
  it("shows in Canada only with a region that is not Ontario", () => {
    expect(at("CA", "BC")).toBe(true);
    expect(at("CA", "ON")).toBe(false);
    expect(at("CA")).toBe(false);
  });
});

test("the banner is labelled, states the real offer and carries the referral link", async () => {
  show({ country: "IN", region: "" });
  const link = await screen.findByRole("link", { name: "Get started" });
  expect(link).toHaveAttribute("href", "https://app.tiprun.fun?ref=dc3d08c5f47a");
  expect(link.getAttribute("rel")).toContain("sponsored");
  const ad = screen.getByRole("complementary", { name: "Advertisement" });
  expect(ad).toHaveTextContent("Sponsored · 18+");
  expect(ad).toHaveTextContent("$5 at sign-up, $5 after your first trade");
  expect(ad).toHaveTextContent("you can lose what you put in");
});

test.each([[{ country: "AU" }, true], [{ country: "" }, true], [{}, false]])("nothing is drawn for %j", async (geo, ok) => {
  const { container, f } = show(geo, ok);
  await waitFor(() => expect(f).toHaveBeenCalled());
  await new Promise((r) => setTimeout(r, 20));
  expect(container).toBeEmptyDOMElement();
});

test("sponsor pages do not load the ad network", () => { for (const p of ["/props", "/fancy", "/fixture/x"]) expect(adsAllowed(p)).toBe(false); });
