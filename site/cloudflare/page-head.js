// What the Worker answers for a page path that has no prebuilt HTML of its own (`scripts/seo.mjs` prebuilds the main pages, upcoming matches and the
// sitemap's players, teams, competitions and grounds): the app shell, with
//  - status 404 and a "Page not found" title when the path is not a page of the app (a typo, an old link, a position past the end of the data),
//  - the page's own title and description when it is a player, team, competition or ground that the data knows,
//  - the shell's tags unchanged otherwise (a match page: its id is the match identity, which this file does not judge).
// The browser still runs the app, which shows the same not-found screen or the page itself; this only fixes what link previews, search engines and the tab see first.
import { BRAND, DEFAULT_DESC, ROUTES, TAGLINE, UNLISTED, fullTitle, pageMeta } from "../src/lib/seo.js";
import { bodyHtml, swapBody } from "../src/lib/seo-body.js";
import { isPid } from "@cricket/engine/player-ref.js";

/** One-segment pages of the app that are not in ROUTES or UNLISTED: each redirects in the app (`src/App.tsx`), so the link is not broken. */
const REDIRECTS = ["fixtures", "stats", "features", "saved", "ask", "privacy", "terms", "disclaimer", "responsible"];
const ONE = new Set([...Object.keys(ROUTES).filter(Boolean), ...Object.keys(UNLISTED), ...REDIRECTS]);
const TWO = new Set(["admin/ads", "admin/card", "admin/sources", "auth/callback"]);

const TITLE = {
  player: (name) => `${name}: stats, hit rates and form`,
  team: (name) => `${name}: stats and player grid`,
  league: (name) => `${name}: stats, top run-scorers, wicket-takers and totals`,
  venue: (name) => `${name}: ground stats`,
};

/** A name as the data holds it, without control or invisible characters; "" when nothing is left. */
const clean = (s) => String(s ?? "").normalize("NFC").replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}\uFFFD]/gu, "").replace(/\s+/g, " ").trim();

/** The names this file needs, from the site's index (players, teams, grounds, competitions). */
export function namesOf(index) {
  if (!index || typeof index !== "object") return null;
  const players = index.players?.nm, teams = index.teams, venues = index.venues, events = index.events;
  if (!Array.isArray(players) || !Array.isArray(teams) || !Array.isArray(venues) || !Array.isArray(events)) return null;
  return {
    player: players.map(clean),
    playerAt: new Map((index.players.id || []).map((id, i) => [id, i])),
    team: teams.map((t) => clean(typeof t === "string" ? t : t?.n)),
    venue: venues.map((v) => clean(typeof v === "string" ? v : v?.n)),
    league: events.map(clean),
  };
}

/**
 * How to answer `pathname` with the app shell. `names` is `namesOf(index)`, or null when the index could not be read
 * (then a player, team, competition or ground link keeps status 200: one unread file must not turn real pages into 404s).
 * Returns { status, title?, description?, noindex? }; no title means "leave the shell's tags".
 */
export function shellFor(pathname, names) {
  const seg = String(pathname || "/").split("/").filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  if (!seg.length) return { status: 200 };
  const [first, second] = seg;
  if (seg.length === 1 && ONE.has(first)) return { status: 200 };
  if (seg.length === 2 && TWO.has(`${first}/${second}`)) return { status: 200 };
  if (first === "fixture" && seg.length >= 2) return { status: 200 };
  const kind = TITLE[first] ? first : null;
  const byId = kind === "player" && isPid(second); // a player's page is `/player/<id>`; a number there is an old address by position
  const entity = kind && (byId || /^\d{1,6}$/.test(second || "")) && (seg.length === 2 || (kind === "venue" && seg.length === 3 && seg[2] === "preview"));
  if (entity) {
    if (!names) return { status: 200 };
    if (kind === "player" && !byId && names.player[Number(second)]) return { status: 200, title: "Old player link", description: DEFAULT_DESC, noindex: true };
    const name = byId ? names.player[names.playerAt.get(second)] : kind === "player" ? undefined : names[kind][Number(second)];
    if (name) {
      const title = TITLE[kind](name);
      return { status: 200, title, description: pageMeta(`/${kind}/${second}`, title).description, noindex: false };
    }
  }
  return { status: 404, title: "Page not found", description: DEFAULT_DESC, noindex: true };
}

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const short = (s, n = 180) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** The shell's HTML with the title, description, robots and share tags of `head`; the HTML as it is when `head` has no title. */
export function withHead(html, head) {
  if (!head?.title) return html;
  const title = esc(fullTitle(head.title)), description = esc(head.description || DEFAULT_DESC), card = esc(short(head.description || DEFAULT_DESC));
  const robots = head.noindex ? "noindex, follow" : "index, follow, max-image-preview:large";
  const meta = (attr, key, value) => (s) => s.replace(new RegExp(`<meta ${attr}="${key}" content="[^"]*"\\s*/?>`), `<meta ${attr}="${key}" content="${value}" />`);
  const steps = [
    (s) => s.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`),
    meta("name", "description", description),
    meta("name", "robots", robots),
    meta("property", "og:title", title),
    meta("property", "og:description", card),
    meta("name", "twitter:title", title),
    meta("name", "twitter:description", card),
  ];
  return steps.reduce((s, step) => step(s), String(html));
}

/**
 * The shell is the home page's file, so its text is the home page's (its live rail, on this host). Any other path gets its own heading and sentence in its place.
 */
export function withBody(html, pathname, head) {
  const seg = String(pathname || "/").split("/").filter(Boolean)[0];
  if (!seg) return html;
  const page = ROUTES[seg] || UNLISTED[seg];
  return swapBody(html, bodyHtml(head?.title || page?.title || `${BRAND}: ${TAGLINE}`, head?.description || page?.description || DEFAULT_DESC));
}
