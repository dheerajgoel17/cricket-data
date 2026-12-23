/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import { InformationCircleIcon } from "@heroicons/react/24/outline";
import { MATCH_MARKETS, marketReport, topBatters } from "@cricket/engine/markets.js";
import { useData } from "@/lib/data";
import { odds, pc } from "@/lib/format";
import { MARKET_CHIPS } from "@/lib/ground";
import { EASE, T_ENTER } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { AnimatedNumber } from "./animated-number";
import { PlayerBadge } from "./badges";
import { Chip } from "./chip";
import { EmptyState } from "./empty-state";
import { ValueBars } from "./mini-bars";
import { DetailSplit, Section, StickyPanel, TABLE_HEAD } from "./page";

/** Bars that stay readable on a phone; more than this and each is thinner than its gap. */
const BARS = 40;
const pct1 = (n: number) => `${(n * 100).toFixed(1)}%`;

/**
 * The match market explorer of the team and ground pages, shaped like Match Fancy: market chips, Typical / Average / Low–high (with tips), one bar per match, over / under at the line, the line ladder.
 * `ms` is the page's own sample (one format only). `team`: top batter means that side's innings when it batted first, as its market does; without it, the whole match.
 */
export function MatchMarkets({ ms, fmt, team, market: asked, line: askedLine, where, chips = MARKET_CHIPS}: {
  ms: number[]; fmt: string; team?: number; market?: string; line?: number | null;
  chips?: [string, string][];
  /** Ends "Nothing in T20 ..." when the sample is empty. */ where: string;
}) {
  const { store } = useData();
  const reduce = useReducedMotion();
  const [market, setMarket] = useState(asked && chips.some(([k]) => k === asked) ? asked : "match_runs");
  const [line, setLine] = useState<number | null>(askedLine ?? null);
  const fmtName = fmt;
  const first = useRef(true);
  useEffect(() => { if (first.current) first.current = false; else setLine(null); }, [fmtName, market]);
  const isTop = market === "top_batter";
  const rep = useMemo(() => (isTop || !ms.length ? null : marketReport(store, ms, market)), [store, ms, market, isTop]);
  const tops = useMemo(() => (isTop && ms.length ? topBatters(store, ms, team == null ? { scope: "match" } : { team, scope: "team" } as any) : null), [store, ms, isTop, team]);
  const ladder = rep?.ladder?.filter((l: any) => l.n) || [];
  // Summary has no O/U (built with line=null); median often is not a ladder half-line — open on the middle ladder line like Match Fancy.
  const activeLine = line ?? ladder[Math.floor(ladder.length / 2)]?.line ?? ladder[0]?.line ?? null;
  const s = rep?.summary;
  const atLine = activeLine == null ? null : (ladder.find((l: any) => l.line === activeLine) || null);

  return (
    <Section title="Markets">
      <div className="flex flex-nowrap items-center gap-tight overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="toolbar" aria-label="Market">
        {chips.map(([k, label]) => (
          <Chip key={k} on={market === k} onClick={() => { setMarket(k); setLine(null); }}>{label}</Chip>
        ))}
      </div>
      {!ms.length ? (
        <EmptyState compact title="No matches" body={`Nothing in ${fmtName} ${where}.`} />
      ) : isTop && tops ? (
        <section className="-mx-gutter overflow-hidden border-y border-hairline" aria-label="Top batter">
          <p className="px-gutter py-snug text-footnote text-muted-foreground">{team == null ? "Highest score in the match" : "Highest score for the side, batting first"} · {tops.n} {fmtName}</p>
          <ul>
            {tops.rows.map((r: any, i: number) => {
              const max = Math.max(...tops.rows.map((x: any) => x.pSole), 0.0001);
              return (
                <motion.li key={r.player} initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.03, duration: T_ENTER, ease: EASE }} className="relative border-t border-hairline">
                  <motion.span aria-hidden className="absolute inset-y-0 left-0 origin-left bg-primary/10" style={{ width: `${(r.pSole / max) * 100}%` }} initial={reduce ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: T_ENTER, delay: Math.min(i, 8) * 0.03, ease: EASE }} />
                  <Link to={`/player/${r.player}`} className="relative flex items-center gap-snug px-gutter py-snug outline-none transition-colors hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring active:bg-accent">
                    <PlayerBadge idx={r.player} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body font-label">{r.name}</span>
                      <span className="text-callout text-muted-foreground">{r.sole} sole{r.tied ? ` + ${r.tied} tied` : ""} of {tops.n}</span>
                    </span>
                    <span className="grid justify-items-end text-right">
                      <AnimatedNumber className="text-body font-label tabular-nums text-primary" value={r.pSole} format={pct1} />
                      <span className="text-footnote text-muted-foreground">fair {odds(r.fairSole)}</span>
                    </span>
                  </Link>
                </motion.li>
              );
            })}
          </ul>
          {!tops.rows.length ? <p className="px-gutter pb-snug text-callout text-muted-foreground">Not enough matches.</p> : null}
        </section>
      ) : rep && s && activeLine != null && atLine ? (
        <DetailSplit>
          <div className="flex min-w-0 flex-col gap-snug">
            <div className="flex items-baseline justify-between gap-snug">
              <h3 className="text-body font-label">{(MATCH_MARKETS as any)[market]?.label || market}</h3>
              <span className="text-footnote text-muted-foreground">{rep.n} matches · void excluded</span>
            </div>
            <div className="grid grid-cols-3 gap-snug">
              {([
                ["Typical", s.median, "Middle result in this sample (median).", (n: number) => (Number.isInteger(s.median) ? String(Math.round(n)) : n.toFixed(1))],
                ["Average", s.mean, "Mean across the same matches.", (n: number) => n.toFixed(1)],
                ["Low–high", null, "Lowest and highest result in the sample.", null],
              ] as const).map(([lab, val, tip, fmtN]) => (
                <div key={lab} className="grid min-w-0 gap-hair">
                  <Popover>
                    <PopoverTrigger asChild>
                      <button type="button" className="label-cap inline-flex w-fit items-center gap-hair text-callout leading-tight text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                        {lab}<InformationCircleIcon className="size-3.5 opacity-70" aria-hidden />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent side="top" align="start" className="max-w-56 text-callout text-muted-foreground">{tip}</PopoverContent>
                  </Popover>
                  {lab === "Low–high" ? (
                    <b className="font-condensed text-metric font-label leading-none tabular-nums">
                      {s.min == null || s.max == null ? "—" : (
                        <><AnimatedNumber value={s.min} format={(n) => String(Math.round(n))} />–<AnimatedNumber value={s.max} format={(n) => String(Math.round(n))} /></>
                      )}
                    </b>
                  ) : (
                    <AnimatedNumber className="font-condensed text-metric font-label leading-none tabular-nums" value={val as number} format={fmtN as (n: number) => string} />
                  )}
                </div>
              ))}
            </div>
            <ValueBars values={rep.values.slice(-BARS)} line={activeLine} />
            {rep.n > BARS ? <p className="-mt-tight text-footnote text-muted-foreground">Bars show the last {BARS}; the figures use all {rep.n}.</p> : null}
            <div className="grid grid-cols-2 gap-snug">
              {(["over", "under"] as const).map((side) => {
                const p: number | null = (atLine as any)[side === "over" ? "pOver" : "pUnder"] ?? null;
                const fair = (atLine as any)[side === "over" ? "fairOver" : "fairUnder"];
                const hit = (atLine as any)[side];
                return (
                  <div key={side} className="flex flex-col gap-tight border-t border-hairline pt-snug">
                    <div className="text-footnote font-label capitalize text-muted-foreground">{side} {activeLine}</div>
                    <AnimatedNumber className={cn("text-title font-emphasis tabular-nums", side === "over" ? "text-primary" : "text-foreground")} value={p} format={pct1} />
                    <div className="h-1.5 overflow-hidden rounded-full bg-hairline">
                      <motion.div className={cn("h-full w-full origin-left rounded-full", side === "over" ? "bg-primary" : "bg-foreground/70")} initial={reduce ? false : { scaleX: 0 }} animate={{ scaleX: p ?? 0 }} transition={{ duration: T_ENTER, ease: EASE }} />
                    </div>
                    <div className="text-footnote text-muted-foreground">{hit != null ? `${hit} of ${rep.n}` : "—"} · fair {odds(fair)}</div>
                  </div>
                );
              })}
            </div>
            {rep.n < 10 ? <p className="text-footnote text-amber">Small sample ({rep.n} matches): treat these with caution.</p> : null}
          </div>
          <StickyPanel label="Line ladder">
            <div className="grid grid-cols-3 px-gutter lg:px-inset">
              <span className={cn(TABLE_HEAD, "px-0")}>Line</span>
              <span className={cn(TABLE_HEAD, "px-0 text-right")}>Over</span>
              <span className={cn(TABLE_HEAD, "px-0 text-right")}>Under</span>
            </div>
            {ladder.map((l: any, i: number) => (
              <motion.button key={l.line} type="button" onClick={() => setLine(l.line)} initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 7) * 0.03, duration: T_ENTER, ease: EASE }}
                className="relative grid w-full grid-cols-[1fr_1fr_1fr] items-center border-t border-hairline px-gutter py-snug text-left text-body transition-colors active:bg-accent lg:px-inset">
                {l.line === activeLine && <motion.span layoutId="ground-ladder-sel" aria-hidden className="absolute inset-0 bg-accent/60" transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 40 }} />}
                <span className="relative font-label tabular-nums">{l.line}</span>
                <span className="relative text-right tabular-nums"><b className="text-primary">{pc(l.pOver)}</b> <span className="text-footnote text-muted-foreground">{odds(l.fairOver)}</span></span>
                <span className="relative text-right tabular-nums"><b>{pc(l.pUnder)}</b> <span className="text-footnote text-muted-foreground">{odds(l.fairUnder)}</span></span>
              </motion.button>
            ))}
          </StickyPanel>
        </DetailSplit>
      ) : (
        <EmptyState compact title="No sample" body={`Not enough ${fmtName} matches for this market.`} />
      )}
    </Section>
  );
}
