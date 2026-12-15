/**
 * Links to the website open the app (Android verifies the site's links for it). The app has its own name for some of the site's pages; those go to
 * the app's screen. A site page the app does not have at all lands on the not-found screen (`app/+not-found.tsx`), which offers to open it on the web.
 */

/** Site path (first part) -> the app screen for it. The site redirects most of these itself (`site/src/App.tsx`); players and teams are found through search here. */
const SAME: Record<string, string> = {
  fixtures: "/", tools: "/", features: "/", ask: "/", contact: "/",
  stats: "/leagues",
  players: "/search", teams: "/search", umpires: "/search",
};

/** The path part of a link the system hands the app: "https://site/players?q=1" or "/players?q=1" -> "/players?q=1". */
export function pathOf(url: string): string {
  const web = /^https?:\/\/[^/?#]*(.*)$/i.exec(url); // the site's own link: drop the host
  const app = /^[a-z][a-z0-9+.-]*:\/\/(.*)$/i.exec(url); // the app's scheme: what follows it is the path
  const rest = web ? web[1] : app ? app[1] : url;
  return rest.startsWith("/") ? rest : `/${rest}`;
}

/** Where the app should open for a link to the site; the link unchanged when the app has a screen at the same path or none at all. */
export function appPathFor(url: string): string {
  const path = pathOf(url);
  const [pathname] = path.split(/[?#]/);
  const seg = pathname.split("/").filter(Boolean);
  if (seg.length === 1 && SAME[seg[0]]) return SAME[seg[0]];
  if (seg.length === 3 && seg[0] === "venue" && /^\d+$/.test(seg[1]) && seg[2] === "preview") return `/venue/${seg[1]}`;
  return url;
}

/** The site's address for an app path, for the not-found screen's "Open on the web"; "" when the app has no site address to offer. */
export function webUrlFor(site: string, path: string): string {
  if (!/^https:\/\//.test(site)) return "";
  const clean = pathOf(path || "/");
  return `${site.replace(/\/$/, "")}${clean}`;
}
