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
/** Not in the menus, sitemap or search index; linked under the home page, on About and in the blog footer (`LegalNav`). */
export const LEGAL_NAV: [string, string][] = [["Privacy", "/privacy-policy"], ["Terms", "/terms-of-use"], ["Docs", "/docs"], ["Contact", "/contact"]];

/** What the desktop top bar calls a page: its section's name, or the kind of page for the ones outside the five sections. */
const OTHER: [RegExp, string][] = [[/^\/teams?\b/, "Teams"], [/^\/venue\b/, "Grounds"], [/^\/players$/, "Players"], [/^\/umpires?\b/, "Umpires"], [/^\/trends\b/, "Trends"], [/^\/pair\b/, "Partnerships"], [/^\/glossary\b/, "Glossary"], [/^\/about\b/, "About"], [/^\/odds\b/, "Odds"], ...LEGAL_NAV.map(([label, to]): [RegExp, string] => [new RegExp(`^${to}$`), label])];
export const sectionTitle = (p: string): string => MAIN_NAV.find((t) => t.match(p))?.label ?? OTHER.find(([re]) => re.test(p))?.[1] ?? "";
