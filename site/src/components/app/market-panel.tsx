/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import { marketQuery } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { favIndex as favIndexOf, sideSeries } from "@cricket/engine/market-series.js";
import { PillGroup } from "./pill-group";
import { PillTabs } from "./pill-tabs";

type Pt = { t: number; y: number };
export type MoveSeries = { id: string; label: string; tone: "back" | "lay" | "low" | "high"; points: Pt[] };

const TONE: Record<MoveSeries["tone"], string> = { back: "text-primary", lay: "text-miss", low: "text-primary", high: "text-amber" };
const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** Where a step line is drawn: the price holds until the next change, so it is a horizontal run then a vertical jump, and it runs on to `end` (now, or the last read). */
export function stepPath(points: Pt[], x: (t: number) => number, y: (v: number) => number, end: number) {
  if (!points.length) return "";
  let d = `M${x(points[0].t).toFixed(1)} ${y(points[0].y).toFixed(1)}`;
  for (let i = 1; i < points.length; i++) d += `H${x(points[i].t).toFixed(1)}V${y(points[i].y).toFixed(1)}`;
  return `${d}H${x(Math.max(end, points[points.length - 1].t)).toFixed(1)}`;
}

/**
 * A step graph of one or more series against time (match odds, a session or run line), drawn like the Tips page's units curve: no axes, a dashed line at each end of the range, a line that reveals left to right, the figures
 * in text above and below (never inside the stretched drawing). No smoothing and no invented point: a change is a point.
 */
export function MoveChart({ series, decimals = 2, label }: { series: MoveSeries[]; decimals?: number; label: string }) {
  const calm = useReducedMotion();
  const all = series.flatMap((s) => s.points);
  if (!all.length) return null;
  const t0 = Math.min(...all.map((p) => p.t)), t1 = Math.max(...all.map((p) => p.t));
  const lo0 = Math.min(...all.map((p) => p.y)), hi0 = Math.max(...all.map((p) => p.y));
  const span = hi0 - lo0 || Math.max(Math.abs(hi0) * 0.04, 0.02);
  const x = (t: number) => (t1 === t0 ? 0 : ((t - t0) / (t1 - t0)) * 100);
  const y = (v: number) => 36 - ((v - lo0) / span) * 32;
  const fmt = (v: number) => v.toFixed(decimals);
  const summary = series.map((s) => `${s.label} ${fmt(s.points[0].y)} to ${fmt(s.points.at(-1)!.y)}`).join(", ");
  return (
    <figure className="flex flex-col gap-tight" aria-label={label}>
      <motion.svg key={`${all.length}:${t1}:${series.map((s) => s.id).join()}`} viewBox="0 0 100 40" preserveAspectRatio="none" className="h-28 w-full" role="img" aria-label={`${label}: ${summary}`}
        initial={calm ? false : { clipPath: "inset(0 100% 0 0)" }} animate={{ clipPath: "inset(0 0% 0 0)" }} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}>
        {[lo0, hi0].map((v, i) => <line key={i} x1="0" x2="100" y1={y(v)} y2={y(v)} stroke="currentColor" strokeOpacity="0.3" strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />)}
        {series.map((s) => (
          <g key={s.id} className={TONE[s.tone]}>
            <path d={stepPath(s.points, x, y, t1)} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </g>
        ))}
      </motion.svg>
      <div className="flex justify-between text-caption text-muted-foreground tabular-nums"><span>{clock(t0)} · {fmt(lo0)}–{fmt(hi0)}</span><span>{clock(t1)}</span></div>
      <figcaption className="flex flex-wrap items-center gap-x-snug gap-y-hair text-footnote text-muted-foreground">
        {series.map((s) => <span key={s.id} className="inline-flex items-center gap-tight"><span aria-hidden className={cn("h-0.5 w-3 rounded-full bg-current", TONE[s.tone])} />{s.label} <span className={cn("num-cond font-emphasis", TONE[s.tone])}>{fmt(s.points.at(-1)!.y)}</span></span>)}
      </figcaption>
    </figure>
  );
}

/** A session / run line is two figures: the lower is the lay (no), the higher the back (yes). Shown lay first, then back; equal figures keep that order. */
const pair = (p?: { a?: string; b?: string } | null) => (p && (p.a || p.b) ? [p.a, p.b].filter(Boolean).sort((x, y) => (parseFloat(x as string) || 0) - (parseFloat(y as string) || 0)).join(" – ") : "");

/** What is on offer now, as the source writes it: the favourite's back and lay, and the session / run line with the overs it is for. Raw figures; nothing is worked out. */
export function OddsStrip({ markets, className }: { markets: any; className?: string }) {
  if (!markets) return null;
  const m = markets.match, session = pair(markets.session), lambi = pair(markets.lambi);
  const cell = (k: string, v: string) => (
    <div className="flex min-w-0 flex-col items-start gap-hair"><span className="label-cap text-caption text-muted-foreground">{k}</span><span className="font-condensed text-title font-emphasis leading-none tabular-nums">{v}</span></div>
  );
  return (
    <div className={cn("flex flex-wrap items-end gap-x-stack gap-y-snug px-gutter py-snug", className)} aria-label="Match odds and lines on offer">
      {m ? <>
        {cell(`${markets.fav?.abbr || markets.fav?.name || "Fav"} back`, m.back != null ? m.back.toFixed(2) : m.back_raw)}
        {cell("Lay", m.lay != null ? m.lay.toFixed(2) : m.lay_raw)}
      </> : null}
      {session ? cell(`Session${markets.session_overs ? ` · ${markets.session_overs} ov` : ""}`, session) : null}
      {lambi ? cell(`Run line${markets.lambi_overs ? ` · ${markets.lambi_overs} ov` : ""}`, lambi) : null}
    </div>
  );
}

/**
 * The match odds as a step graph with a switch: each side's own back and lay, or both sides' back. The source gives one side's pair (the favourite's); the other side's figures are worked out from it
 * (lay of one is back of the other turned over, `sideSeries`), and the note under the graph says so. When the favourite cannot be told from the two sides the graph is the favourite's pair, as read.
 */
export function OddsGraph({ points, teams, fallback }: { points: any[]; teams: any[]; fallback: [string, string] }) {
  const sides = useMemo(() => sideSeries(points, teams), [points, teams]);
  const names: [string, string] = [teams[0]?.abbr || teams[0]?.name || fallback[0], teams[1]?.abbr || teams[1]?.name || fallback[1]];
  const [pick, setPick] = useState("");
  if (!sides) {
    return <MoveChart label="Match odds movement" series={[{ id: "back", label: "Back", tone: "back", points: points.map((p) => ({ t: p.t, y: p.back })) }, { id: "lay", label: "Lay", tone: "lay", points: points.map((p) => ({ t: p.t, y: p.lay })) }]} />;
  }
  const tabs: [string, string][] = [["a", names[0]], ["b", names[1]], ["both", "Both"]];
  const lastFav = [...points].reverse().map((p) => p.fav).find(Boolean);
  const home = favIndexOf(lastFav, teams) === 1 ? "b" : "a";
  const view = tabs.some(([id]) => id === pick) ? pick : home;
  const side = (k: "a" | "b", i: number): MoveSeries[] => [
    { id: `${k}-back`, label: `${names[i]} back`, tone: "back", points: sides[k].map((p: any) => ({ t: p.t, y: p.back })) },
    { id: `${k}-lay`, label: `${names[i]} lay`, tone: "lay", points: sides[k].map((p: any) => ({ t: p.t, y: p.lay })) },
  ];
  const series: MoveSeries[] = view === "both"
    ? [{ id: "a-back", label: `${names[0]} back`, tone: "back", points: sides.a.map((p: any) => ({ t: p.t, y: p.back })) }, { id: "b-back", label: `${names[1]} back`, tone: "high", points: sides.b.map((p: any) => ({ t: p.t, y: p.back })) }]
    : side(view as "a" | "b", view === "a" ? 0 : 1);
  return (
    <div className="flex flex-col gap-snug">
      <PillGroup chips label="Side" items={tabs} value={view} onChange={setPick} layoutId="market-odds-side" />
      <MoveChart series={series} label={`Match odds movement, ${view === "both" ? "both sides back" : `${names[view === "a" ? 0 : 1]} back and lay`}`} />
      <p className="text-footnote text-muted-foreground">The source prices one side; the other side is worked out from it (its back is the first side's lay turned over, its lay the first side's back).</p>
    </div>
  );
}

const group = (g: any, tone: [MoveSeries["tone"], MoveSeries["tone"]]): MoveSeries[] => {
  const low = g.points.map((p: any) => ({ t: p.t, y: Math.min(...[p.a, p.b].filter((v) => v != null)) })), high = g.points.map((p: any) => ({ t: p.t, y: Math.max(...[p.a, p.b].filter((v) => v != null)) }));
  return [{ id: "low", label: "Lay", tone: tone[0], points: low }, { id: "high", label: "Back", tone: tone[1], points: high }];
};

/**
 * Below the scoreboard on the fixture page: what is on offer now and two separate graphs, match odds and line movement (each session / run line by its overs). The prices are the live source's own,
 * logged when they change (`market_log`); a read at a time shows what was on offer then. Nothing when the match has no logged prices.
 */
export function MarketPanel({ fx, match }: { fx: any; match: any }) {
  const sides = (match?.teams || []).map((t: any) => t.name).filter(Boolean);
  const [a, b] = sides.length === 2 ? sides : [fx?.a || "", fx?.b || ""];
  const start = match?.start || fx?.start || "";
  const live = match?.status === "live";
  const q = useQuery(marketQuery(a, b, start, live));
  const data = q.data;
  const lines = useMemo(() => [...(data?.session || []).map((g: any) => ({ id: `s${g.overs}`, name: `Session ${g.overs} ov`, g })), ...(data?.lambi || []).map((g: any) => ({ id: `l${g.overs}`, name: `Run line ${g.overs} ov`, g }))], [data]);
  const [pick, setPick] = useState("");
  const chosen = lines.find((l) => l.id === pick) || lines[0];
  const hasOdds = (data?.match || []).length > 0;
  const now = match?.markets || null;
  if (!hasOdds && !lines.length && !now) return null;
  const favs = [...new Set((data?.match || []).map((p: any) => p.fav).filter(Boolean))] as string[];
  return (
    <section aria-label="Match odds and line movement" className="flex flex-col border-t border-hairline bg-card">
      <OddsStrip markets={now} />
      {hasOdds ? (
        <div className="flex flex-col gap-snug border-t border-hairline px-gutter py-snug">
          <div className="flex items-baseline justify-between gap-snug"><h3 className="label-cap text-callout font-emphasis">Match odds</h3><span className="text-footnote text-muted-foreground">{favs.length > 1 ? `Favourite changed: ${favs.join(" → ")}` : favs[0] || ""}</span></div>
          <OddsGraph points={data.match} teams={match?.teams || []} fallback={[a, b]} />
        </div>
      ) : null}
      {chosen ? (
        <div className="flex flex-col gap-snug border-t border-hairline px-gutter py-snug">
          <h3 className="label-cap text-callout font-emphasis">Line movement</h3>
          {lines.length > 1 ? <PillTabs tabs={lines.map((l) => [l.id, l.name] as [string, string])} value={chosen.id} onChange={setPick} layoutId="market-lines" scrollable /> : <span className="text-footnote text-muted-foreground">{chosen.name}</span>}
          <MoveChart series={group(chosen.g, ["low", "high"])} decimals={0} label={`${chosen.name} movement`} />
        </div>
      ) : null}
    </section>
  );
}
