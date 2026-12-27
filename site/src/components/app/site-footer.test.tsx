import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { LEGAL_NAV } from "@/components/layout/nav";
import { SiteFooter } from "./site-footer";

const at = (path: string, props: Parameters<typeof SiteFooter>[0] = {}) => render(<MemoryRouter initialEntries={[path]}><SiteFooter {...props} /></MemoryRouter>);
const hrefs = () => screen.getAllByRole("link").map((a) => a.getAttribute("href"));

describe("SiteFooter", () => {
  it("links every legal page, the pages outside the menus and the contact address", () => {
    at("/");
    for (const [, to] of LEGAL_NAV) expect(hrefs()).toContain(to);
    for (const to of ["/about", "/glossary", "/blog", "/players", "/teams", "/competitions", "/umpires", "/trends", "mailto:tech@fancy.cash"]) expect(hrefs()).toContain(to);
    expect(screen.getByRole("contentinfo")).toHaveTextContent("takes no wagers");
  });

  it("marks the page being read", () => {
    at("/contact");
    expect(screen.getByRole("link", { name: "Contact" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Docs" })).not.toHaveAttribute("aria-current");
  });

  it("takes the blog's columns, with full page loads for the product site", () => {
    at("/blog", { columns: [{ title: "Blog", links: [{ label: "Blog home", to: "/blog" }] }, { title: "Fancy.cash", links: [{ label: "Fixtures", to: "https://example.test/", full: true }] }], about: "Reports." });
    expect(hrefs()).toContain("https://example.test/");
    expect(screen.getByRole("link", { name: "Blog home" })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("link", { name: "Players" })).toBeNull();
  });
});
