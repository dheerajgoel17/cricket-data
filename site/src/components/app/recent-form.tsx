/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState } from "react";
import { ChevronDownIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { Link } from "react-router-dom";
import { teamForm } from "@cricket/engine/form.js";
import { FORMATS } from "@cricket/engine/util.js";
import { useData } from "@/lib/data";
import { useFixtures } from "@/hooks/useEngine";
import { tossLine } from "@/lib/toss-line";
import { FactRows } from "./page";
import { shortDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { TeamBadge } from "./badges";

const CHIP: Record<string, string> = { W: "bg-hit text-primary-foreground", L: "bg-miss text-primary-foreground", T: "bg-muted-foreground text-primary-foreground", D: "bg-muted-foreground text-primary-foreground", NR: "bg-muted-foreground text-primary-foreground" };
const WORD: Record<string, string> = { W: "Won", L: "Lost", T: "Tied", D: "Drawn", NR: "No result" };
/** Closed row: last 3 so both sides fit on a phone; the open body is still last 5. */
const HEADLINE_N = 3;

/** W / L / NR chips, oldest to newest. Full size underlines the latest; compact is the closed-row size. */
export function FormChips({ results, className, compact }: { results: string[]; className?: string; compact?: boolean }) {
  return (
    <div className={cn("flex items-center", compact ? "shrink-0 gap-hair" : "gap-tight", className)} role="img" aria-label={`Recent results, oldest first: ${results.map((r) => WORD[r]).join(", ")}`}>
      {results.map((r, i) => (
        <span key={i} className={cn("grid shrink-0 justify-items-center", !compact && "gap-hair")}>
          <span className={cn("grid place-items-center rounded-md font-emphasis", compact ? "size-5 text-caption" : "size-7 text-footnote", CHIP[r])}>{r}</span>
          {!compact && <span className={cn("h-0.5 w-5 rounded-full", i === results.length - 1 ? "bg-foreground/60" : "bg-transparent")} />}
        </span>))}
    </div>
  );
}

/** Closed accordion row: last 3 W/L chips per side. */
export function FormHeadline({ teams, fmt }: { teams: [string, number][]; fmt: string }) {
  const { store } = useData();
  const forms = useMemo(() => recentForms(store, teams, fmt, HEADLINE_N), [store, teams, fmt]);
  return (
    <span className="flex min-w-0 flex-1 items-center gap-snug">
      <span className="shrink-0 text-body font-label">Recent form</span>
      <span className="ml-auto flex min-w-0 items-center justify-end gap-snug">
        {forms.filter((f) => f.games.length).map(({ name, idx, games }) => (
          <span key={idx} className="flex shrink-0 items-center gap-tight" title={name}>
            <TeamBadge name={name} size="xs" />
            <FormChips compact results={games.map((g) => g.result)} />
          </span>
        ))}
      </span>
    </span>
  );
}

/** The match page of a past game, when the schedule still carries it: same sides, same format, starting within a day of the game's date. */
export function formFixture(fixtures: any[] | undefined, g: any, team: number, fmt?: number): any {
  const day = Date.parse(`${g.date}T00:00:00Z`);
  return (fixtures || []).find((f) =>
    ((f.a_ix === team && f.b_ix === g.opp) || (f.b_ix === team && f.a_ix === g.opp)) &&
    (fmt == null || !f.fmt || FORMATS.indexOf(f.fmt) === fmt) &&
    Math.abs(Date.parse(`${String(f.start || f.date).slice(0, 10)}T00:00:00Z`) - day) <= 36e5 * 36);
}

const rowCls = "flex w-full items-center gap-snug px-gutter py-snug text-left outline-none transition-colors hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:bg-accent";

/**
 * Last games newest-first (result chip · vs · date · scores). A row opens that game's match page; a game the schedule no longer carries opens its own details
 * in place (innings, toss, ground). Never the opponent's team page. Used by Preview and the team page.
 */
export function FormGames({ games, store, team, className }: { games: any[]; store: any; /** The team whose games these are. */ team: number; className?: string }) {
  const fixtures = useFixtures().data;
  const [open, setOpen] = useState<number | null>(null);
  return (
    <ul className={className}>
      {[...games].reverse().map((g) => {
        const fx = formFixture(fixtures, g, team, store.M?.f?.[g.m]);
        const body = (
          <>
            <span className={cn("grid size-7 shrink-0 place-items-center rounded-md text-footnote font-emphasis", CHIP[g.result])} aria-label={WORD[g.result]}>{g.result}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-callout font-label">vs {store.teamName(g.opp)}</span>
              <span className="block truncate text-footnote text-muted-foreground">{shortDate(g.date)}{g.event != null && store.events[g.event] ? ` · ${store.events[g.event]}` : ""}</span>
            </span>
            <span className="shrink-0 text-right text-footnote tabular-nums text-muted-foreground"><span className="block font-label text-foreground">{g.own ?? "–"}</span><span className="block">{g.theirs ?? "–"}</span></span>
          </>
        );
        return (
          <li key={g.m} className="border-t border-hairline">
            {fx ? (
              <Link to={`/fixture/${fx.id}`} className={rowCls}>{body}<ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden /></Link>
            ) : (
              <>
                <button type="button" aria-expanded={open === g.m} onClick={() => setOpen(open === g.m ? null : g.m)} className={rowCls}>
                  {body}<ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", open === g.m && "rotate-180")} aria-hidden />
                </button>
                {open === g.m ? <GameDetail store={store} m={g.m} /> : null}
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** What the data holds for one past game: each innings in order, the toss and the ground. */
function GameDetail({ store, m }: { store: any; m: number }) {
  const M = store.M;
  const inns: any[] = M.inn?.[m] || [];
  const toss = tossLine(store, m);
  const ground = M.v?.[m] >= 0 ? store.venueName(M.v[m]) : "";
  const rows: [string, string][] = [
    ...inns.map((i, k): [string, string] => [`${store.teamName(i[0])}${inns.some((o, j) => j !== k && o[0] === i[0]) ? ` · ${inns.slice(0, k + 1).filter((o) => o[0] === i[0]).length === 1 ? "1st" : "2nd"}` : ""}`, `${i[1]}/${i[2]}`]),
    ...(toss ? [["Toss", toss] as [string, string]] : []),
    ...(ground ? [["Ground", ground] as [string, string]] : []),
  ];
  return <FactRows rows={rows} className="bg-surface-raised" />;
}

/** Last results in this format (never mixed). Body only — the fixture accordion wraps the heading. */
export function RecentForm({ teams, fmt }: { teams: [string, number][]; fmt: string }) {
  const { store } = useData();
  const forms = useMemo(() => recentForms(store, teams, fmt), [store, teams, fmt]);
  if (!forms.some((f) => f.games.length)) return null;
  return (
    <div className="grid gap-stack lg:grid-cols-2 lg:items-start" aria-label="Recent form">
      {forms.map(({ name, idx, games }) => (
        <div key={idx} className="-mx-gutter min-w-0 lg:mx-0">
          <div className="flex items-center gap-snug px-gutter py-snug lg:px-0">
            <TeamBadge name={name} size="sm" />
            <span className="min-w-0 flex-1 truncate text-callout font-label">{name}</span>
            {games.length ? <FormChips results={games.map((g) => g.result)} /> : <span className="text-callout text-muted-foreground">No {fmt} results</span>}
          </div>
          {!!games.length && <FormGames games={games} store={store} team={idx} />}
        </div>
      ))}
    </div>
  );
}

export function recentForms(store: any, teams: [string, number][], fmt: string, n = 5) {
  const fmtIdx = FORMATS.indexOf(fmt);
  return teams.filter(([, i]) => i >= 0).map(([name, i]) => ({ name, idx: i, games: teamForm(store, i, fmtIdx, n) as any[] }));
}
