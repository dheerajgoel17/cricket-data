import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, test, vi } from "vitest";
import { adsAllowed } from "@/lib/ads";
import { orangeAt, railPath, sponsorAllowed, stripPath } from "@/lib/sponsor";
import { markCopySeen, nextCopy, resetCopy, SPONSOR_COPY } from "@/lib/sponsor-copy";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { examplePrice } from "./sponsor-market";
import { SponsorBanner, SponsorRail, SponsorStrip } from "./sponsor-banner";

const at = (country: string, region = "") => sponsorAllowed({ country, region });
const show = (geo: unknown, ok = true) => {
  const f = vi.fn().mockResolvedValue({ ok, json: async () => geo });
  vi.stubGlobal("fetch", f);
  const r = render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><SponsorBanner slot="props" /></MemoryRouter></QueryClientProvider>);
  return { ...r, f };
};
/** The message an ad shows, found by its own sentence. */
const said = (ad: HTMLElement) => SPONSOR_COPY.find((c) => ad.textContent?.includes(c.sub));
const only = (id: string) => SPONSOR_COPY.filter((c) => c.id !== id).forEach((c) => markCopySeen(c.id));
beforeEach(() => { sessionStorage.clear(); resetCopy(); });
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
  only("offer");
  show({ country: "IN", region: "" });
  const link = await screen.findByRole("link", { name: "Get started" });
  expect(link).toHaveAttribute("href", "https://app.tiprun.fun?ref=dc3d08c5f47a");
  expect(link.getAttribute("rel")).toContain("sponsored");
  const ad = screen.getByRole("complementary", { name: "Sponsored by TipRun" });
  expect(ad).toHaveTextContent("Sponsored · 18+");
  expect(ad).toHaveTextContent("$5 at sign-up, $5 after your first trade. Paid back as fee rebates.");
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

test("the phone strip says its whole message to a screen reader and stays closed for the visit", async () => {
  sessionStorage.clear();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ country: "IN" }) }));
  const strip = () => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><SponsorStrip /></MemoryRouter></QueryClientProvider>);
  const first = strip();
  const ad = await screen.findByRole("complementary", { name: "Sponsored by TipRun" });
  expect(said(ad)).toBeDefined();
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
  expect(said(ad)).toBeDefined();
  expect(ad).toHaveTextContent("you can lose what you put in");
  expect(screen.getByRole("link", { name: said(ad)!.cta })).toHaveAttribute("rel", expect.stringContaining("sponsored"));
});

describe("the messages", () => {
  const plain = (t: string) => t.replaceAll("*", "");
  it("fit the phone strip and are all different", () => {
    for (const c of SPONSOR_COPY) for (const l of c.lines) {
      expect(plain(l).length, l).toBeLessThanOrEqual(25);
      expect(l.split("*").length % 2, l).toBe(1); // accent marks in pairs
    }
    for (const of of [(c: (typeof SPONSOR_COPY)[number]) => c.lines[0], (c: (typeof SPONSOR_COPY)[number]) => c.sub]) expect(new Set(SPONSOR_COPY.map(of)).size).toBe(SPONSOR_COPY.length);
  });
  it("say how the credit is paid when they name it, and never promise a win or free money", () => {
    for (const c of SPONSOR_COPY) {
      const all = plain([...c.lines, c.sub].join(" "));
      if (/credit|\$5|\$10/.test(all)) { expect(c.sub, c.id).toMatch(/paid back as fee rebates/i); expect(c.lines, c.id).toContain("Paid back as fee rebates"); }
      expect(all, c.id).not.toMatch(/free|guarantee|risk.free|\bsure\b|easy|\bwin\b|profit/i);
    }
  });
  it("are all seen before one comes back", () => {
    const ids = SPONSOR_COPY.map(() => { const c = nextCopy("phone_strip", "/"); markCopySeen(c.id); return c.id; });
    expect(new Set(ids).size).toBe(SPONSOR_COPY.length);
  });
  it("start with one about the page", () => {
    for (const [path, ids] of [["/props", ["fifty", "player_call"]], ["/fixture/x", ["this_over", "exit"]], ["/tips", ["own_tip"]], ["/team/3", ["tournaments"]]] as const) {
      resetCopy();
      expect(ids, path).toContain(nextCopy("side_rail", path).id);
    }
  });
  it("differ between two ads on one screen", () => {
    for (let i = 0; i < 30; i++) { resetCopy(); expect(nextCopy("home_card", "/tips").id).not.toBe(nextCopy("phone_strip", "/tips").id); }
  });
  it("never put the two credit messages on one screen", () => {
    SPONSOR_COPY.filter((c) => !/credit/.test(c.sub)).forEach((c) => markCopySeen(c.id)); // the credit ones are due next
    const first = nextCopy("home_card", "/").id;
    expect(["offer", "first_trade"]).toContain(first);
    expect(["offer", "first_trade"]).not.toContain(nextCopy("phone_strip", "/").id);
  });
  it("carry on after a reload", () => {
    const first = nextCopy("side_rail", "/tips").id;
    markCopySeen(first);
    resetCopy(); // a new page load: only the visit's storage is left
    expect(nextCopy("side_rail", "/tips").id).not.toBe(first);
  });
});

test("the side column says something new on the next page", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ country: "IN" }) }));
  const Go = () => { const go = useNavigate(); return <button onClick={() => { void go("/tips"); }}>go</button>; };
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/props"]}><Go /><SponsorRail /></MemoryRouter></QueryClientProvider>);
  const ad = await screen.findByRole("complementary", { name: "Sponsored by TipRun" });
  expect(["fifty", "player_call"]).toContain(said(ad)!.id);
  fireEvent.click(screen.getByRole("button", { name: "go" }));
  expect(said(screen.getByRole("complementary", { name: "Sponsored by TipRun" }))!.id).toBe("own_tip");
});

test("the side column's trading screen is marked as an example and its prices stay in range", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ country: "IN" }) }));
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/props"]}><SponsorRail /></MemoryRouter></QueryClientProvider>);
  const screenEl = (await screen.findByText("Example, not live prices")).parentElement!;
  expect(screenEl).toHaveAttribute("aria-hidden", "true");
  const [, yes, no] = /Yes(\d+)¢No(\d+)¢/.exec(screenEl.textContent ?? "")!;
  expect(Number(yes) + Number(no)).toBe(100);
  for (let i = 0; i < 80; i++) { expect(examplePrice(i)).toBeGreaterThan(25); expect(examplePrice(i)).toBeLessThan(85); }
});

test("the cards are orange on some pages, and the side column never is", async () => {
  for (const p of ["/", "/fancy", "/tips", "/team/3"]) expect(orangeAt(p), p).toBe(true);
  for (const p of ["/props", "/fixture/x", "/fixture/x/fancy", "/player/42", "/leagues"]) expect(orangeAt(p), p).toBe(false);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ country: "IN" }) }));
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/fancy"]}><SponsorRail /><SponsorBanner slot="fancy" /></MemoryRouter></QueryClientProvider>);
  const [column, banner] = await screen.findAllByRole("complementary", { name: "Sponsored by TipRun" });
  expect(column).not.toHaveClass("sp-orange");
  expect(banner).toHaveClass("sp-orange");
});
