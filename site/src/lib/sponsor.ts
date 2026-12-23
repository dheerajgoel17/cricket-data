import type { Geo } from "@/lib/useCountry";

/** The one direct sponsor. Its words follow the offer on its own welcome screen: credits, not cash. */
export const SPONSOR = {
  id: "tiprun",
  href: "https://app.tiprun.fun?ref=dc3d08c5f47a",
  terms: "https://tiprun.gitbook.io/tiprun/legal/terms-of-use",
} as const;

/** Where the sponsor's own terms (section 2, read 2026-12-23) do not let people use it: the US and its territories, UK, France and its overseas departments, Singapore, Poland, Thailand, Australia, Belgium, Taiwan, Netherlands. */
const BARRED = new Set(["US", "PR", "GU", "VI", "AS", "MP", "UM", "GB", "FR", "GP", "MQ", "GF", "RE", "YT", "SG", "PL", "TH", "AU", "BE", "TW", "NL"]);

/** Shown only where the viewer can sign up. An unknown place shows nothing; Canada needs a known region, because Ontario is barred. */
export function sponsorAllowed({ country, region }: Geo): boolean {
  if (!/^[A-Z]{2}$/.test(country) || country === "XX" || BARRED.has(country)) return false; // XX = the edge could not tell; T1 (Tor) fails the pattern
  if (country === "CA") return !!region && region !== "ON";
  return true;
}

/** Pages with the phone strip: the five tabs, a match and a player. Never the legal, account or admin pages. */
export const stripPath = (pathname: string): boolean => /^\/(?:(?:props|fancy|tips|leagues)\/?|(?:fixture|player)\/.+)?$/.test(pathname);

/** Desktop inside pages with the side column. Home has its own card; legal, account and admin pages have none. */
export const railPath = (pathname: string): boolean => /^\/(?:(?:props|fancy|tips|leagues)\/?|(?:fixture|player|team|league|venue)\/.+)$/.test(pathname);

/** The smaller cards are the sponsor's orange on Home, Fancy, Tips and team pages, and near-black elsewhere (tables of green and red numbers sit beside them there). The phone strip and the side column are always near-black. */
export const orangeAt = (pathname: string) => /^\/$|^\/(fancy|tips|team)\b/.test(pathname);
