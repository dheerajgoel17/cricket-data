export interface NavItem { to: string; label: string; match: (p: string) => boolean }

export const MAIN_NAV: NavItem[] = [
  { to: "/", label: "Fixtures", match: (p) => p === "/" || p.startsWith("/fixture") },
  { to: "/props", label: "Player props", match: (p) => p.startsWith("/props") || p.startsWith("/player/") },
  { to: "/fancy", label: "Fancy", match: (p) => p.startsWith("/fancy") },
  { to: "/tips", label: "Tips", match: (p) => p.startsWith("/tips") },
  { to: "/leagues", label: "Leagues", match: (p) => p.startsWith("/league") || p.startsWith("/competitions") },
];
/** Pages that are a top-level destination: no back button in the phone header. Everything else (a player, a team, a match) is one level down. */
export const isTopLevel = (p: string) => TAB_NAV.some((t) => t.match(p) && (t.to === "/" ? p === "/" : p === t.to)) || ["/players", "/teams", "/competitions", "/trends", "/about", "/search"].includes(p) || p.startsWith("/docs/");
export const TAB_NAV: NavItem[] = [...MAIN_NAV];
/** Not in the menus, sitemap or search index; linked from the footer of every page (`SiteFooter`). */
export const LEGAL_NAV: [string, string][] = [["Privacy", "/privacy-policy"], ["Terms", "/terms-of-use"], ["Docs", "/docs"], ["Contact", "/contact"]];

export interface FooterLink { label: string; to: string; /** A full page load (the blog's links to the product site). */ full?: boolean }
export interface FooterColumn { title: string; links: FooterLink[] }
const col = (title: string, links: [string, string][]): FooterColumn => ({ title, links: links.map(([label, to]) => ({ label, to })) });
/** The footer's columns: the pages the sidebar and the dock do not list. */
export const FOOTER_NAV: FooterColumn[] = [
  col("Explore", [["Players", "/players"], ["Teams", "/teams"], ["Competitions", "/competitions"], ["Umpires", "/umpires"], ["Trends", "/trends"]]),
  col("Learn", [["Stats explained", "/glossary"], ["Rules & data", "/about"], ["Blog", "/blog"], ["Docs", "/docs"]]),
  col("Help & legal", [["Contact", "/contact"], ["Privacy policy", "/privacy-policy"], ["Terms of use", "/terms-of-use"]]),
];

/** What the desktop top bar calls a page: its section's name, or the kind of page for the ones outside the five sections. */
const OTHER: [RegExp, string][] = [[/^\/teams?\b/, "Teams"], [/^\/venue\b/, "Grounds"], [/^\/players$/, "Players"], [/^\/umpires?\b/, "Umpires"], [/^\/trends\b/, "Trends"], [/^\/pair\b/, "Partnerships"], [/^\/glossary\b/, "Glossary"], [/^\/about\b/, "About"], [/^\/odds\b/, "Odds"], ...LEGAL_NAV.map(([label, to]): [RegExp, string] => [new RegExp(`^${to}$`), label])];
export const sectionTitle = (p: string): string => MAIN_NAV.find((t) => t.match(p))?.label ?? OTHER.find(([re]) => re.test(p))?.[1] ?? "";
