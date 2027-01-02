/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useQueries, useQuery } from "@tanstack/react-query";
import { PauseIcon, PlayIcon } from "@heroicons/react/20/solid";
import { tickerMoves } from "@cricket/engine/lines.js";
import { liveForFixture, liveOnHome } from "@cricket/engine/live.js";
import { fmtOdds, oddsMove } from "@cricket/engine/market-series.js";
import { useFixtures } from "@/hooks/useEngine";
import { useLiveDoc } from "@/hooks/useLive";
import { useData } from "@/lib/data";
import { linesQuery, oddsOpenQuery } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { moveLabel } from "./line-moves";
import { fmtIndex } from "@cricket/engine/util.js";

/** `line`: a book moved the line. `price`: the over price moved at the same `line`. `odds`: a live match's odds since they were first logged (`player` is the side, `href` its match). */
export type TickerMove = { what: "line" | "price" | "odds"; href?: string; line?: number; t: "line" | "fancy"; pid?: string; player?: string; stat?: string; key?: string; team?: string; inn?: number; fmt?: string; match: string; start_utc: string; from: number; to: number; at?: string };

const MATCHES = 4; // live matches whose odds are asked for
const MIN = 5, FILL = 16, SECONDS = 4; // too few moves is no tape; enough copies to pass a wide screen; seconds each entry takes
const PAUSED = "cph-ticker-paused";
const stored = () => { try { return localStorage.getItem(PAUSED) === "1"; } catch { return false; } };

/** The three tabs that already read the price file, so the tape costs no extra download. */
export const tickerPath = (pathname: string) => /^\/(?:(?:props|fancy)\/?)?$/.test(pathname);

function Entry({ m, href, spare }: { m: TickerMove; href: string; spare: boolean }) {
  const up = m.to > m.from, odds = m.what !== "line", show = (n: number) => (odds ? fmtOdds(n) : n);
  const name = m.what === "odds" ? `${m.player} to win` : moveLabel({ ...m, open: m.from, line: m.to }), at = m.what === "price" ? ` over ${m.line}` : "";
  return (
    <li aria-hidden={spare || undefined} className="shrink-0">
      <Link to={href} tabIndex={spare ? -1 : undefined}
        className="relative flex h-9 items-center gap-snug whitespace-nowrap px-inset text-footnote outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        {m.what === "odds" ? <span aria-hidden className="size-1.5 rounded-full bg-miss" /> : null}
        <span className="font-label"><span className={m.what === "odds" ? undefined : "capitalize"}>{name}</span>{at}</span>{" "}
        <span className="font-condensed text-callout tabular-nums text-muted-foreground">{odds ? "@ " : ""}{show(m.from)} → <span className="font-emphasis text-foreground">{show(m.to)}</span></span>{" "}
        <span className={cn("font-condensed text-callout font-emphasis tabular-nums", up ? "text-primary" : "text-miss")}>{up ? "▲" : "▼"} {odds ? Math.abs(m.to - m.from).toFixed(2) : Math.round(Math.abs(m.to - m.from) * 10) / 10}</span>
        {/* The link is named by what it shows, so voice control can say it; this adds what only the colour and the place tell. */}
        <span className="sr-only">, {m.match}: {odds ? "price" : "line"} moved {up ? "up" : "down"}</span>
      </Link>
    </li>
  );
}

/** A tape of what moved: live match odds first, then the pre-match lines and prices the books moved, newest first; each with where it opened and where it is now. It stops under the pointer, on keyboard focus and with its button; with reduced motion it is a row to scroll. */
export function LineTape({ moves, hrefOf }: { moves: TickerMove[]; hrefOf: (m: TickerMove) => string }) {
  const [paused, setPaused] = useState(stored);
  const toggle = () => setPaused((p) => { try { localStorage.setItem(PAUSED, p ? "0" : "1"); } catch { /* private mode */ } return !p; });
  const run = Array.from({ length: Math.max(FILL, moves.length) }, (_, i) => moves[i % moves.length]!);
  return (
    <section aria-label="Line moves" className="flex h-9 border-b border-hairline">
      <div className="line-tape min-w-0 flex-1 overflow-hidden" data-paused={paused || undefined}>
        <ul className="flex w-max" style={{ animationDuration: `${run.length * SECONDS}s` }}>
          {[...run, ...run].map((m, i) => <Entry key={i} m={m} href={hrefOf(m)} spare={i >= moves.length} />)}
        </ul>
      </div>
      <button type="button" onClick={toggle} aria-label={paused ? "Play line moves" : "Pause line moves"}
        className="grid w-10 shrink-0 place-items-center border-l border-hairline text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:hidden">
        {paused ? <PlayIcon className="size-4" /> : <PauseIcon className="size-4" />}
      </button>
    </section>
  );
}

/** The match odds of the live matches the source prices: from the first logged to the one on the live body, which the page polls anyway. */
function useOddsMoves(): TickerMove[] {
  const live = useLiveDoc(), fixtures = useFixtures();
  const on = useMemo(() => (live.data?.matches || []).filter((m: any) => m.status === "live" && liveOnHome(m) && (m.markets?.match?.back > 1 || m.markets?.match3) && m.teams?.length === 2).slice(0, MATCHES), [live.data]);
  const opened = useQueries({ queries: on.map((m: any) => oddsOpenQuery(m.teams[0].name, m.teams[1].name, m.start || "", m.id || "")) });
  const stamp = opened.map((q) => q.dataUpdatedAt).join();
  return useMemo(() => on.flatMap((m: any, i: number) => {
    const mv = oddsMove(opened[i]?.data, m), f = mv && (fixtures.data || []).find((x: any) => x.id && (liveForFixture(live.data, x) as any)?.id === m.id);
    return mv && f ? [{ what: "odds" as const, t: "line" as const, player: mv.name, match: `${f.a} vs ${f.b}`, start_utc: f.start, from: mv.from, to: mv.to, href: `/fixture/${f.id}` }] : [];
  }), [on, stamp, fixtures.data]); // eslint-disable-line react-hooks/exhaustive-deps
}

function Loaded() {
  const { store } = useData();
  const { data, isPending } = useQuery(linesQuery);
  const odds = useOddsMoves();
  const moves = useMemo(() => [...odds, ...(tickerMoves(data) as TickerMove[])], [odds, data]);
  const idx = useMemo(() => new Map<string, number>((store.P?.id || []).map((id: string, i: number) => [id, i])), [store]);
  if (isPending) return <div aria-hidden className="h-9 border-b border-hairline" />; // its place is kept, so the page does not jump
  if (moves.length < MIN) return null;
  const hrefOf = (m: TickerMove) => {
    if (m.href) return m.href;
    const i = m.t === "line" ? idx.get(m.pid || "") : undefined;
    return i == null ? (m.t === "line" ? "/props" : "/fancy") : `${store.playerPath(i)}?stat=${m.stat}&line=${m.what === "line" ? m.to : m.line}&fmt=${fmtIndex(m.fmt as any)}&start=${encodeURIComponent(m.start_utc)}${m.inn ? `&scope=${m.inn}` : ""}`;
  };
  return <LineTape moves={moves} hrefOf={hrefOf} />;
}

/** Under the header on Fixtures, Player props and Fancy. */
export function LineTicker() {
  const { pathname } = useLocation();
  return tickerPath(pathname) ? <Loaded /> : null;
}
