import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, test, vi } from "vitest";
import { feedSpots, footPath, orangeAt, railPath, sponsorAllowed, stripPath } from "@/lib/sponsor";
import { holdCopy, markCopySeen, nextCopy, resetCopy, SPONSOR_COPY } from "@/lib/sponsor-copy";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { examplePrice } from "./sponsor-market";
import { SponsorBanner, SponsorFeed, SponsorRail, SponsorStrip } from "./sponsor-banner";

// a place may toss to a Google unit (`Shared`): these tests are about the sponsor, so none is allowed here
vi.mock("@/lib/ads", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/ads")>()), adsAllowed: () => false }));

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

describe("sponsorAllowed (can the viewer sign up)", () => {
  it("yes where the sponsor accepts sign-ups", () => { for (const c of ["IN", "AE", "NZ", "ZA", "LK"]) expect(at(c), c).toBe(true); });
  it("no in every place the sponsor's terms bar", () => { for (const c of ["US", "PR", "GB", "FR", "SG", "PL", "TH", "AU", "BE", "TW", "NL"]) expect(at(c), c).toBe(false); });
  it("no when the place is unknown", () => { for (const c of ["", "XX", "T1"]) expect(at(c), c).toBe(false); });
  it("yes in Canada only with a region that is not Ontario", () => {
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

test.each([[{ country: "AU" }, true, "Not open in your country"], [{ country: "" }, true, "Not open in every country"], [{}, false, "Not open in every country"]])("for %j it shows with no sign-up offer and says so", async (geo, ok, note) => {
  SPONSOR_COPY.filter((c) => !/credit/i.test(c.sub)).forEach((c) => markCopySeen(c.id)); // the offers would be next
  show(geo, ok);
  const ad = await screen.findByRole("complementary", { name: "Sponsored by TipRun" });
  expect(ad).toHaveTextContent(note);
  expect(ad).not.toHaveTextContent(/credit|\$5|\$10/);
});

test("no place note where people can sign up", async () => {
  show({ country: "IN", region: "" });
  expect(await screen.findByRole("complementary", { name: "Sponsored by TipRun" })).not.toHaveTextContent("Not open");
});

test("the phone strip is on the tabs and the inside pages, never on legal or admin pages", () => {
  for (const p of ["/", "/props", "/fancy", "/tips", "/leagues", "/fixture/x", "/player/42", "/team/3", "/league/9", "/venue/7"]) expect(stripPath(p), p).toBe(true);
  for (const p of ["/terms-of-use", "/privacy-policy", "/docs", "/admin/ads", "/auth/callback", "/about"]) expect(stripPath(p), p).toBe(false);
});

test("the phone strip says its whole message to a screen reader and stays closed for the visit", async () => {
  sessionStorage.clear();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ country: "IN" }) }));
  const strip = () => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><SponsorStrip /></MemoryRouter></QueryClientProvider>);
  const first = strip();
  const ad = await screen.findByRole("complementary", { name: "Sponsored by TipRun" });
  expect(said(ad)).toBeDefined();
  expect(ad).toHaveTextContent("TipRun · Ad · 18+ · Risk of loss");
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

test.each([["/fixture/x", "IN", true], ["/", "IN", false], ["/fixture/x", "AU", true]])("side column on %s from %s: %s", async (path, country, shown) => {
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

test("every sub page has a phone ad and a side column; legal, about, account and admin pages have none", () => {
  const subs = ["/players", "/teams", "/umpires", "/umpire/x", "/competitions", "/trends", "/odds", "/glossary", "/pair", "/fixture/x/fancy", "/fixture/x/scorecard", "/fixture/x/ground"];
  for (const p of subs) { expect(stripPath(p), p).toBe(true); expect(railPath(p), p).toBe(true); }
  for (const p of ["/umpire/x", "/odds", "/fixture/x/fancy", "/fixture/x/scorecard", "/fixture/x/ground"]) expect(footPath(p), p).toBe(true);
  for (const p of ["/fixture/x", "/fixture/x/", "/props", "/players", "/player/42", "/", "/about", "/admin/ads", "/terms-of-use"]) expect(footPath(p), p).toBe(false);
  for (const p of ["/about", "/admin/ads", "/admin/card", "/auth/callback", "/privacy-policy", "/docs", "/terms-of-use"]) { expect(stripPath(p), p).toBe(false); expect(railPath(p), p).toBe(false); }
});

test("ads in a phone list: after the first few rows, then spaced, three at most", () => {
  expect(feedSpots(0, 5, 12)).toEqual([]);
  expect(feedSpots(2, 5, 12)).toEqual([1]); // a short list: at its end
  expect(feedSpots(5, 5, 12)).toEqual([4]);
  expect(feedSpots(17, 5, 12)).toEqual([4, 16]);
  expect(feedSpots(200, 5, 12)).toEqual([4, 16, 28]);
  expect(feedSpots(9, 1, 3)).toEqual([0, 3, 6]);
});

const feed = (country: string, chart = false, phone = true) => {
  vi.stubGlobal("matchMedia", () => ({ matches: phone, addEventListener: () => {}, removeEventListener: () => {} }));
  const f = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ country }) });
  vi.stubGlobal("fetch", f);
  return { f, ...render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/props"]}><SponsorFeed slot="props_feed_1" chart={chart} /></MemoryRouter></QueryClientProvider>) };
};

test("a phone page's ad is labelled, names the risk and marks its chart as an example", async () => {
  feed("IN", true);
  const ad = await screen.findByRole("complementary", { name: "Sponsored by TipRun" });
  expect(ad).toHaveTextContent("Sponsored · 18+");
  expect(ad).toHaveTextContent("You can lose what you put in");
  expect(ad).toHaveTextContent("Example, not live prices");
  expect(screen.getByRole("link", { name: said(ad)!.cta })).toHaveAttribute("rel", expect.stringContaining("sponsored"));
});

test("no phone page ad on a desktop", async () => {
  const wide = feed("IN", false, false);
  await waitFor(() => expect(wide.f).toHaveBeenCalled());
  await new Promise((r) => setTimeout(r, 20));
  expect(wide.container).toBeEmptyDOMElement();
});

test("a placement that leaves the page gives its message back", () => {
  only("offer");
  const { id } = nextCopy("props_feed_1", "/props"), leave = holdCopy("props_feed_1", id);
  expect(id).toBe("offer");
  expect(nextCopy("phone_strip", "/props").id).not.toBe("offer");
  leave();
  expect(nextCopy("phone_strip", "/props").id).toBe("offer");
});

it("keeps an ad inside each kind of page the foot of the page skips", async () => {
  const { readFileSync } = await import("node:fs");
  for (const [file, slot] of [["pages/Team.tsx", "team_page"], ["components/app/fixture-ground.tsx", "venue_page"], ["pages/Player.tsx", "player_page"], ["pages/Fixtures.tsx", "match_page"], ["components/app/tournament-stats.tsx", "league_page"]])
    expect(readFileSync(`src/${file}`, "utf8"), file).toContain(`<SponsorFeed chart slot="${slot}"`);
});

it("has the blog's ads: the strip, beside a story, inside it and after it, and on the index and reports", async () => {
  const { readFileSync } = await import("node:fs");
  const has = (file: string, ...parts: string[]) => { const s = readFileSync(`src/${file}`, "utf8"); for (const part of parts) expect(s, `${file} ${part}`).toContain(part); };
  has("components/app/blog-editorial.tsx", "<SponsorStrip always />", "<SponsorStorySide />", 'slot="blog_story"');
  has("pages/Blog.tsx", 'slot="blog_index"', 'slot="blog_reports"', 'slot="blog_mid"');
  has("pages/TipsterReport.tsx", 'slot="blog_mid"');
});

it("keeps the phone ad right before the dock, whose state its CSS reads", async () => {
  const { readFileSync } = await import("node:fs");
  expect(readFileSync("src/components/layout/Shell.tsx", "utf8")).toMatch(/<SponsorStrip \/>\s*<IosTabBar \/>/);
  expect(readFileSync("src/components/app/sponsor-banner.css", "utf8")).toContain('.phone-strip:has(+ .phone-tab-dock[data-collapsed="true"])');
});
