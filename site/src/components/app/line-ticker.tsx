/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { PauseIcon, PlayIcon } from "@heroicons/react/20/solid";
import { tickerMoves } from "@cricket/engine/lines.js";
import { useData } from "@/lib/data";
import { linesQuery } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { moveLabel } from "./line-moves";
import { fmtIndex } from "@cricket/engine/util.js";

export type TickerMove = { t: "line" | "fancy"; pid?: string; player?: string; stat?: string; key?: string; team?: string; inn?: number; fmt?: string; match: string; start_utc: string; from: number; to: number; at?: string };

const MIN = 5, FILL = 16, SECONDS = 4; // too few moves is no tape; enough copies to pass a wide screen; seconds each entry takes
const PAUSED = "cph-ticker-paused";
const stored = () => { try { return localStorage.getItem(PAUSED) === "1"; } catch { return false; } };

/** The three tabs that already read the price file, so the tape costs no extra download. */
export const tickerPath = (pathname: string) => /^\/(?:(?:props|fancy)\/?)?$/.test(pathname);

function Entry({ m, href, spare }: { m: TickerMove; href: string; spare: boolean }) {
  const up = m.to > m.from, what = moveLabel({ ...m, open: m.from, line: m.to });
  return (
    <li aria-hidden={spare || undefined} className="shrink-0">
      <Link to={href} tabIndex={spare ? -1 : undefined} aria-label={`${what}, ${m.match}: line moved ${up ? "up" : "down"} from ${m.from} to ${m.to}`}
        className="flex h-9 items-center gap-snug whitespace-nowrap px-inset text-footnote outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        <span className="font-label capitalize">{what}</span>
        <span className="font-condensed text-callout tabular-nums text-muted-foreground">{m.from} → <span className="font-emphasis text-foreground">{m.to}</span></span>
        <span className={cn("font-condensed text-callout font-emphasis tabular-nums", up ? "text-primary" : "text-miss")}>{up ? "▲" : "▼"} {Math.round(Math.abs(m.to - m.from) * 10) / 10}</span>
      </Link>
    </li>
  );
}

/** A tape of the pre-match lines the books moved, newest first: what, the line it opened at and the line now. It stops under the pointer, on keyboard focus and with its button; with reduced motion it is a row to scroll. */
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

function Loaded() {
  const { store } = useData();
  const { data, isPending } = useQuery(linesQuery);
  const moves = useMemo(() => tickerMoves(data) as TickerMove[], [data]);
  const idx = useMemo(() => new Map<string, number>((store.P?.id || []).map((id: string, i: number) => [id, i])), [store]);
  if (isPending) return <div aria-hidden className="h-9 border-b border-hairline" />; // its place is kept, so the page does not jump
  if (moves.length < MIN) return null;
  const hrefOf = (m: TickerMove) => {
    const i = m.t === "line" ? idx.get(m.pid || "") : undefined;
    return i == null ? (m.t === "line" ? "/props" : "/fancy") : `/player/${i}?stat=${m.stat}&line=${m.to}&fmt=${fmtIndex(m.fmt as any)}&start=${encodeURIComponent(m.start_utc)}${m.inn ? `&scope=${m.inn}` : ""}`;
  };
  return <LineTape moves={moves} hrefOf={hrefOf} />;
}

/** Under the header on Fixtures, Player props and Fancy. */
export function LineTicker() {
  const { pathname } = useLocation();
  return tickerPath(pathname) ? <Loaded /> : null;
}
