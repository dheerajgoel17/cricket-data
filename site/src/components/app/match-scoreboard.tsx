/* eslint-disable @typescript-eslint/no-explicit-any */
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { oversToBalls, scoreLabel } from "@cricket/engine/live.js";
import { abbr } from "@/lib/format";
import { teamColors } from "@/lib/team-colors";
import { cn } from "@/lib/utils";
import { TeamBadge } from "./badges";
import { BallIcon, BatIcon } from "./cricket-icons";
import { StatusLabel } from "./status-label";
import { Tick } from "./tick";

export type BoardScore = { display?: string; runs?: number | null; wkts?: number | null; overs?: number | null } | null | undefined;

export type BoardSide = {
  name: string;
  ix: number;
  score?: BoardScore;
  /** This side is at the crease now: its half is lifted and the overs line carries a dot (the "possession" cue). */
  batting?: boolean;
  /** The other side while a match is live: fielding, marked with a ball. */
  bowling?: boolean;
};

/** Run rate for a single innings ("4.95"); none for a Test's "152 & 112" or before a ball is bowled. */
function runRate(s: BoardScore) {
  if (s?.runs == null || s.overs == null || /&/.test(s.display || "")) return null;
  const balls = oversToBalls(s.overs);
  return balls ? (s.runs / (balls / 6)).toFixed(2) : null;
}

/** Role mark beside a live score: bat for the side batting, ball for the side bowling. */
function RoleMark({ side }: { side: BoardSide }) {
  if (side.batting) return <BatIcon role="img" aria-label="Batting" className="size-5 shrink-0 text-white" />;
  if (side.bowling) return <BallIcon role="img" aria-label="Bowling" className="size-4 shrink-0 text-white/80" />;
  return null;
}

/**
 * One half of the split band: team colour, crest big and cropped off the outer edge; on the inner side a small
 * code + overs line, the large score (ball mark beside it while batting) and the run rate. Mirrored on the right.
 */
function SideBlock({ side, colour, mirror, live, pending, yet }: { side: BoardSide; colour: string; mirror?: boolean; live?: boolean; pending?: boolean; yet?: boolean }) {
  const total = side.score?.display ? scoreLabel(side.score) : null;
  const change = side.score?.runs == null ? null : side.score.runs + (side.score.wkts ?? 0) / 100;
  const rr = runRate(side.score);
  const fig = cn("font-condensed font-emphasis leading-none tabular-nums text-white", (total?.length ?? 0) > 9 ? "text-figure" : "text-[1.75rem] sm:text-[2.25rem]");
  const body = (
    <>
      {/* the whole crest at a fixed size, inset from the outer edge (it used to be cropped off it) */}
      <span aria-hidden className={cn("pointer-events-none absolute inset-y-0 grid place-items-center", mirror ? "right-snug sm:right-inset" : "left-snug sm:left-inset")}>
        <TeamBadge name={side.name} size="xl" className="size-10 opacity-90 sm:size-14" eager />
      </span>
      {/* three fixed rows (code · score · run rate) so both halves line up whatever is shown; the ball mark hangs outside the score */}
      <span className={cn("relative grid min-w-0 gap-hair py-tight", mirror ? "justify-items-start pl-snug pr-16 text-left sm:pl-inset sm:pr-24" : "justify-items-end pl-16 pr-snug text-right sm:pl-24 sm:pr-inset")}>
        <span className="label-cap max-w-full truncate text-callout font-emphasis leading-4 text-white">
          <span className="lg:hidden">{abbr(side.name)}</span><span className="hidden normal-case lg:inline">{side.name}</span>
          {side.score?.overs != null ? <span className="ml-tight text-footnote font-label normal-case text-white/70">{side.score.overs} ov</span> : null}
        </span>
        <span className={cn("relative flex h-7 items-center sm:h-10", mirror ? "justify-start" : "justify-end")}>
          {side.batting || side.bowling ? <span className={cn("absolute top-1/2 -translate-y-1/2", mirror ? "left-full ml-snug" : "right-full mr-snug")}><RoleMark side={side} /></span> : null}
          {pending && !total ? (
            <span className="block h-9 w-16 animate-pulse rounded-md bg-white/15" aria-hidden />
          ) : total ? (
            live ? <Tick quiet arrow={false} value={change} className={cn("px-0", fig)}>{total}</Tick> : <span className={fig}>{total}</span>
          ) : (
            yet ? <span className="text-callout font-label text-white/75">Yet to bat</span> : <span className={cn(fig, "text-white/50")}>—</span>
          )}
        </span>
        <span className="h-4 text-footnote font-label leading-4 tabular-nums text-white/70">{rr ? `RR ${rr}` : ""}</span>
      </span>
    </>
  );
  const style = { backgroundColor: `color-mix(in srgb, ${colour} 55%, #101014)` }; // muted into the page so two team colours never fight
  const half = cn("relative flex min-h-14 min-w-0 items-center overflow-hidden text-white sm:min-h-24", mirror ? "justify-start" : "justify-end");
  if (side.ix >= 0) return <Link to={`/team/${side.ix}`} style={style} className={cn(half, "active:opacity-80")} aria-label={side.name}>{body}</Link>;
  return <div style={style} className={half}>{body}</div>;
}

/** Line-score card (the quarter-by-quarter table): one row per side — score, overs, run rate. */
export function LineScore({ sides }: { sides: BoardSide[] }) {
  if (!sides.some((x) => /&/.test(x.score?.display || ""))) return null; // limited overs: the band already says it all
  const head = "px-snug py-snug text-right text-footnote font-label text-muted-foreground";
  return (
    <div className="overflow-hidden border-t border-hairline bg-card">
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className={cn(head, "pl-gutter text-left")} scope="col"><span className="sr-only">Team</span></th>
            <th className={head} scope="col">Score</th>
            <th className={head} scope="col">Ov</th>
            <th className={cn(head, "pr-gutter")} scope="col">RR</th>
          </tr>
        </thead>
        <tbody>
          {sides.map((x) => (
            <tr key={x.name}>
              <td className="py-snug pl-gutter pr-snug">
                <span className="flex items-center gap-snug">
                  <TeamBadge name={x.name} size="sm" className="size-6" />
                  <span className="label-cap text-callout font-emphasis">{abbr(x.name)}</span>
                  {x.batting ? <BatIcon role="img" aria-label="Batting" className="size-4 text-primary" /> : null}
                </span>
              </td>
              <td className="px-snug py-snug text-right font-condensed text-body font-emphasis tabular-nums">{x.score?.display ? scoreLabel(x.score) : "—"}</td>
              <td className="px-snug py-snug text-right text-callout tabular-nums text-muted-foreground">{x.score?.overs ?? "—"}</td>
              <td className="py-snug pl-snug pr-gutter text-right text-callout tabular-nums text-muted-foreground">{runRate(x.score) ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Fixture-page scoreboard (split-header composition, product tokens): MatchInfoRow on top · two halves (crest cropped off the outer edge, abbr / score /
 * run rate inward; the batting half carries the bat mark) · optional ticker and live strip below.
 */
export function MatchScoreboard({
  a,
  b,
  ticker,
  info,
  strip,
  live = false,
  pending = false,
  className,
}: {
  a: BoardSide;
  b: BoardSide;
  ticker?: ReactNode;
  /** Series · status row — first row of the header, above the colour band. */
  info?: ReactNode;
  strip?: ReactNode;
  live?: boolean;
  pending?: boolean;
  className?: string;
}) {
  const colours = teamColors(a.name, b.name);
  return (
    <div className={cn("flex min-w-0 flex-col", className)}>
      {info}
      <div className="grid grid-cols-2">
        <SideBlock side={a} colour={colours[0]} live={live} pending={pending} yet={!a.score?.display && !!b.score?.display} />
        <SideBlock side={b} colour={colours[1]} mirror live={live} pending={pending} yet={!b.score?.display && !!a.score?.display} />
      </div>
      {ticker ? (
        <div className="flex flex-wrap items-baseline gap-x-snug gap-y-hair border-t border-hairline px-gutter py-snug text-callout">
          {ticker}
        </div>
      ) : null}
      {strip}
    </div>
  );
}

/** Series · format on the left, the match status (LIVE with its on-air dot, session break, Final …) on the right: top row of the fixture header, above the colour band. Canvas `background` (not card) so the meta strip reads apart from the band and live strip. */
export function MatchInfoRow({ badge, livePulse, session, series, meta, className }: { badge: string; livePulse?: boolean; session?: boolean; series?: ReactNode; meta?: ReactNode; className?: string }) {
  const tone = livePulse ? "live" : session ? "session" : "muted";
  return (
    <div className={cn("flex min-w-0 items-center justify-between gap-snug border-b border-hairline bg-background px-gutter py-tight text-footnote text-muted-foreground", className)}>
      <span className="min-w-0 truncate">
        {series ? <span className="font-label text-foreground/80">{series}</span> : null}
        {series && meta ? " · " : null}
        {meta}
      </span>
      <StatusLabel tone={tone} surface="soft">{badge}</StatusLabel>
    </div>
  );
}

/** Compact sticky score after the detailed board scrolls away — abbr + score · status. */
export function CompactMatchStrip({
  a, b, aScore, bScore, badge, livePulse, session, className,
}: {
  a: string; b: string; aScore?: string | null; bScore?: string | null;
  badge: string; livePulse?: boolean; session?: boolean; className?: string;
}) {
  const tone = livePulse ? "live" : session ? "session" : "muted";
  return (
    <div className={cn("flex min-w-0 items-center justify-between gap-snug border-b border-hairline px-gutter py-tight text-footnote", className)} aria-label="Match score">
      <span className="min-w-0 truncate font-label text-foreground">
        <span className="font-emphasis">{abbr(a)}</span>{" "}
        <span className="font-condensed tabular-nums">{aScore || "—"}</span>
        <span className="text-muted-foreground"> · </span>
        <span className="font-emphasis">{abbr(b)}</span>{" "}
        <span className="font-condensed tabular-nums">{bScore || "—"}</span>
      </span>
      <StatusLabel tone={tone} surface="soft">{badge}</StatusLabel>
    </div>
  );
}
