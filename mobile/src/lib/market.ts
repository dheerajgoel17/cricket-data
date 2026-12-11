/* eslint-disable @typescript-eslint/no-explicit-any */
import { favIndex, favRun, selectionBoard, selectionRun, sideSeries } from "@cricket/engine/market-series.js";
import { isMultiDay } from "@cricket/engine/util.js";

export type Pt = { t: number; y: number };
export type Tone = "back" | "lay" | "low" | "high";
export type Series = { id: string; label: string; tone: Tone; points: Pt[] };

/** The price at time `t`: a step holds until the next change, so it is the last point at or before `t` (the first when `t` is before it). */
export const valueAt = (points: Pt[], t: number) => (points.filter((p) => p.t <= t).at(-1) ?? points[0]).y;

/** The index of the point a finger at `frac` (0..1) of the width is on, over the time range [t0, t1]. */
export const timeAt = (frac: number, t0: number, t1: number) => t0 + Math.min(1, Math.max(0, frac)) * (t1 - t0);

/** A step line: the price holds until the next change (a horizontal run, then a vertical jump) and runs on to `end`. Same shape as the site's `stepPath`. */
export function stepPath(points: Pt[], x: (t: number) => number, y: (v: number) => number, end: number) {
  if (!points.length) return "";
  let d = `M${x(points[0].t).toFixed(1)} ${y(points[0].y).toFixed(1)}`;
  for (let i = 1; i < points.length; i++) d += `H${x(points[i].t).toFixed(1)}V${y(points[i].y).toFixed(1)}`;
  return `${d}H${x(Math.max(end, points[points.length - 1].t)).toFixed(1)}`;
}

/** A session / run line is two figures: the lower is the lay (no), the higher the back (yes). Shown lay first, then back. */
export const pair = (p?: { a?: string; b?: string } | null) => (p && (p.a || p.b) ? [p.a, p.b].filter(Boolean).sort((x, y) => (parseFloat(x as string) || 0) - (parseFloat(y as string) || 0)).join(" – ") : "");

/** The lay (lower) and back (higher) of a session / run line group as two step series. */
export function lineSeries(g: { points: any[] }, tone: [Tone, Tone] = ["low", "high"]): Series[] {
  const figs = (p: any) => [p.a, p.b].filter((v) => v != null);
  const pts = g.points.filter((p) => figs(p).length);
  return [
    { id: "low", label: "Lay", tone: tone[0], points: pts.map((p) => ({ t: p.t, y: Math.min(...figs(p)) })) },
    { id: "high", label: "Back", tone: tone[1], points: pts.map((p) => ({ t: p.t, y: Math.max(...figs(p)) })) },
  ];
}

/** The match-odds views: side a, side b or both, from the favourite's back (the other side worked out by `sideSeries`). Null when the favourite cannot be told from the sides: then one series, the favourite's back as read. A match that can be drawn (`fmt` Test / FC) is never two-way: with a live or saved `match3` board, home / Draw / away use their quoted prices; otherwise the current favourite alone. */
export function oddsViews(points: any[], teams: any[], fallback: [string, string], fmt?: string, match3?: any[] | null) {
  const three = selectionBoard(points, match3);
  const sides = three ? null : sideSeries(points, teams, fmt);
  const names: [string, string] = [teams[0]?.abbr || teams[0]?.name || fallback[0], teams[1]?.abbr || teams[1]?.name || fallback[1]];
  if (three) {
    const labels = [three[0].abbr || names[0], three[1].abbr || "DRAW", three[2].abbr || names[1]];
    const boardTeams = [three[0], three[2]];
    const selectionTeams = boardTeams.every((team) => team.name || team.abbr) ? boardTeams : teams;
    const lastFav = [...points].reverse().map((p) => p.fav).find(Boolean);
    const home = /^draw$/i.test(String(lastFav || "").trim()) ? "draw" : favIndex(lastFav, selectionTeams) === 1 ? "away" : "home";
    const tNow = Math.max(Date.now(), ...(points || []).map((p: any) => p.t || 0));
    const viewOf = (id: "home" | "draw" | "away", sel: 0 | 1 | "draw", i: number): Series[] => {
      const run = selectionRun(points, selectionTeams, sel);
      const live = match3?.find((lane) => lane.id === id)?.back;
      const pts = run.map((p: { t: number; back: number }) => ({ t: p.t, y: p.back }));
      if (live != null && (pts.length === 0 || pts.at(-1)!.y !== live)) pts.push({ t: tNow, y: live });
      return [{ id: "back", label: labels[i], tone: "back", points: pts }];
    };
    return {
      names, home, title: "", switchable: true, tabs: [["home", labels[0]], ["draw", labels[1]], ["away", labels[2]]] as [string, string][],
      views: { home: viewOf("home", 0, 0), draw: viewOf("draw", "draw", 1), away: viewOf("away", 1, 2) } as Record<string, Series[]>,
    };
  }
  if (!sides && isMultiDay(fmt)) {
    const run = favRun(points, teams), who = run.name || "Favourite";
    return { names, home: "a", title: `${who} · back odds`, switchable: false, views: { a: [{ id: "back", label: who, tone: "back" as Tone, points: run.points.map((p: any) => ({ t: p.t, y: p.back })) }] } as Record<string, Series[]> };
  }
  if (!sides) return { names, home: "a", views: { a: [{ id: "back", label: "Back", tone: "back" as Tone, points: points.map((p) => ({ t: p.t, y: p.back })) }] } as Record<string, Series[]>, switchable: false };
  const back = (k: "a" | "b", i: number, tone: Tone): Series => ({ id: `${k}-back`, label: names[i], tone, points: sides[k].map((p: any) => ({ t: p.t, y: p.back })) });
  const lastFav = [...points].reverse().map((p) => p.fav).find(Boolean);
  return { names, home: favIndex(lastFav, teams) === 1 ? "b" : "a", switchable: true, views: { a: [back("a", 0, "back")], b: [back("b", 1, "back")], both: [back("a", 0, "back"), back("b", 1, "high")] } as Record<string, Series[]> };
}
