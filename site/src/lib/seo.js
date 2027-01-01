// What a page tells search engines and link previews: one place for the browser (`lib/title.ts`) and the build step (`scripts/seo.mjs`). Plain ESM, no DOM.
export const BRAND = "Fancy.cash";
export const TAGLINE = "Free cricket stats and data";
export const DEFAULT_DESC = "Free cricket stats and data: hit rates over any line, form, partnerships, fancy markets and ground stats from open ball-by-ball data. Listed prices are shown as market data, not as an invitation to bet.";
export const THEME = "#27da8e";
export const CARD_W = 1200;
export const CARD_H = 630; // 1.91:1 — Facebook, LinkedIn, WhatsApp, Discord, Slack, Telegram, iMessage. X's 2:1 large card crops ~15 px top and bottom.

/** Clip a description so Facebook (~155) and X (~200) do not truncate mid-word; Discord still has room. */
export function clipDesc(s, n = 180) {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n - 1);
  const i = cut.lastIndexOf(" ");
  return `${(i > 80 ? cut.slice(0, i) : cut).replace(/[.,;:–-]+$/, "")}…`;
}

/**
 * Tags every link-preview crawler reads (Facebook, Instagram, WhatsApp, Messenger, X, LinkedIn, Slack, Discord, Telegram, iMessage, Pinterest, Reddit, Teams).
 * `url` is the address the preview should stay on (the /share page for a player, fixture or ground). `image` is an absolute https JPEG 1200×630.
 * @returns {Array<["name"|"property", string, string]>}
 */
export function shareMetas({ title, description, url = "", image = "", alt = "" }) {
  const t = String(title || BRAND), d = clipDesc(description), a = String(alt || t);
  const jpeg = /\.jpe?g(\?|$)/i.test(image), svg = /\.svg(\?|$)/i.test(image), webp = /\.webp(\?|$)/i.test(image);
  const out = [
    ["property", "og:type", "website"],
    ["property", "og:site_name", BRAND],
    ["property", "og:locale", "en"],
    ["property", "og:title", t],
    ["property", "og:description", d],
    url ? ["property", "og:url", url] : null,
    image ? ["property", "og:image", image] : null,
    image ? ["property", "og:image:secure_url", image] : null,
    image ? ["property", "og:image:type", jpeg ? "image/jpeg" : webp ? "image/webp" : svg ? "image/svg+xml" : "image/png"] : null,
    image ? ["property", "og:image:width", String(CARD_W)] : null,
    image ? ["property", "og:image:height", String(CARD_H)] : null,
    image ? ["property", "og:image:alt", a] : null,
    ["name", "twitter:card", "summary_large_image"],
    ["name", "twitter:title", t],
    ["name", "twitter:description", d],
    image ? ["name", "twitter:image", image] : null,
    image ? ["name", "twitter:image:alt", a] : null,
    ["name", "theme-color", THEME],
  ].filter(Boolean);
  return out;
}

/** Pages with a fixed title and description, by their first path segment ("" is the home page). `noindex` pages are kept out of search results. */
export const ROUTES = {
  "": { title: `${BRAND}: ${TAGLINE.toLowerCase()}`, description: DEFAULT_DESC },
  props: { title: "Cricket player props: hit rates and listed lines", description: "Today's cricket player props ranked by hit rate: runs, wickets, fours and sixes over the listed line, with last-10 form, head-to-head and ground records and the best decimal price." },
  fancy: { title: "Cricket fancy lines: match totals and over/unders", description: "Match totals and fancy lines for every priced cricket match, with the edge against the last ten results." },
  players: { title: "Cricket player stats and prop hit rates", description: "Search any cricketer: runs, wickets, sixes and fours hit rates over every line, recent form and listed lines." },
  teams: { title: "Cricket teams and grounds", description: "Team and ground stats: how many runs, sixes and fours fall at each venue, with team form and the player grid." },
  tips: { title: "Cricket tipster tips: tracked picks and records", description: "Tipster picks from public channels, tracked against match results: open and settled lines with tipster win/loss records. Stats and data only — not betting advice." },
  leagues: { title: "Cricket leagues: stats, top run-scorers and wicket-takers", description: "Most runs, most wickets, best figures, most sixes and team totals for every league and series, season by season, with the trend in scoring." },
  competitions: { title: "Cricket competitions and leagues", description: "Every league and series in the data: season stats, most runs and wickets, team tables, match totals, sixes, fours and top scores." },
  trends: { title: "Cricket player trends", description: "Players on a run: hit rates and form for today's matches, line by line." },
  tools: { title: "Free cricket stats tools", description: "Price calculator, partnerships, player search and ground stats. Free, no sign-up." },
  odds: { title: "Odds and price calculator", description: "Convert decimal odds, remove the margin and find the fair price for any cricket market." },
  glossary: { title: "Cricket stats terms explained", description: "Hit rate, fair price, edge, fancy lines, void rules and the other terms used on the site, in plain words." },
  about: { title: "Rules, data and how it works", description: "Where the numbers come from, how void and settlement rules work, and what the site does not do." },
  pair: { title: "Batting partnerships", description: "Who is dismissed first, how big the stands are and how a pair does by format, opposition and venue." },
  blog: { title: "Fancy.cash Blog: cricket stories and analysis", description: "Cricket match previews, data explainers and weekly and monthly tipster reports from Fancy.cash." },
};

/** Nested paths that must stay out of search (not first-segment ROUTES). */
export const NOINDEX_PREFIXES = ["/admin/"];

/** `/privacy-policy`, `/terms-of-use`, `/docs` and `/contact`, linked by `SiteFooter`. Not in ROUTES, so they are not listed in the sitemap or the crawler nav, and stay `noindex`. */
export const UNLISTED = {
  "privacy-policy": { title: "Privacy policy", description: "What Fancy.cash stores on your device, the cookies it uses, and the anonymous analytics it may collect." },
  "terms-of-use": { title: "Terms of use", description: "Rules for using Fancy.cash: a free cricket stats and data site. It takes no wagers." },
  contact: { title: "Contact", description: "How to reach Fancy.cash: corrections, privacy questions and account deletion." },
  docs: { title: "Docs", description: "Fancy.cash is cricket stats and data. Listed prices are market data next to history. We take no wagers." },
  "design-system": { title: "Design system", description: "Fancy.cash design tokens and component catalogue for designers and engineers." },
};
const UNLISTED_ALIAS = { privacy: "privacy-policy", terms: "terms-of-use", disclaimer: "docs" };

export const fullTitle = (t) => (!t ? BRAND : String(t).includes(BRAND) ? String(t) : `${t} | ${BRAND}`);

/**
 * The description and robots hint of a path. A page names itself (`pageTitle`); a page with a name of its own (a player, a match, a team) gets a description built from it.
 */
export function pageMeta(pathname, pageTitle = "") {
  const path = String(pathname || "/");
  if (NOINDEX_PREFIXES.some((p) => path === p.slice(0, -1) || path.startsWith(p))) {
    return { description: DEFAULT_DESC, noindex: true };
  }
  if (/^\/player\/\d{1,6}\/?$/.test(path)) return { description: DEFAULT_DESC, noindex: true }; // an old link by position: it names no one for sure
  const seg = path.split("/").filter(Boolean)[0] || "";
  const hidden = UNLISTED[UNLISTED_ALIAS[seg] || seg];
  const fixed = ROUTES[seg];
  const name = String(pageTitle || "").split(" | ")[0].split(": ")[0].trim(); // "Harry Brook: stats, hit rates and form | Fancy.cash" -> "Harry Brook"
  if (hidden && !/\//.test(path.replace(/^\/+|\/+$/g, ""))) return { description: hidden.description, noindex: true };
  if (fixed && !/\//.test(path.replace(/^\/+|\/+$/g, ""))) return { description: fixed.description, noindex: !!fixed.noindex };
  const by = { player: "hit rates over any line, recent form and listed lines", fixture: "player stats, hit rates and listed lines", team: "form, venue record and the player grid", venue: "ground stats, runs, sixes and fours", league: "season stats (most runs, most wickets, best figures), team tables, match totals and top scores", blog: "a Fancy.cash Blog story" };
  return { description: `${name || BRAND}: ${by[seg] || "stats, hit rates and fair prices"}. Free on ${BRAND}.`, noindex: false };
}
