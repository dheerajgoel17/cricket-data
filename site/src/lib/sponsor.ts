import type { Geo } from "@/lib/useCountry";

/** The one direct sponsor. Its words follow the offer on its own welcome screen: credits, not cash. */
export const SPONSOR = {
  id: "tiprun",
  href: "https://app.tiprun.fun?ref=dc3d08c5f47a",
  terms: "https://tiprun.gitbook.io/tiprun/legal/terms-of-use",
} as const;

/** Where the sponsor's own terms (section 2, read 2026-12-23) do not let people use it: the US and its territories, UK, France and its overseas departments, Singapore, Poland, Thailand, Australia, Belgium, Taiwan, Netherlands. */
const BARRED = new Set(["US", "PR", "GU", "VI", "AS", "MP", "UM", "GB", "FR", "GP", "MQ", "GF", "RE", "YT", "SG", "PL", "TH", "AU", "BE", "TW", "NL"]);

/** Whether the viewer can sign up. The ads show everywhere (they are part of the site, at the maintainer's decision); where this is false they leave the sign-up offer out and say so (`placeNote`). An unknown place counts as no; Canada needs a known region, because Ontario is barred. */
export function sponsorAllowed({ country, region }: Geo): boolean {
  if (!/^[A-Z]{2}$/.test(country) || country === "XX" || BARRED.has(country)) return false; // XX = the edge could not tell; T1 (Tor) fails the pattern
  if (country === "CA") return !!region && region !== "ON";
  return true;
}

/** What an ad adds where the viewer cannot sign up; "" where they can. */
export const placeNote = (geo: Geo): string => (sponsorAllowed(geo) ? "" : BARRED.has(geo.country) || geo.country === "CA" ? "Not open in your country" : "Not open in every country");

const SECTIONS = "props|fancy|tips|leagues|players|teams|umpires|competitions|trends|odds|glossary|pair", ONE = "fixture|player|team|league|venue|umpire";
const inside = new RegExp(`^/(?:(?:${SECTIONS})/?|(?:${ONE})/.+)$`);

/** Desktop inside pages with the side column: every section, directory, tool, match, player, team, league, ground and umpire page. Home has its own card; legal, about, account and admin pages have none. */
export const railPath = (pathname: string): boolean => inside.test(pathname);

/** Pages with the phone strip: the same ones and Home. The blog asks for it itself (`SponsorStrip always`): on its own host its paths are `/` and `/<slug>`. */
export const stripPath = (pathname: string): boolean => pathname === "/" || inside.test(pathname);

/** Phone pages whose ad sits at the foot of the page (Shell): a match's own sub pages, an umpire and the tools. The other pages place theirs inside their content. */
export const footPath = (pathname: string): boolean => /^\/(?:(?:trends|odds|glossary|pair)\/?|umpire\/.+|fixture\/[^/]+\/[^/]+.*)$/.test(pathname);

/** The smaller cards are the sponsor's orange on Home, Fancy, Tips and team pages, and near-black elsewhere (tables of green and red numbers sit beside them there). The phone strip and the side column are always near-black. */
export const orangeAt = (pathname: string) => /^\/$|^\/(fancy|tips|team)\b/.test(pathname);

/**
 * After which rows of a phone list its ads go (0-based): after `first`, then every `every`, at most `max`, and never two without a full run of rows between them. A list shorter than `first`
 * has one at its end; an empty list has none.
 */
export function feedSpots(n: number, first: number, every: number, max = 3): number[] {
  if (n <= 0) return [];
  if (n < first) return [n - 1];
  return Array.from({ length: max }, (_, i) => first - 1 + i * every).filter((i) => i < n);
}
