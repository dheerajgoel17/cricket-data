/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChartBarIcon, ChevronDownIcon, TableCellsIcon } from "@heroicons/react/24/outline";
import { marketQuery, trailQuery } from "@/lib/queries";
import { trailPoints } from "@cricket/engine/inplay-trail.js";
import { cn } from "@/lib/utils";
import { favIndex as favIndexOf, favRun, fmtOdds, selectionBoard, selectionRun, offeredNow, sessionShown, sideSeries, withNow } from "@cricket/engine/market-series.js";
import { isMultiDay } from "@cricket/engine/util.js";
import { heldAt } from "@cricket/engine/smooth-line.js";
import { Badge } from "@/components/ui/badge";
import { LinePlot } from "./line-plot";
import { PillGroup } from "./pill-group";

type Pt = { t: number; y: number };
export type MoveSeries = { id: string; label: string; tone: "back" | "lay" | "low" | "high"; points: Pt[] };

const TONE: Record<MoveSeries["tone"], string> = { back: "text-primary", lay: "text-miss", low: "text-primary", high: "text-amber" };

const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });

/** Odds and line movement: caption and figure above an edge-to-edge `LinePlot` (full bleed of the MarketPanel section, not an inset card). For two lines a stat row. */
export function MoveChart({ series, decimals = 2, label, title, controls }: { series: MoveSeries[]; decimals?: number; label: string; title?: string; controls?: ReactNode }) {
  const [at, setAt] = useState<number | null>(null);
  const all = series.flatMap((s) => s.points);
  if (!all.length) return null;
  const lo = Math.min(...all.map((p) => p.y)), hi = Math.max(...all.map((p) => p.y)), t1 = Math.max(...all.map((p) => p.t));
  const mean = all.reduce((s, p) => s + p.y, 0) / all.length;
  const fmt = (v: number) => v.toFixed(decimals);
  const summary = series.map((s) => `${s.label} ${fmt(s.points[0].y)} to ${fmt(s.points.at(-1)!.y)}`).join(", ");
  const shown = (s: MoveSeries) => (at == null ? s.points.at(-1)!.y : heldAt(s.points, at));
  const rails = lo === hi
    ? [{ v: lo, label: fmt(lo) }]
    : [{ v: hi, label: fmt(hi) }, { v: mean, label: fmt(mean) }, { v: lo, label: fmt(lo) }];
  return (
    <figure className="flex flex-col" aria-label={label}>
      {controls ? <div className="px-gutter pt-snug">{controls}</div> : null}
      <header className="flex flex-col gap-hair px-gutter pt-snug">
        <div className="flex items-baseline justify-between gap-snug">
          <p className="label-cap truncate text-caption font-copy text-muted-foreground">{title}</p>
          <p className="shrink-0 text-caption tabular-nums text-muted-foreground">{at == null ? `Now · ${clock(t1)}` : clock(at)}</p>
        </div>
        {series.length === 1 ? <p className={cn("num-cond text-display font-emphasis", TONE[series[0].tone])}>{fmt(shown(series[0]))}</p> : null}
      </header>
      <LinePlot className="mt-snug w-full" series={series.map((s) => ({ id: s.id, className: TONE[s.tone], points: s.points }))} rails={rails} at={at} onAt={setAt} label={`${label}: ${summary}`} />
      <div className="h-2" aria-hidden />
      {series.length > 1 ? (
        <dl className="grid divide-x divide-hairline border-t border-hairline py-snug" style={{ gridTemplateColumns: `repeat(${series.length}, minmax(0, 1fr))` }}>
          {series.map((s) => (
            <div key={s.id} className="flex min-w-0 flex-col gap-hair px-gutter">
              <dt className="label-cap truncate text-caption font-copy text-muted-foreground">{s.label}</dt>
              <dd className={cn("num-cond text-metric font-emphasis", TONE[s.tone])}>{fmt(shown(s))}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </figure>
  );
}

/** A session / run line: priced as lower = lay (no), higher = back (yes); both ≤ 0 is suspended (still on the board until `sessionShown` ages it off). */
type LineOffer = { suspended: true } | { suspended?: false; back: string; lay: string };
const linePair = (p?: { a?: string; b?: string } | null): LineOffer | null => {
  if (!p || !(p.a || p.b)) return null;
  if (![p.a, p.b].some((v) => Number(v) > 0)) return { suspended: true };
  const figs = [p.a, p.b].filter(Boolean).sort((x, y) => (parseFloat(x as string) || 0) - (parseFloat(y as string) || 0)) as string[];
  return { back: figs[figs.length - 1], lay: figs[0] };
};

/** What is on offer now, as the source writes it: the favourite's back and lay (2-way), or home / Draw / away back and lay (`match3`, Test/FC), plus the session / run line with the overs it is for. Raw figures; nothing is worked out. */
export function OddsStrip({ markets, className }: { markets: any; className?: string }) {
  if (!markets) return null;
  const m3 = Array.isArray(markets.match3) && markets.match3.length === 3 ? markets.match3 : null;
  const m = markets.match, session = linePair(markets.session), lambi = linePair(markets.lambi);
  const odds = (v: number | null | undefined, raw: string | undefined) => (v != null ? fmtOdds(v) : raw || "–");
  const blTiles = (back: string, lay: string) => (
    <div className="grid w-full grid-cols-2 gap-hair">
      <div className="flex min-w-0 flex-col items-center gap-hair rounded-sm bg-primary/10 px-hair py-tight">
        <span className="label-cap text-caption text-muted-foreground">Back</span>
        <span className="font-condensed text-title font-emphasis leading-none tabular-nums text-primary">{back}</span>
      </div>
      <div className="flex min-w-0 flex-col items-center gap-hair rounded-sm bg-miss/10 px-hair py-tight">
        <span className="label-cap text-caption text-muted-foreground">Lay</span>
        <span className="font-condensed text-title font-emphasis leading-none tabular-nums text-miss">{lay}</span>
      </div>
    </div>
  );
  /** Same footprint as Back/Lay tiles: one amber wash with the pending status badge. */
  const suspendedPanel = (
    <div className="flex w-full items-center justify-center rounded-sm bg-amber/10 px-hair py-3" aria-label="Suspended">
      <Badge variant="pending">Suspended</Badge>
    </div>
  );
  const lineCol = (k: string, offer: LineOffer) => (
    <div key={k} className="flex min-w-0 flex-1 flex-col items-center gap-tight px-snug" role="listitem">
      <span className="label-cap text-caption text-muted-foreground">{k}</span>
      {offer.suspended ? suspendedPanel : blTiles(offer.back, offer.lay)}
    </div>
  );
  const extras = [
    ...(session ? [lineCol(`Session${markets.session_overs ? ` · ${markets.session_overs} ov` : ""}`, session)] : []),
    ...(lambi ? [lineCol(`Run line${markets.lambi_overs ? ` · ${markets.lambi_overs} ov` : ""}`, lambi)] : []),
  ];
  if (!m3 && !m && !extras.length) return null;
  if (m3) {
    return (
      <div className={cn("flex flex-col gap-tight px-gutter py-tight", className)} aria-label="Match odds and lines on offer">
        <div className="grid grid-cols-3 divide-x divide-hairline" role="list">
          {m3.map((r: any) => (
            <div key={r.id} className="flex min-w-0 flex-col items-center gap-tight px-snug first:pl-0 last:pr-0" role="listitem">
              <span className="label-cap text-caption text-muted-foreground">{r.abbr || r.name}</span>
              {blTiles(odds(r.back, r.back_raw), odds(r.lay, r.lay_raw))}
            </div>
          ))}
        </div>
        {extras.length ? <div className="flex divide-x divide-hairline border-t border-hairline pt-tight" role="list">{extras}</div> : null}
      </div>
    );
  }
  return (
    <div className={cn("flex flex-col gap-tight px-gutter py-tight", className)} aria-label="Match odds and lines on offer">
      <div className="flex divide-x divide-hairline" role="list">
        {m ? (
          <div className="flex min-w-0 flex-[1.2] flex-col items-center gap-tight px-snug first:pl-0" role="listitem">
            <span className="label-cap text-caption text-muted-foreground">{markets.fav?.abbr || markets.fav?.name || "Fav"}</span>
            {blTiles(odds(m.back, m.back_raw), odds(m.lay, m.lay_raw))}
          </div>
        ) : null}
        {extras}
      </div>
    </div>
  );
}

/**
 * The match odds as a step graph of back odds with a switch: side A, side B or both. The source gives one side's pair (the favourite's); the other side's back is worked out from the favourite's lay
 * (turned over, `sideSeries`). When the favourite cannot be told from the two sides the graph is the favourite's back as read. A Test or first-class match can be drawn, so
 * nothing is worked out there: the home / Draw / away controls use the quoted price for each lane when a live or saved board exists.
 */
export function OddsGraph({ points, teams, fallback, fmt, match3 }: { points: any[]; teams: any[]; fallback: [string, string]; fmt?: string; match3?: any[] | null }) {
  const three = useMemo(() => selectionBoard(points, match3), [points, match3]);
  const sides = useMemo(() => three ? null : sideSeries(points, teams, fmt), [points, teams, fmt, three]);
  const names: [string, string] = [teams[0]?.abbr || teams[0]?.name || fallback[0], teams[1]?.abbr || teams[1]?.name || fallback[1]];
  const [pick, setPick] = useState("");
  if (three) {
    const tabs: [string, string][] = [
      ["home", three[0].abbr || names[0]],
      ["draw", three[1].abbr || "DRAW"],
      ["away", three[2].abbr || names[1]],
    ];
    const boardTeams = [three[0], three[2]];
    const selectionTeams = boardTeams.every((team) => team.name || team.abbr) ? boardTeams : teams;
    const lastFav = [...points].reverse().map((p) => p.fav).find(Boolean);
    const favTab = /^draw$/i.test(String(lastFav || "").trim()) ? "draw" : favIndexOf(lastFav, selectionTeams) === 1 ? "away" : "home";
    const view = tabs.some(([id]) => id === pick) ? pick : favTab;
    const sel = view === "draw" ? "draw" as const : view === "away" ? 1 : 0;
    const run = selectionRun(points, selectionTeams, sel);
    const live = match3?.find((r: any) => r.id === view);
    const tNow = Math.max(Date.now(), run.at(-1)?.t || 0);
    const pts = [...run.map((p: { t: number; back: number }) => ({ t: p.t, y: p.back }))];
    if (live?.back != null && (pts.length === 0 || pts.at(-1)!.y !== live.back)) pts.push({ t: tNow, y: live.back });
    const label = tabs.find(([id]) => id === view)?.[1] || "Favourite";
    return (
      <MoveChart title={`${label} · back odds`} label={`Match odds movement, ${label} back`}
        series={[{ id: "back", label, tone: "back", points: pts }]}
        controls={<PillGroup chips label="Selection" items={tabs} value={view} onChange={setPick} layoutId="market-odds-3way" />} />
    );
  }
  if (!sides && isMultiDay(fmt)) {
    const run = favRun(points, teams), who = run.name || "Favourite";
    return <MoveChart title={`${who} · back odds`} label={`Match odds movement, ${who} back`} series={[{ id: "back", label: who, tone: "back", points: run.points.map((p: any) => ({ t: p.t, y: p.back })) }]} />;
  }
  if (!sides) return <MoveChart title="Back odds" label="Match odds movement" series={[{ id: "back", label: "Back", tone: "back", points: points.map((p) => ({ t: p.t, y: p.back })) }]} />;
  const tabs: [string, string][] = [["a", names[0]], ["b", names[1]], ["both", "Both"]];
  const lastFav = [...points].reverse().map((p) => p.fav).find(Boolean);
  const home = favIndexOf(lastFav, teams) === 1 ? "b" : "a";
  const view = tabs.some(([id]) => id === pick) ? pick : home;
  const back = (k: "a" | "b", i: number, tone: MoveSeries["tone"]): MoveSeries => ({ id: `${k}-back`, label: names[i], tone, points: sides[k].map((p: any) => ({ t: p.t, y: p.back })) });
  const series: MoveSeries[] = view === "both" ? [back("a", 0, "back"), back("b", 1, "high")] : [view === "a" ? back("a", 0, "back") : back("b", 1, "back")];
  return (
    <MoveChart series={series} title={view === "both" ? "Back odds" : `${series[0].label} · back odds`} label={`Match odds movement, ${view === "both" ? "both sides back" : `${series[0].label} back`}`}
      controls={<PillGroup chips label="Side" items={tabs} value={view} onChange={setPick} layoutId="market-odds-side" />} />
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

const expandBtn = "flex min-h-control min-w-0 flex-1 items-center justify-between gap-tight bg-background/60 px-gutter py-tight text-left text-callout outline-none hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

/**
 * Below the scoreboard: OddsStrip always on; Price & runs movement and Full scorecard stacked (one open at a time).
 * Prices are the live source's own; nothing when there are no prices and no scorecard.
 */
export function MarketPanel({ fx, match, scorecard }: { fx: any; match: any; /** Expanded Full scorecard body (site ScorecardBody). */ scorecard?: ReactNode }) {
  const sides = (match?.teams || []).map((t: any) => t.name).filter(Boolean);
  const [a, b] = sides.length === 2 ? sides : [fx?.a || "", fx?.b || ""];
  const start = match?.start || fx?.start || "";
  const live = match?.status === "live";
  const [open, setOpen] = useState<"" | "movement" | "scorecard">("");
  const q = useQuery(marketQuery(a, b, start, live, match?.id || "", open === "movement"));
  const offered = useRef<any>(null);
  offered.current = offeredNow(offered.current, match?.markets);
  const data = useMemo(() => withNow(q.data, match, q.dataUpdatedAt), [q.data, q.dataUpdatedAt, match]);
  const lines = useMemo(() => {
    const named = (list: any[], id: string, name: string) => (list || []).map((g: any) => ({ id: `${id}${g.inn}-${g.overs}`, name: `${name} ${g.overs} ov${g.inn > 1 ? ` · inn ${g.inn}` : ""}`, g }));
    return [...named(data?.session, "s", "Session"), ...named(data?.lambi, "l", "Run line")];
  }, [data]);
  const [pick, setPick] = useState("");
  const chosen = lines.find((l) => l.id === pick) || lines[0];
  const hasOdds = (data?.match || []).length > 0;
  const now = sessionShown(match?.markets || null, q.data?.session, undefined, undefined, offered.current); // the stored groups, not `data`: that holds a line up to now, which would never let a suspended one age
  const graphs = hasOdds || !!chosen;
  const hasCard = !!scorecard;
  if (!graphs && !now && !hasCard) return null;
  const toggle = (id: "movement" | "scorecard") => {
    if (id === "movement" && open !== id && (live || !q.data)) void q.refetch();
    setOpen(open === id ? "" : id);
  };
  return (
    <section aria-label="Match odds and line movement" className="flex flex-col border-t border-hairline bg-card">
      <OddsStrip markets={now} />
      {graphs || hasCard ? (
        <div className="flex min-w-0 flex-col border-t border-hairline">
          {graphs ? (
            <>
              <button type="button" aria-expanded={open === "movement"} onClick={() => toggle("movement")} className={cn(expandBtn, "w-full")}>
                <span className="flex min-w-0 items-center gap-tight">
                  <ChartBarIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="truncate">{open === "movement" ? "Hide price & runs movement" : "Price & runs movement"}</span>
                  <Badge variant="secondary">Beta</Badge>
                </span>
                <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", open === "movement" && "rotate-180")} aria-hidden />
              </button>
              {open === "movement" ? (
                <div className="flex flex-col gap-0 border-t border-hairline">
                  {hasOdds ? <OddsGraph points={data.match} teams={match?.teams || []} fallback={[a, b]} fmt={fx?.fmt || match?.fmt} match3={now?.match3} /> : null}
                  {chosen ? (
                    <div className={cn(hasOdds && "border-t border-hairline")}>
                      <MoveChart series={group(chosen.g, ["low", "high"])} decimals={0} title={chosen.name} label={`${chosen.name} movement`}
                        controls={lines.length > 1 ? <PillGroup chips label="Line" items={lines.map((l) => [l.id, l.name] as [string, string])} value={chosen.id} onChange={setPick} layoutId="market-lines" /> : undefined} />
                    </div>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}
          {hasCard ? (
            <>
              <button type="button" aria-expanded={open === "scorecard"} onClick={() => toggle("scorecard")} className={cn(expandBtn, "w-full", graphs && "border-t border-hairline")}>
                <span className="flex min-w-0 items-center gap-tight">
                  <TableCellsIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="truncate">{open === "scorecard" ? "Hide scorecard" : match?.archivedSummary ? "Archived scorecard" : "Full scorecard"}</span>
                </span>
                <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", open === "scorecard" && "rotate-180")} aria-hidden />
              </button>
              {open === "scorecard" && scorecard ? (
                <div className="border-t border-hairline px-gutter">{scorecard}</div>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
