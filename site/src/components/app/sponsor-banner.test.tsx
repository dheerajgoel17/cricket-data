import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, test, vi } from "vitest";
import { adsAllowed } from "@/lib/ads";
import { railPath, sponsorAllowed, stripPath } from "@/lib/sponsor";
import { MemoryRouter } from "react-router-dom";
import { SponsorBanner, SponsorRail, SponsorStrip } from "./sponsor-banner";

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
  const ad = screen.getByRole("complementary", { name: "Sponsored by TipRun" });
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

test("the phone strip is on the tabs, a match and a player, never on legal or admin pages", () => {
  for (const p of ["/", "/props", "/fancy", "/tips", "/leagues", "/fixture/x", "/player/42"]) expect(stripPath(p), p).toBe(true);
  for (const p of ["/terms-of-use", "/privacy-policy", "/docs", "/admin/ads", "/auth/callback", "/about"]) expect(stripPath(p), p).toBe(false);
});

test("the phone strip states the whole offer to a screen reader and stays closed for the visit", async () => {
  sessionStorage.clear();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ country: "IN" }) }));
  const strip = () => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><SponsorStrip /></MemoryRouter></QueryClientProvider>);
  const first = strip();
  const ad = await screen.findByRole("complementary", { name: "Sponsored by TipRun" });
  expect(ad).toHaveTextContent("$5 at sign-up, $5 after your first trade");
  expect(ad).toHaveTextContent("Sponsored · 18+");
  fireEvent.click(screen.getByRole("button", { name: "Close ad" }));
  expect(screen.queryByRole("complementary")).toBeNull();
  first.unmount();
  const again = strip();
  await new Promise((r) => setTimeout(r, 20));
  expect(again.container).toBeEmptyDOMElement();
  sessionStorage.clear();
});

test("the logo is the supplied file, whole and still", async () => {
  show({ country: "IN", region: "" });
  const logo = await screen.findByRole("img", { name: "TipRun" });
  expect(logo).toHaveAttribute("viewBox", "1102 955 4399 1023"); // the artwork spans x 1104 to 5498.2, y 957.8 to 1976
  expect(logo.querySelectorAll("path")).toHaveLength(5);
  expect(logo.closest(".sp-frames, .sp-shine")).toBeNull();
});

test("the side column is on inside pages only, never on Home, legal, account or admin pages", () => {
  for (const p of ["/props", "/fancy/", "/tips", "/leagues", "/fixture/x", "/fixture/x/fancy", "/player/42", "/team/3", "/league/9", "/venue/7"]) expect(railPath(p), p).toBe(true);
  for (const p of ["/", "/terms-of-use", "/privacy-policy", "/docs", "/admin/ads", "/auth/callback", "/about", "/blog/x"]) expect(railPath(p), p).toBe(false);
});

test.each([["/fixture/x", "IN", true], ["/", "IN", false], ["/fixture/x", "AU", false]])("side column on %s from %s: %s", async (path, country, shown) => {
  const f = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ country }) });
  vi.stubGlobal("fetch", f);
  const { container } = render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[path]}><SponsorRail /></MemoryRouter></QueryClientProvider>);
  if (!shown) {
    await waitFor(() => expect(f).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(container).toBeEmptyDOMElement(); // no empty column left behind
    return;
  }
  const ad = await screen.findByRole("complementary", { name: "Sponsored by TipRun" });
  expect(ad).toHaveTextContent("Sponsored · 18+");
  expect(ad).toHaveTextContent("$5 at sign-up, $5 after your first trade");
  expect(ad).toHaveTextContent("you can lose what you put in");
  expect(screen.getByRole("link", { name: "Get started" })).toHaveAttribute("rel", expect.stringContaining("sponsored"));
});
