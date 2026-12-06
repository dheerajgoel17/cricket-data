/**
 * The trail of pages behind the one on screen, for the long-press menu on the round back button (`ui/back-history-menu.tsx`).
 * The idea is adapted from "Custom back-history menu" by Solarin Johnson (github.com/Solarin-Johnson/my-app, `components/custom-back/index.tsx`): keep a list of visited paths,
 * cut it back when a path already in it is visited again, and step back with the router once per entry. Theirs: that trail logic and the "go back n pages" jump.
 * Ours: everything else — the bounded registry, tab roots as anchors (a tab switch starts a new trail), page titles registered by `PageHeader`, the popover, `router.dismiss(n)`.
 */
import { router } from "expo-router";
import { TABS } from "@/lib/tabs";

/** Most pages kept behind the current one (the oldest fall off). */
export const MAX_TRAIL = 8;
/** Most page titles remembered (a title is only needed while its page is in the trail; this just bounds the map). */
const MAX_TITLES = 64;

const ROOTS = new Set(TABS.map((t) => t.href));
export const isTabRoot = (path: string) => ROOTS.has(path);

/** The next trail after a visit: a tab root starts over, a path already in the trail cuts it back to there, anything else is appended; at most `MAX_TRAIL + 1` paths (the current one included). */
export function nextTrail(trail: readonly string[], path: string, max = MAX_TRAIL): string[] {
  if (isTabRoot(path)) return [path];
  const at = trail.indexOf(path);
  const next = at >= 0 ? trail.slice(0, at + 1) : [...trail, path];
  return next.length > max + 1 ? next.slice(next.length - (max + 1)) : next;
}

const PAGE_NAMES: Record<string, string> = { fixture: "Match", player: "Player", team: "Team", league: "League", venue: "Ground", search: "Search", saved: "Saved lines", competitions: "Competitions", info: "Info" };

/** A title for a page that has not registered one: the tab's own name, else the kind of page (a match's `/fancy` and `/ground` sub-pages by their last word). */
export function fallbackTitle(path: string): string {
  const tab = TABS.find((t) => t.href === path);
  if (tab) return tab.label;
  const seg = path.split("/").filter(Boolean);
  if (seg.length === 3 && seg[0] === "fixture") return seg[2] === "fancy" ? "Fancy" : seg[2] === "ground" ? "Ground" : "Match";
  return PAGE_NAMES[seg[0] ?? ""] ?? "Back";
}

let trail: string[] = [];
const titles = new Map<string, string>();

/** The page on screen changed (called from the root layout on every pathname change). */
export function visit(path: string): void {
  trail = nextTrail(trail, path);
}

/** A page names itself (`PageHeader` does this with its title); the newest name wins, and the oldest names are dropped past `MAX_TITLES`. */
export function setTitle(path: string, title: string): void {
  if (!title) return;
  titles.delete(path);
  titles.set(path, title);
  if (titles.size > MAX_TITLES) titles.delete(titles.keys().next().value as string);
}

export type BackEntry = { path: string; title: string; steps: number };

/** The pages behind `current`, nearest first, each with how many pages back it is. Empty when the page on screen is not the end of the trail (not yet visited) or nothing is behind it. */
export function backEntries(current: string): BackEntry[] {
  if (trail[trail.length - 1] !== current) return [];
  const out: BackEntry[] = [];
  for (let i = trail.length - 2; i >= 0; i--) out.push({ path: trail[i], title: titles.get(trail[i]) ?? fallbackTitle(trail[i]), steps: trail.length - 1 - i });
  return out;
}

/** Back `steps` pages in one move (one page is the ordinary back). */
export function jumpBack(steps: number): void {
  if (steps <= 1) router.back();
  else router.dismiss(steps);
}

// The open menu lives here so one host at the root draws it over the whole screen (the button is deep inside a page header).
type Menu = { x: number; y: number } | null;
let menu: Menu = null;
const listeners = new Set<() => void>();
export const getMenu = (): Menu => menu;
export function subscribeMenu(l: () => void): () => void { listeners.add(l); return () => { listeners.delete(l); }; }
/** Open the menu under the button at window point (`x` left edge, `y` bottom edge), or close it with `null`. */
export function setMenu(m: Menu): void {
  menu = m;
  listeners.forEach((l) => l());
}

/** Test hook: forget everything. */
export function resetBackHistory(): void {
  trail = [];
  titles.clear();
  menu = null;
}
