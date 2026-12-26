/* eslint-disable @typescript-eslint/no-explicit-any */
import { heldState } from "@cricket/engine/inplay-lines.js";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { MIN_SAMPLE, conditionalReport as conditional, inplayScopes, liveInnings, sideIndex } from "@cricket/engine/inplay.js";
import { PLAYER_MIN_SAMPLE, PLAYER_RANGE, playerConditional as playerCond } from "@cricket/engine/player-inplay.js";
import { liveBoard, teamKey, uniquePlayerName } from "@cricket/engine/live.js";
import { FORMATS } from "@cricket/engine/util.js";
import { useLiveMatch } from "@/hooks/useLive";
import { batterHistoryKey } from "@cricket/engine/inplay-history.js";
import { loadJson, useData } from "@/lib/data";
import { StatusLabel } from "./status-label";
import { StandingMark, type Standing } from "./tick";
import { cn } from "@/lib/utils";

// the engine is plain JS: give its reports the loose shape these views read
const conditionalReport = conditional as (store: any, ms: number[], o: { team?: number | null; innNo: number; state: { balls: number; runs: number }; target: { kind: string; n?: number }; line?: number | null }) => any;
const playerConditional = playerCond as (store: any, rows: any[], o: { fmt: number; state: { balls: number; runs: number }; line?: number | null }) => any;
const overs = (o: number) => (Number.isInteger(o) ? o.toFixed(1) : String(o));

/** Plain "Live" caption (StatusLabel live). Match-live belongs on fixtures/scoreboard; prop rows do not use this (Not in XI / void already covers non-playing). */
export function LiveBadge({ className }: { className?: string }) {
  return <StatusLabel tone="live" surface="plain" className={className} />;
}

/** Line and odds are in-play ("In play line"): sits beside the name (player or market), never on the line. */
export function InPlayBadge({ className, held, heldAt }: { className?: string; held?: boolean; heldAt?: string | null }) {
  // `held`: no book offers the line right now; it stays, and is graded. For the grace time it says only how old the price is, then takes the amber break mark
  const state = held ? heldState(heldAt || "") : null;
  if (!state) return <StatusLabel tone="inPlay" surface="soft" className={className} />;
  if (!state.paused) return <span className={cn("shrink-0 whitespace-nowrap text-caption text-muted-foreground", className)}>{state.age} ago</span>;
  return <StatusLabel tone="session" surface="soft" className={className}>Suspended</StatusLabel>;
}

/**
 * A book moved this line before the start: an arrow in the direction it went and the line it left ("↑ was 16.5"), amber like the other "heads up" marks (session breaks). Shown beside the name on a
 * prop or fancy row, and on the line inside the book table. Nothing when the line did not move; the number the row already shows is the new line, so only the old one is written.
 */
export function LineMove({ from, line, className }: { from?: number | null; line?: number | null; className?: string }) {
  if (from == null || line == null || from === line) return null;
  const up = line > from;
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-hair text-footnote font-label tabular-nums text-amber", className)} title={`Line moved from ${from} to ${line}`} aria-label={`Line moved ${up ? "up" : "down"} from ${from} to ${line}`}>
      <svg viewBox="0 0 12 12" className={cn("size-3", !up && "rotate-180")} aria-hidden><path d="M6 10V2M2.5 5.5 6 2l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
      <span className="max-sm:sr-only">was </span>{from}
    </span>
  );
}

/** Where the line stood before the match, in two words and a number ("was 31.5"); nothing when it has not moved. */
export function LiveOpened({ opened, line, className, label = "was" }: { opened?: number | null; line?: number | null; className?: string; label?: string }) {
  if (opened == null || line == null || opened === line) return null;
  return <span className={cn("whitespace-nowrap text-footnote font-copy tabular-nums text-muted-foreground", className)}>{label} {opened}</span>;
}

/**
 * A live line as a bar: what has been scored against the line (the end of the bar), with a notch where the line stood before the match. Green once the batter is past the pre-match line (or the live line), neutral before. Past the live line the bar runs on to the score and a second notch marks the line.
 * Replaces words, not the so-far figures under it; nothing when there is no score yet.
 */
export function LiveTrack({ value, line, was, verdict, className }: { value?: number | null; line?: number | null; was?: number | null; verdict?: "cleared" | "missed" | "push" | null; className?: string }) {
  if (value == null || line == null || !(line > 0) || value < 0) return null;
  const scale = Math.max(line, value), pct = (n: number) => `${Math.min(100, Math.round((n / scale) * 1000) / 10)}%`;
  const tone = verdict === "missed" ? "bg-miss" : verdict === "cleared" || value > line || (was != null && value > was) ? "bg-primary" : "bg-foreground/70"; // green once the line is cleared, or the line it opened at
  return (
    <span role="img" aria-label={`${value} of ${line}${was != null && was !== line ? `, was ${was}` : ""}`} className={cn("relative block h-1.5 w-full rounded-full bg-secondary", className)}>
      <span className={cn("absolute inset-y-0 left-0 rounded-full", tone)} style={{ width: pct(value) }} />
      {value > line && <span className="absolute -inset-y-hair w-0.5 rounded-full bg-background" style={{ left: pct(line) }} />}
      {was != null && was !== line && was > 0 && was < scale && <span data-notch="was" className="absolute -inset-y-0.5 w-0.5 rounded-full bg-muted-foreground" style={{ left: pct(was) }} />}
    </span>
  );
}

export function LineProgress({ standing, live, line, quiet }: { quiet?: boolean; standing: Standing | null | undefined; live: boolean; line: number; opened?: number | null }) {
  if (!standing || (standing.v == null && standing.state !== "void")) {
    return live ? <span className="text-footnote text-muted-foreground">Score unavailable</span> : null;
  }
  // Hit/Miss stamp covers settled; live/push “N so far” copy is dropped on prop/fancy rows — VOID only.
  if (standing.state === "void") return <StandingMark quiet={quiet} standing={standing} line={line} />;
  return null;
}

/**
 * Under a live innings-total row: how past innings that were in the same spot (the same runs after the same balls, 10% either way) went against this row's line: "6 of 9 over". Counts of the
 * format's history (every side, three years, same level), never a model; nothing shows when the row is not the innings being batted now or nothing in the history was in that spot.
 */
export function TeamSpot({ r, fx, teams, className }: { r: any; fx: any; teams: [string, number][]; className?: string }) {
  const { store } = useData();
  const { match } = useLiveMatch(fx);
  const fmtIx = FORMATS.indexOf(fx.fmt), gender = fx.gender === "female" ? 1 : 0;
  const inn = useMemo(() => liveInnings(match, fmtIx), [match, fmtIx]);
  const rep = useMemo(() => {
    if (!r.live || r.key !== "team_total_runs" || !inn || !store.M || teamKey(inn.team) !== teamKey(r.team) || (r.inn || inn.innNo) !== inn.innNo) return null;
    const ti = sideIndex(teams, inn.team);
    const scopes = inplayScopes(store, { fmt: fmtIx, gender, team: ti >= 0 ? ti : null, now: Date.now() });
    return conditionalReport(store, scopes.wide, { innNo: inn.innNo, state: { balls: inn.balls, runs: inn.runs }, target: inn.reduced ? { kind: "total", n: inn.max } : { kind: "total" }, line: r.line });
  }, [r.live, r.key, r.team, r.inn, r.line, inn, store, teams, fmtIx, gender]);
  if (!rep || !rep.n) return null;
  const [lo, hi] = rep.band as [number, number];
  return (
    <p className={cn("text-footnote text-muted-foreground", className)} title={`${inn!.runs}/${inn!.wkts} after ${overs(inn!.overs)} ov, ${lo}–${hi} runs in ${rep.n} past ${fx.fmt} innings · median finish ${rep.summary.median}`}>
      Similar team innings: <span className="font-label text-foreground">{rep.summary.over} over · {rep.summary.under} under</span> · {rep.n} innings{rep.n < MIN_SAMPLE ? " · small sample" : ""}
    </p>
  );
}

/** The same for a batter at the crease (10 to 150 balls in): his own past innings in the same spot against this row's line. Needs his progression shard; nothing shows without it. */
export function BatterSpot({ r, className }: { r: any; className?: string }) {
  const { store, identity } = useData();
  const { match } = useLiveMatch({ a: r.team, b: r.opp, start: r.start, fmt: r.fmt });
  const fmtIx = FORMATS.indexOf(r.fmt);
  const sourceId = identity?.sourceOf(r.pid) || "";
  const bat = useMemo(() => {
    if (r.stat !== "runs") return null; // his history is kept in runs: it says nothing about a sixes, boundaries, balls faced or wickets line
    const sameSide = (liveBoard(match)?.batters || []).filter((p: any) => !p.team || teamKey(p.team) === teamKey(r.team));
    const b = uniquePlayerName(sameSide, r.name, sourceId);
    return b && b.balls >= PLAYER_RANGE[0] && b.balls <= PLAYER_RANGE[1] ? b : null;
  }, [match, r.name, r.team, sourceId, r.stat]);
  const idx = useMemo(() => (store.P?.id ?? []).indexOf(r.pid), [store, r.pid]);
  const rows = useQuery({ queryKey: ["progression", idx], enabled: bat != null && idx >= 0, staleTime: Infinity, queryFn: () => store.playerProgression(idx) });
  const rep = useMemo(() => (bat && rows.data && store.M ? playerConditional(store, rows.data, { fmt: fmtIx, state: { balls: bat.balls, runs: bat.runs }, line: r.line }) : null), [bat, rows.data, store, fmtIx, r.line]);
  const band = bat ? batterHistoryKey({ fmt: r.fmt, gender: r.gender, balls: bat.balls, runs: bat.runs, line: r.line }) : null;
  const archived = useQuery({ queryKey: ["inplay-history"], enabled: band != null, staleTime: Infinity, queryFn: () => loadJson("/data/inplay-history.json") });
  const summaries = archived.data as Record<string, { over: number; under: number; push: number }> | null | undefined;
  const counts = band ? summaries?.[band] : null;
  if (!bat || (!rep?.n && !counts)) return null;
  return (
    <span className={cn("text-footnote text-muted-foreground", className)}>
      {!!rep?.n && <span className="block" title={`${bat.runs} off ${bat.balls}, ${rep.n} of his innings · median finish ${rep.summary.median}`}>
        Batter’s own history: <span className="font-label text-foreground">{rep.summary.over} over · {rep.summary.under} under</span> · {rep.n} innings{rep.n < PLAYER_MIN_SAMPLE ? " · small sample" : ""}
      </span>}
      {counts && <span className="block" title="Recent T20 or ODI innings in the same format with similar runs, balls faced and runs needed to go over. Each batter innings counts once here.">
        Similar in-play lines: <span className="font-label text-foreground">{counts.over} over · {counts.under} under{counts.push > 0 && ` · ${counts.push} on the line`}</span> · {counts.over + counts.under + counts.push} innings{counts.over + counts.under < PLAYER_MIN_SAMPLE ? " · small sample" : ""}
      </span>}
    </span>
  );
}
