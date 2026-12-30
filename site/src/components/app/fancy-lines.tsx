/* eslint-disable @typescript-eslint/no-explicit-any */
import { StatusLabel } from "@/components/app/status-label";
import { useRef, useState, type ReactNode } from "react";
import { ChartBarIcon } from "@heroicons/react/24/outline";
import { bookName } from "@cricket/engine/lines.js";
import { fancyVerdict, foldFancy, VERDICT_LABEL } from "@cricket/engine/fancy-edge.js";
import { edgeTag, rateText, MIN_TONE_GAMES } from "@cricket/engine/props-view.js";
import { Button } from "@/components/ui/button";
import { BookBadge } from "./book-badge";
import { TeamBadge } from "./badges";
import { InPlayBadge, LineMove } from "./live-spot";
import { MiniBars, MiniBarsSlot, SCAN_FIGURE_GAP, SCAN_ROW_GRID, ScanFigure } from "./mini-bars";
import { rateTone } from "@/lib/rate-tone";
import { FormChips } from "./recent-form";
import { ResultStamp, sideStamp } from "./result-stamp";
import { Tick, type Standing } from "./tick";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { odds } from "@/lib/format";
import type { LinePhase } from "@/lib/line-phase";
import { cn } from "@/lib/utils";

export type FancyLinesDensity = "auto" | "compact" | "dense";

/** On the In-play tab hide the In play line label; Suspended still shows while held. */
function fancyInPlayBadge(r: any, linePhase?: LinePhase) {
  if (!r.live) return null;
  if (linePhase === "inplay" && !r.held) return null;
  if (linePhase === "pre") return null;
  return <InPlayBadge held={r.held} heldAt={r.heldAt} />;
}

const rowKey = (r: any) => r.id || `${r.scope}:${r.key}:${r.inn || 0}${r.live ? ":live" : ""}`;

/**
 * Face Over / Under under a fancy row. `marks={false}`: prices only — no logos.
 * `detailOnly`: skip when the dense Over/Under column already covers the same single-line odds
 * (only render for split O/U lines).
 */
export function FancyBooks({ r, marks = true, detailOnly = false }: { r: any; marks?: boolean; detailOnly?: boolean }) {
  const over = r.over != null && r.over > 1;
  const under = r.under != null && r.under > 1;
  if (!over && !under) return null;
  const split = (r.overLine != null && r.underLine != null && r.overLine !== r.underLine)
    || (r.overLine != null && r.overLine !== r.line)
    || (r.underLine != null && r.underLine !== r.line);
  if (detailOnly && !split) return null;
  return (
    <span className="flex flex-wrap items-center gap-x-tight gap-y-hair text-callout tabular-nums text-muted-foreground" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      {over ? (
        <span className="inline-flex min-w-0 items-center gap-hair whitespace-nowrap font-condensed">
          <span className="text-muted-foreground">O{r.overLine != null && r.overLine !== r.line ? ` ${r.overLine}` : ""}</span>
          <Tick quiet arrow={marks} value={r.over} className={cn("text-body font-emphasis text-foreground", !marks && "px-0")}>{odds(r.over)}</Tick>
          {marks && r.overBook ? <BookBadge source={r.overBook} className="min-w-0 truncate" /> : null}
        </span>
      ) : null}
      {under ? (
        <span className="inline-flex min-w-0 items-center gap-hair whitespace-nowrap font-condensed">
          <span className="text-muted-foreground">U{r.underLine != null && r.underLine !== r.line ? ` ${r.underLine}` : ""}</span>
          <Tick quiet arrow={marks} value={r.under} className={cn("text-body font-emphasis text-foreground", !marks && "px-0")}>{odds(r.under)}</Tick>
          {marks && r.underBook ? <BookBadge source={r.underBook} className="min-w-0 truncate" /> : null}
        </span>
      ) : null}
    </span>
  );
}

/** Shared scan meta — one line (O/U · line · scope · lean price · Hit/Miss); same shape as PropLineMeta. */
export function FancyLineMeta({ r, standing }: { r: any; standing?: Standing | null }) {
  const under = r.side === "under";
  const leanLine = under && r.underLine != null ? r.underLine : r.overLine != null ? r.overLine : r.line;
  const price = under ? r.under : r.over;
  const verdict = fancyVerdict(r);
  const value = verdict === "value";
  const mark = standing ?? r.standing;
  const stamp = value ? sideStamp(r.side, mark?.verdict ?? null) : null; // no side shown, nothing to mark Hit or Miss
  const innScope = typeof r.innScope === "string" ? r.innScope : "";
  return (
    <span className={cn("flex min-w-0 items-center gap-x-tight text-callout font-sans font-emphasis leading-snug text-foreground", r.live && r.held && !stamp && "opacity-60")}>
      {value ? (
        <>
          <span className={cn("shrink-0", under ? "text-miss" : "text-primary")}>{under ? "U" : "O"}</span>
          <span className="shrink-0 tabular-nums">{leanLine}</span>
        </>
      ) : (
        <>
          <span className="shrink-0 text-caption font-label uppercase tracking-wide text-muted-foreground">{VERDICT_LABEL[verdict as keyof typeof VERDICT_LABEL]}</span>
          <span className="shrink-0 tabular-nums text-muted-foreground">{leanLine}</span>
        </>
      )}
      {innScope ? <span className="min-w-0 truncate">{innScope}</span> : null}
      {price > 1 ? <span className="shrink-0 font-condensed tabular-nums text-muted-foreground">{odds(price)}</span> : null}
      {stamp ? <ResultStamp kind={stamp} /> : null}
    </span>
  );
}

/** The toss rows (`kind: "toss"`, engine `tossRows`): a price and who it is from, then the side's toss record against this opponent and at this ground. */
const isToss = (r: any) => r?.kind === "toss";
const wonOf = (x: { won: number; n: number }) => `${x.won} of ${x.n}`;
export const tossSub = (r: any) => [r.vsOpp ? `vs ${r.vsOpp.opp} ${wonOf(r.vsOpp)}` : "", r.atGround ? `At ground ${wonOf(r.atGround)}` : ""].filter(Boolean).join(" · ");

/** A line of text that truncates; hovering or focusing it shows the full text, and only when it really is cut off. */
function TruncTip({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip open={open} onOpenChange={(o) => setOpen(o && !!ref.current && ref.current.scrollWidth > ref.current.clientWidth)}>
        <TooltipTrigger asChild><span ref={ref} className={cn("truncate", className)}>{text}</span></TooltipTrigger>
        <TooltipContent>{text}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function TossMeta({ r }: { r: any }) {
  return (
    <span className="flex min-w-0 items-center gap-x-tight text-callout font-sans font-emphasis leading-snug text-foreground">
      <span className="shrink-0 font-condensed tabular-nums">{odds(r.over)}</span>
      <TruncTip text={r.default ? "Default price" : bookName(r.overBook)} className="min-w-0 font-copy text-muted-foreground" />
    </span>
  );
}

export function FancyHitRate({ r }: { r: any }) {
  if (!r.played) return <span className="text-muted-foreground">–</span>;
  const p = r.hits / r.played;
  const tone = isToss(r) ? "text-foreground" : rateTone(p, r.played);
  return (
    <span className={cn("font-condensed text-body font-label tabular-nums", tone)}>
      {rateText(p, r.played)}{r.played >= MIN_TONE_GAMES ? <span className="font-copy text-muted-foreground"> · {r.played}</span> : null}
    </span>
  );
}

export function FancyGround({ r }: { r: any }) {
  if (isToss(r)) return r.vsOpp || r.atGround ? <span className="grid min-w-0 text-caption text-muted-foreground">{r.vsOpp ? <TruncTip text={`vs ${r.vsOpp.opp} · ${wonOf(r.vsOpp)}`} /> : null}{r.atGround ? <TruncTip text={`Ground · ${wonOf(r.atGround)}`} /> : null}</span> : null;
  const at = r.at;
  if (!at?.n) return null;
  const side = at.side === "under" ? "Under" : "Over";
  return <span className="truncate text-caption text-muted-foreground">Ground · {side} ({at.n})</span>;
}

/** Compact scan item (shared grid with PropLines compact). VOID replaces MiniBars (same as Not in XI on props). `inset`: nested in a padded card — drop row gutter so padding is not doubled. `onOpen` opens the market; a live session passes it when the page can show that session. */
export function CompactFancyItem({ r, onOpen, active, sub, standing, inset, linePhase }: {
  r: any; onOpen?: () => void; active?: boolean; sub?: string; standing?: Standing | null; inset?: boolean; linePhase?: LinePhase;
}) {
  const mark = standing ?? r.standing;
  const toss = isToss(r);
  const voided = !toss && mark?.state === "void";
  const badge = fancyInPlayBadge(r, linePhase);
  const className = cn(SCAN_ROW_GRID, inset && "px-0", "text-left", onOpen && "transition-colors active:bg-card", active && "bg-card");
  const body = (
    <>
      {r.team
        ? <TeamBadge name={r.team} size="md" className="size-control" />
        : <span className="grid size-control place-items-center rounded-full bg-secondary text-muted-foreground" aria-hidden><ChartBarIcon className="size-5" /></span>}
      <span className="grid min-w-0 gap-hair">
        <span className="flex min-w-0 flex-wrap items-center gap-x-tight gap-y-hair">
          <span className="line-clamp-2 min-w-0 text-body font-emphasis leading-snug">{r.label}</span>
          {!r.live && r.moved ? <span className="shrink-0"><LineMove from={r.moved.from} line={r.moved.to} /></span> : null}
        </span>
        {toss && !sub && tossSub(r) ? <TruncTip text={tossSub(r)} className="text-footnote text-muted-foreground" /> : sub ? <span className="truncate text-footnote text-muted-foreground">{sub}</span> : null}
        {r.live ? (
          <span className="flex min-w-0 items-center gap-tight">
            {!voided && !r.pick ? <FancyLineMeta r={r} standing={mark} /> : null}
            {badge ? <span className="shrink-0">{badge}</span> : null}
          </span>
        ) : toss ? <TossMeta r={r} /> : !voided && !r.pick ? <FancyLineMeta r={r} standing={mark} /> : null}
      </span>
      {voided || toss || r.outcome ? <span className={SCAN_FIGURE_GAP} aria-hidden /> : <ScanFigure label="Hit" p={r.played ? r.hits / r.played : null} n={r.played || 0} edge={r.edge} out={r.alt} />}
      {toss ? (
        r.form?.length ? <FormChips compact results={r.form.slice(-5)} /> : <MiniBarsSlot><span className="text-caption text-muted-foreground">–</span></MiniBarsSlot>
      ) : r.outcome ? (
        <MiniBarsSlot>
          <StatusLabel tone={r.outcome.tone} surface="outline">{r.outcome.text}</StatusLabel>
        </MiniBarsSlot>
      ) : voided ? (
        <MiniBarsSlot>
          <StatusLabel tone="void" surface="outline" />
        </MiniBarsSlot>
      ) : r.bare ? (
        <MiniBarsSlot><span className="text-caption text-muted-foreground">–</span></MiniBarsSlot>
      ) : (
        <MiniBars last={r.last || []} line={r.line} max={r.max} />
      )}
    </>
  );
  if (onOpen) {
    return <button type="button" onClick={onOpen} aria-label={`Open ${r.label}`} className={className}>{body}</button>;
  }
  return <div className={className}>{body}</div>;
}

function CompactFancyList({ rows, onOpen, standingOf, activeOf, subOf, afterRow, bleed = true, inset, linePhase }: {
  rows: any[];
  onOpen: (r: any) => void;
  standingOf?: (r: any) => Standing | null | undefined;
  activeOf?: (r: any) => boolean;
  subOf?: (r: any) => string | undefined;
  afterRow?: (r: any) => ReactNode;
  bleed?: boolean;
  inset?: boolean;
  linePhase?: LinePhase;
}) {
  const flush = inset ?? !bleed;
  return (
    <ul className={bleed ? "-mx-gutter" : undefined}>
      {rows.map((r) => (
        <li key={rowKey(r)} className="border-t border-hairline first:border-t-0">
          <CompactFancyItem r={r} onOpen={r.static ? undefined : () => onOpen(r)} active={activeOf?.(r)} sub={subOf?.(r)} standing={standingOf?.(r) ?? r.standing} inset={flush} linePhase={linePhase} />
          {afterRow?.(r)}
        </li>
      ))}
    </ul>
  );
}

const TH_BASE = "h-auto py-tight text-left label-cap text-footnote font-label text-muted-foreground whitespace-nowrap";
const TD_START = "py-snug pl-gutter pr-snug";
const TD_MID = "px-snug py-snug";
const TD_END = "py-snug pl-snug pr-gutter";

function DenseFancyTable({ rows, onOpen, standingOf, subOf, afterRow, linePhase }: {
  rows: any[];
  onOpen: (r: any) => void;
  standingOf?: (r: any) => Standing | null | undefined;
  subOf?: (r: any) => string | undefined;
  afterRow?: (r: any) => ReactNode;
  linePhase?: LinePhase;
}) {
  return (
    <div className="-mx-gutter overflow-x-auto">
      <table className="w-full min-w-[40rem] border-collapse text-callout">
        <thead>
          <tr className="border-b border-hairline">
            <th className={cn(TH_BASE, "pl-[calc(var(--gutter)+var(--control)+var(--spacing-snug))] pr-snug")}>Lines</th>
            <th className={cn(TH_BASE, "px-snug")}>L10 chart</th>
            <th className={cn(TH_BASE, "px-snug")}>Over / under</th>
            <th className={cn(TH_BASE, "px-snug")}>Hit rate</th>
            <th className={cn(TH_BASE, "px-snug")}>Ground</th>
            <th className={cn(TH_BASE, "text-right pl-snug pr-gutter")}>Model edge</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const mark = standingOf?.(r) ?? r.standing;
            const voided = mark?.state === "void";
            const edgeTone = r.edge == null || r.alt ? "text-muted-foreground" : r.edge > 0 ? "text-primary" : "text-miss";
            const badge = fancyInPlayBadge(r, linePhase);
            return (
              <tr key={rowKey(r)} className={cn("border-b border-hairline last:border-b-0", !r.static && "cursor-pointer hover:bg-surface-hover")} onClick={r.static ? undefined : () => onOpen(r)}>
                <td className={TD_START}>
                  <span className="flex min-w-0 items-start gap-snug">
                    {r.team
                      ? <TeamBadge name={r.team} size="md" className="size-control shrink-0" />
                      : <span className="grid size-control shrink-0 place-items-center rounded-full bg-secondary text-muted-foreground" aria-hidden><ChartBarIcon className="size-5" /></span>}
                    <span className="grid min-w-0 flex-1 gap-hair">
                      <span className="flex min-w-0 items-center gap-tight text-body font-emphasis leading-snug">
                        <span className="min-w-0 truncate">{r.label}</span>
                        {badge || (!r.live && r.moved ? <LineMove from={r.moved.from} line={r.moved.to} /> : null)}
                      </span>
                      {subOf?.(r) ? <span className="truncate text-footnote text-muted-foreground">{subOf(r)}</span> : null}
                      {isToss(r) ? <TossMeta r={r} /> : !voided && !r.pick ? <FancyLineMeta r={r} standing={mark} /> : null}
                      {afterRow?.(r)}
                    </span>
                  </span>
                </td>
                <td className={TD_MID}>
                  {isToss(r) ? (
                    r.form?.length ? <FormChips compact results={r.form} /> : <span className="text-muted-foreground">–</span>
                  ) : voided ? (
                    <MiniBarsSlot>
                      <StatusLabel tone="void" surface="outline" />
                    </MiniBarsSlot>
                  ) : r.bare ? null : (
                    <MiniBars last={r.last || []} line={r.line} max={r.max} />
                  )}
                </td>
                <td className={cn(TD_MID, "font-condensed text-title font-emphasis tabular-nums", r.live && r.held && "opacity-60")}>
                  {r.pick ? null : r.over != null && r.over > 1 ? <Tick quiet value={r.over}>{odds(r.over)}</Tick> : "–"}
                  {r.under != null && r.under > 1 ? <span className="ml-snug text-callout font-label text-muted-foreground">U {odds(r.under)}</span> : null}
                </td>
                <td className={TD_MID}>{r.bare ? null : <FancyHitRate r={r} />}</td>
                <td className={TD_MID}>{r.bare ? null : <FancyGround r={r} />}</td>
                <td className={cn(TD_END, "text-right font-condensed text-title font-emphasis tabular-nums", edgeTone)}>
                  {isToss(r) || r.bare ? null : r.edge == null || r.alt ? "–" : (
                    <>
                      <span>{`${r.edge > 0 ? "+" : ""}${(r.edge * 100).toFixed(1)}`}</span>
                      <span className="block label-cap text-caption font-label text-muted-foreground">{edgeTag(r.edge, r.side)}</span>
                    </>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * One fancy-line surface: compact scan below `lg`, dense research table from `lg` when `density=auto`.
 * `/fancy` CardGrid stays compact (dense needs a full page). Phone sections bleed the hairlines; `md` panels pass `inset`.
 */
export function FancyLines({
  rows, onOpen, standingOf, activeOf, subOf, afterRow, density = "auto", bleed = true, inset, linePhase,
}: {
  rows: any[];
  onOpen: (r: any) => void;
  standingOf?: (r: any) => Standing | null | undefined;
  activeOf?: (r: any) => boolean;
  subOf?: (r: any) => string | undefined;
  afterRow?: (r: any) => ReactNode;
  density?: FancyLinesDensity;
  /** Page-edge bleed (`-mx-gutter` on the list). */
  bleed?: boolean;
  /** Drop row `px-gutter` (padded card). Defaults to `!bleed`. Phone full-bleed sections use `bleed={false} inset={false}` so hairlines meet the edge while copy keeps the gutter. */
  inset?: boolean;
  /** When set to `inplay`, hide In play line (Suspended still shows). */
  linePhase?: LinePhase;
}) {
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  const { shown, folded } = foldFancy(rows);
  const listed = all ? [...shown, ...folded] : shown;
  const showCompact = density === "auto" || density === "compact";
  const showDense = density === "auto" || density === "dense";
  return (
    <>
      {showCompact ? (
        <div className={density === "auto" ? "lg:hidden" : undefined}>
          <CompactFancyList rows={listed} onOpen={onOpen} standingOf={standingOf} activeOf={activeOf} subOf={subOf} afterRow={afterRow} bleed={bleed} inset={inset} linePhase={linePhase} />
        </div>
      ) : null}
      {showDense ? (
        <div className={cn(density === "auto" ? "hidden lg:block" : undefined, !bleed && density !== "auto" && "overflow-x-auto")}>
          <DenseFancyTable rows={listed} onOpen={onOpen} standingOf={standingOf} subOf={subOf} afterRow={afterRow} linePhase={linePhase} />
        </div>
      ) : null}
      {folded.length ? (
        <div className="flex justify-center py-snug">
          <Button variant="secondary" className="rounded-full" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? "Show fewer" : `${folded.length} more line${folded.length > 1 ? "s" : ""}`}
          </Button>
        </div>
      ) : null}
    </>
  );
}

/** @deprecated Prefer `FancyLines` / `CompactFancyItem`. Single button for mixed Home lists. */
export function OverviewRow({ r, onOpen, active, sub, standing }: { r: any; onOpen: () => void; active?: boolean; sub?: string; standing?: Standing | null }) {
  return <CompactFancyItem r={r} onOpen={onOpen} active={active} sub={sub} standing={standing} />;
}
