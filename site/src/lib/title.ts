import { useEffect } from "react";
import { CARD_V, cardPath } from "@cricket/engine/card-path.js";
import { isPid } from "@cricket/engine/player-ref.js";
import { fixtureScoreTitle } from "@cricket/engine/live.js";
import { fullTitle, pageMeta, shareMetas } from "./seo.js";

const meta = (attr: "name" | "property", key: string, value: string) => {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) { el = document.createElement("meta"); el.setAttribute(attr, key); document.head.appendChild(el); }
  el.setAttribute("content", value);
};

const linkRel = (rel: string, href: string) => {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) { el = document.createElement("link"); el.rel = rel; document.head.appendChild(el); }
  el.href = href;
};

let share = { image: "", description: "" };
/** A page with its own share picture and description (a blog story): set while it is open, `syncMeta` reads it. */
export const useShare = (image: string, description: string) => useEffect(() => {
  share = { image, description };
  syncMeta(location.pathname);
  return () => { share = { image: "", description: "" }; };
}, [image, description]);

/** Sets the document title (one call per page render is fine). The description, canonical link and share tags follow it in `syncMeta`. */
export function setTitle(t: string) { if (typeof document !== "undefined") document.title = fullTitle(t); }
export const useTitle = (t: string) => useEffect(() => { document.title = fullTitle(t); }, [t]);

/**
 * The browser title for a fixture score page. Once a side has a total the score leads — live pages say "live score" —
 * so a tab follows the game as the live query refreshes; the standalone scorecard keeps the word scorecard.
 */
export function fixturePageTitle(fx: { a: string; b: string }, match: { status?: string; [key: string]: unknown } | null | undefined, kind: "match" | "scorecard" = "match"): string {
  const score = fixtureScoreTitle(fx, match);
  if (kind === "scorecard") return score ? `${score}${match?.status === "live" ? " live" : ""} scorecard` : `${fx.a} v ${fx.b} scorecard`;
  return score ? `${score}: ${match?.status === "live" ? "live score, " : ""}stats, props and listed lines` : `${fx.a} v ${fx.b}: stats, props and listed lines`;
}

/** Brings the description, canonical link, robots hint and Open Graph / Twitter / Discord tags in line with the current path and title. */
export function syncMeta(pathname: string, canonicalPathname = pathname) {
  if (typeof document === "undefined") return;
  const { description, noindex } = pageMeta(pathname, document.title);
  const path = canonicalPathname === "/" ? "/" : canonicalPathname.replace(/\/+$/, "");
  const url = `${location.origin}${path}`;
  const kind = /^\/(player|fixture|venue)\/([^/?#]+)/.exec(path);
  const image = share.image ? `${location.origin}${share.image}` : kind
    ? `${location.origin}${cardPath(kind[1] === "player" ? (isPid(kind[2]) ? { pid: kind[2] } : { p: kind[2] }) : kind[1] === "venue" ? { v: kind[2] } : { f: kind[2] })}`
    : `${location.origin}/og.png?v=${CARD_V}`;
  const ogUrl = kind ? `${location.origin}/share${path}` : url;
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) { link = document.createElement("link"); link.rel = "canonical"; document.head.appendChild(link); }
  link.href = url;
  meta("name", "description", share.description || description);
  meta("name", "robots", noindex ? "noindex, follow" : "index, follow, max-image-preview:large");
  for (const [attr, key, value] of shareMetas({ title: document.title, description: share.description || description, url: ogUrl, image, alt: document.title })) {
    meta(attr, key, value);
  }
  linkRel("image_src", image);
}

/** Keeps the meta tags in step with the route and with the title, which a page may set later, once its data is in. */
export function useMetaSync(pathname: string) {
  useEffect(() => {
    syncMeta(pathname);
    const el = document.head.querySelector("title");
    if (!el) return;
    const mo = new MutationObserver(() => syncMeta(pathname));
    mo.observe(el, { childList: true, characterData: true, subtree: true });
    return () => mo.disconnect();
  }, [pathname]);
}
