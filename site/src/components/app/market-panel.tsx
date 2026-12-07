/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState, type PointerEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import { marketQuery, trailQuery } from "@/lib/queries";
import { trailPoints } from "@cricket/engine/inplay-trail.js";
import { cn } from "@/lib/utils";
import { favIndex as favIndexOf, sideSeries } from "@cricket/engine/market-series.js";
import { PillGroup } from "./pill-group";

type Pt = { t: number; y: number };
export type MoveSeries = { id: string; label: string; tone: "back" | "lay" | "low" | "high"; points: Pt[] };

const TONE: Record<MoveSeries["tone"], string> = { back: "text-primary", lay: "text-miss", low: "text-primary", high: "text-amber" };

/** Where a step line is drawn: the price holds until the next change, so it is a horizontal run then a vertical jump, and it runs on to `end` (now, or the last read). */
export function stepPath(points: Pt[], x: (t: number) => number, y: (v: number) => number, end: number) {
  if (!points.length) return "";
  let d = `M${x(points[0].t).toFixed(1)} ${y(points[0].y).toFixed(1)}`;
  for (let i = 1; i < points.length; i++) d += `H${x(points[i].t).toFixed(1)}V${y(points[i].y).toFixed(1)}`;
  return `${d}H${x(Math.max(end, points[points.length - 1].t)).toFixed(1)}`;
}

/** The price at time `t`: a step holds until the next change, so it is the last point at or before `t` (the first when `t` is before it). */
export const valueAt = (points: Pt[], t: number) => (points.filter((p) => p.t <= t).at(-1) ?? points[0]).y;
const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });

/**
 * A step graph of one or more series against time (match odds, a session or run line) in the Tips units card: caption, the figure big above the curve, the curve (no axes, dashed lines at the top and bottom of
 * the range, reveals left to right), and for two lines a Tips-style stat row. Touch or hover reads any moment: a cursor, a dot on each line, the figures and the time of that moment (the latest when not touching).
 * No smoothing and no invented point: a change is a point.
 */
export function MoveChart({ series, decimals = 2, label, title, controls }: { series: MoveSeries[]; decimals?: number; label: string; title?: string; controls?: ReactNode }) {
  const calm = useReducedMotion();
  const [at, setAt] = useState<number | null>(null);
  const all = series.flatMap((s) => s.points);
  if (!all.length) return null;
  const t0 = Math.min(...all.map((p) => p.t)), t1 = Math.max(...all.map((p) => p.t));
  const lo0 = Math.min(...all.map((p) => p.y)), hi0 = Math.max(...all.map((p) => p.y));
  const span = hi0 - lo0 || Math.max(Math.abs(hi0) * 0.04, 0.02);
  const x = (t: number) => (t1 === t0 ? 0 : ((t - t0) / (t1 - t0)) * 100);
  const y = (v: number) => 36 - ((v - lo0) / span) * 32;
  const fmt = (v: number) => v.toFixed(decimals);
  const summary = series.map((s) => `${s.label} ${fmt(s.points[0].y)} to ${fmt(s.points.at(-1)!.y)}`).join(", ");
  const when = at ?? t1, shown = (s: MoveSeries) => (at == null ? s.points.at(-1)!.y : valueAt(s.points, at));
  const read = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width) setAt(t0 + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (t1 - t0));
  };
  return (
    <figure className="flex flex-col overflow-hidden rounded-2xl bg-card ring-1 ring-hairline" aria-label={label}>
      {controls ? <div className="pt-inset">{controls}</div> : null}
      <header className="flex flex-col gap-hair px-inset pt-inset">
        <div className="flex items-baseline justify-between gap-snug">
          <p className="label-cap truncate text-caption font-copy text-muted-foreground">{title}</p>
          <p className="shrink-0 text-caption tabular-nums text-muted-foreground">{at == null ? `Now · ${clock(t1)}` : clock(when)}</p>
        </div>
        {series.length === 1 ? <p className={cn("num-cond text-display font-emphasis", TONE[series[0].tone])}>{fmt(shown(series[0]))}</p> : null}
      </header>
      <div className="relative mx-inset mt-snug touch-pan-y select-none" onPointerMove={read} onPointerDown={read} onPointerLeave={() => setAt(null)} onPointerUp={(e) => e.pointerType !== "mouse" && setAt(null)} onPointerCancel={() => setAt(null)}>
        <motion.svg key={`${all.length}:${t1}:${series.map((s) => s.id).join()}`} viewBox="0 0 100 40" preserveAspectRatio="none" className="h-24 w-full" role="img" aria-label={`${label}: ${summary}`}
          initial={calm ? false : { clipPath: "inset(0 100% 0 0)" }} animate={{ clipPath: "inset(0 0% 0 0)" }} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}>
          {[lo0, hi0].map((v, i) => <line key={i} x1="0" x2="100" y1={y(v)} y2={y(v)} stroke="currentColor" strokeOpacity="0.3" strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />)}
          {series.map((s) => (
            <g key={s.id} className={TONE[s.tone]}>
              <path d={stepPath(s.points, x, y, t1)} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            </g>
          ))}
        </motion.svg>
        {at != null ? (
          <div aria-hidden className="pointer-events-none absolute inset-y-0" style={{ left: `${x(at)}%` }}>
            <span className="absolute inset-y-0 -ml-px w-px bg-foreground/40" />
            {series.map((s) => <span key={s.id} className={cn("absolute -ml-1 -mt-1 size-2 rounded-full bg-current", TONE[s.tone])} style={{ top: `${(y(valueAt(s.points, at)) / 40) * 100}%` }} />)}
          </div>
        ) : null}
      </div>
      <div className="h-2" aria-hidden />
      {series.length > 1 ? (
        <dl className="grid divide-x divide-hairline border-t border-hairline py-snug" style={{ gridTemplateColumns: `repeat(${series.length}, minmax(0, 1fr))` }}>
          {series.map((s) => (
            <div key={s.id} className="flex min-w-0 flex-col gap-hair px-inset">
              <dt className="label-cap truncate text-caption font-copy text-muted-foreground">{s.label}</dt>
              <dd className={cn("num-cond text-metric font-emphasis", TONE[s.tone])}>{fmt(shown(s))}</dd>
            </div>
          ))}
        </dl>
      ) : null}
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
 * The match odds as a step graph of back odds with a switch: side A, side B or both. The source gives one side's pair (the favourite's); the other side's back is worked out from the favourite's lay
 * (turned over, `sideSeries`). When the favourite cannot be told from the two sides the graph is the favourite's back, as read.
 */
export function OddsGraph({ points, teams, fallback }: { points: any[]; teams: any[]; fallback: [string, string] }) {
  const sides = useMemo(() => sideSeries(points, teams), [points, teams]);
  const names: [string, string] = [teams[0]?.abbr || teams[0]?.name || fallback[0], teams[1]?.abbr || teams[1]?.name || fallback[1]];
  const [pick, setPick] = useState("");
  if (!sides) return <MoveChart title="Back odds" label="Match odds movement" series={[{ id: "back", label: "Back", tone: "back", points: points.map((p) => ({ t: p.t, y: p.back })) }]} />;
  const tabs: [string, string][] = [["a", names[0]], ["b", names[1]], ["both", "Both"]];
  const lastFav = [...points].reverse().map((p) => p.fav).find(Boolean);
  const home = favIndexOf(lastFav, teams) === 1 ? "b" : "a";
  const view = tabs.some(([id]) => id === pick) ? pick : home;
  const back = (k: "a" | "b", i: number, tone: MoveSeries["tone"]): MoveSeries => ({ id: `${k}-back`, label: names[i], tone, points: sides[k].map((p: any) => ({ t: p.t, y: p.back })) });
  const series: MoveSeries[] = view === "both" ? [back("a", 0, "back"), back("b", 1, "high")] : [view === "a" ? back("a", 0, "back") : back("b", 1, "back")];
  return (
    <MoveChart series={series} title={view === "both" ? "Back odds" : `${series[0].label} · back odds`} label={`Match odds movement, ${view === "both" ? "both sides back" : `${series[0].label} back`}`}
      controls={<PillGroup chips className="px-inset" label="Side" items={tabs} value={view} onChange={setPick} layoutId="market-odds-side" />} />
  );
}

const group = (g: any, tone: [MoveSeries["tone"], MoveSeries["tone"]]): MoveSeries[] => {
  const low = g.points.map((p: any) => ({ t: p.t, y: Math.min(...[p.a, p.b].filter((v) => v != null)) })), high = g.points.map((p: any) => ({ t: p.t, y: Math.max(...[p.a, p.b].filter((v) => v != null)) }));
  return [{ id: "low", label: "Lay", tone: tone[0], points: low }, { id: "high", label: "Back", tone: tone[1], points: high }];
};

export type TrailPick = { id?: string; player?: string; stat?: string };

/** One in-play market's line since it first appeared (`/api/trail`), held up to now while the match is on. Nothing when it has no history. */
export function LineTrail({ a, b, start, live, pick, title = "In-play line", className }: { a: string; b: string; start: string; live: boolean; pick: TrailPick; title?: string; className?: string }) {
  const q = useQuery(trailQuery(a, b, start, live));
  const points: Pt[] = trailPoints(q.data, pick);
  if (!points.length) return null;
  const last = points[points.length - 1];
  const held = live && q.dataUpdatedAt > last.t ? [...points, { t: q.dataUpdatedAt, y: last.y }] : points;
  return <div className={className}><MoveChart series={[{ id: "line", label: "Line", tone: "back", points: held }]} decimals={1} title={title} label={`${title} movement`} /></div>;
}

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
  const lines = useMemo(() => {
    const named = (list: any[], id: string, name: string) => (list || []).map((g: any) => ({ id: `${id}${g.inn}-${g.overs}`, name: `${name} ${g.overs} ov${g.inn > 1 ? ` · inn ${g.inn}` : ""}`, g }));
    return [...named(data?.session, "s", "Session"), ...named(data?.lambi, "l", "Run line")];
  }, [data]);
  const [pick, setPick] = useState("");
  const chosen = lines.find((l) => l.id === pick) || lines[0];
  const hasOdds = (data?.match || []).length > 0;
  const now = match?.markets || null;
  if (!hasOdds && !lines.length && !now) return null;
  return (
    <section aria-label="Match odds and line movement" className="flex flex-col border-t border-hairline bg-card">
      <OddsStrip markets={now} />
      {hasOdds ? <div className="border-t border-hairline px-gutter py-snug"><OddsGraph points={data.match} teams={match?.teams || []} fallback={[a, b]} /></div> : null}
      {chosen ? (
        <div className="border-t border-hairline px-gutter py-snug">
          <MoveChart series={group(chosen.g, ["low", "high"])} decimals={0} title={chosen.name} label={`${chosen.name} movement`}
            controls={lines.length > 1 ? <PillGroup chips className="px-inset" label="Line" items={lines.map((l) => [l.id, l.name] as [string, string])} value={chosen.id} onChange={setPick} layoutId="market-lines" /> : undefined} />
        </div>
      ) : null}
    </section>
  );
}
