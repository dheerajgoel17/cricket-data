import type { SkeletonShape } from "@/components/app/skeletons";

/**
 * Which loading shape each page / sub-surface uses. Tests assert every surface has a
 * page-shaped skeleton (not a bare spinner or a mismatched list of prop rows).
 */
export type SkeletonRoute = {
  id: string;
  page: string;
  shape: SkeletonShape;
  file: string;
};

export const SKELETON_ROUTES: readonly SkeletonRoute[] = [
  { id: "app", page: "App shell", shape: "app", file: "components/app/skeletons.tsx" },
  { id: "home/rail", page: "Home · fixture rail", shape: "rail", file: "pages/Home.tsx" },
  { id: "home/props", page: "Home · Props block", shape: "home-props", file: "components/app/hot-home.tsx" },
  { id: "props", page: "Player props / Lists", shape: "rows", file: "pages/Lists.tsx" },
  { id: "hot-props", page: "Hot props scoring", shape: "rows", file: "components/app/hot-props.tsx" },
  { id: "fixture", page: "Fixture · header + props", shape: "match", file: "pages/Fixtures.tsx" },
  { id: "fixture/props", page: "Fixture · Props", shape: "rows", file: "pages/Fixtures.tsx" },
  { id: "fixture/trends", page: "Fixture · Custom line", shape: "list", file: "pages/Fixtures.tsx" },
  { id: "fixture/fancy", page: "Fixture · Match Fancy", shape: "fancy", file: "components/app/match-fancy.tsx" },
  { id: "fixture/ground", page: "Fixture · Ground", shape: "ground", file: "components/app/fixture-ground.tsx" },
  { id: "player", page: "Player page", shape: "player", file: "pages/Player.tsx" },
  { id: "umpire", page: "Umpire page", shape: "list", file: "pages/Umpire.tsx" },
  { id: "markets/team", page: "Team / ground markets", shape: "list", file: "pages/Markets.tsx" },
  { id: "scorecard", page: "Scorecard route", shape: "scorecard", file: "components/app/skeletons.tsx" },
  { id: "leagues", page: "Leagues · tournament stats", shape: "league", file: "components/app/tournament-stats.tsx" },
] as const;

/** What a route's content looks like while it loads (`RouteSkeleton`). One map for every layer that can be loading, so they agree. */
export type RouteShape = "home" | "player" | "match" | "list" | "ground" | "league" | "rows";

export function routeShape(pathname: string): RouteShape {
  const p = String(pathname || "/").replace(/\/+$/, "") || "/";
  if (p === "/") return "home";
  if (p.startsWith("/player/")) return "player";
  if (p.startsWith("/fixture/")) return "match";
  if (/^\/venue\/[^/]+$/.test(p)) return "ground";
  if (/^\/team\/[^/]+$/.test(p) || /^\/umpire\/[^/]+$/.test(p) || p === "/teams" || p === "/players" || p === "/umpires" || p === "/pair" || p === "/odds" || p === "/glossary") return "list";
  if (p === "/leagues" || p === "/competitions" || p.startsWith("/league/")) return "league";
  return "rows"; // props, fancy, tips, and anything else
}

export const SKELETON_SHAPES: readonly SkeletonShape[] = [
  "home-props", "rows", "grid", "list", "match", "scorecard", "tape", "fancy", "rail", "app", "player", "ground", "league",
];
