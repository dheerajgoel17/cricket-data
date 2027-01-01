/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState, type ReactNode } from "react";
import { teamForm } from "@cricket/engine/form.js";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { SQUAD_GROUPS, filterSquad, squadCounts, squadFigures, squadPlayers, squadRows } from "@cricket/engine/squad.js";
import { FORMATS } from "@cricket/engine/util.js";
import { loadJson, useData } from "@/lib/data";
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { EmptyState } from "./empty-state";
import { Section } from "./page";
import { PillGroup } from "./pill-group";
import { PlayerBadge } from "./badges";
import { PlayerName } from "./player-name";
import { TeamPhaseHeat } from "./phase-heat";
import { useKept } from "@/lib/use-kept";

/** Matches behind the team page's record, leaders and squad figures. */
export const TEAM_WINDOW = 20;

/** Runs and wickets of the squad for this side over its last `TEAM_WINDOW` matches of the format (engine `squadFigures`). */
export function useSquadFigures(teamIdx: number, fmt: string) {
  const { store } = useData();
  return useQuery({
    queryKey: ["squad-figures", teamIdx, fmt],
    queryFn: () => squadFigures(store, teamIdx, squadPlayers(store, teamIdx, FORMATS.indexOf(fmt)), teamForm(store, teamIdx, FORMATS.indexOf(fmt), TEAM_WINDOW).map((g: any) => g.m)) as Promise<Map<number, any>>,
    staleTime: 60 * 60_000,
  });
}

/** The figure a squad row ends with: wickets for a bowler, runs for the rest; an all-rounder shows both. */
function SquadFigure({ f, group }: { f: any; group: string | null }) {
  const parts: [ReactNode, string][] = group === "bowl" ? [[f?.wkts ?? "–", "wkts"]] : group === "ar" ? [[f?.runs ?? "–", "runs"], [f?.wkts ?? "–", "wkts"]] : [[f?.runs ?? "–", "runs"]];
  return <ItemActions className="gap-stack">{parts.map(([v, k]) => <span key={k} className="grid min-w-9 justify-items-end"><b className="num-cond text-metric font-emphasis leading-none">{v}</b><span className="text-caption text-muted-foreground">{k}</span></span>)}</ItemActions>;
}

/** A team's squad, as the reference app shows it on tapping a team: All / Bat / Bowl / AR chips with counts, then the regulars of the format (most recent games first) with their role. The app's `SquadList` twin. */
export function Squad({ teamIdx, fmt }: { teamIdx: number; fmt: string }) {
  const { store } = useData();
  const profiles = useQuery({ queryKey: ["profiles"], queryFn: () => loadJson("/data/profiles.json"), staleTime: 60 * 60_000 }).data;
  const [group, setGroup] = useKept("squad-role", "all");
  const rows = useMemo(
    () => squadRows(squadPlayers(store, teamIdx, FORMATS.indexOf(fmt)), { idOf: (p: number) => store.P.id[p], nameOf: (p: number) => store.playerName?.(p) ?? "", profiles }),
    [store, teamIdx, fmt, profiles],
  );
  const figures = useSquadFigures(teamIdx, fmt).data;
  if (!rows.length) return <EmptyState title="No squad yet" body={`No recent ${fmt} players for this team.`} />;
  const counts: Record<string, number> = squadCounts(rows);
  // who has played this format lately comes first: the list also holds regulars of the other formats
  const lately = (r: any) => (figures?.has(r.p) ? 0 : 1);
  const shown = [...filterSquad(rows, group)].sort((x: any, y: any) => lately(x) - lately(y));
  return (
    <div className="flex flex-col gap-stack">
      <Section title="Squad" count={shown.length} aside={<PillGroup segmented layoutId="squad-role" label="Role" value={group} onChange={setGroup} items={(SQUAD_GROUPS as string[][]).filter(([id]) => counts[id]).map(([id, label]) => [id, label])} />}>
      <ul className="-mx-gutter overflow-hidden sm:mx-0 sm:rounded-2xl sm:bg-card lg:grid lg:grid-cols-2">
        {shown.map((r: any) => (
          <li key={r.p} className="relative after:absolute after:bottom-0 after:left-[calc(var(--gutter)+3.5rem)] after:right-0 after:h-px after:bg-hairline last:after:hidden">
            <Item asChild size="sm" className="rounded-none border-0 px-gutter py-snug transition-colors active:bg-card">
              <Link to={store.playerPath(r.p)}>
                <ItemMedia><PlayerBadge idx={r.p} size="md" /></ItemMedia>
                <ItemContent className="min-w-0 gap-hair">
                  <ItemTitle className="max-w-full"><span className="truncate"><PlayerName idx={r.p} /></span></ItemTitle>
                  {r.detail ? <ItemDescription className="truncate text-footnote">{r.detail}</ItemDescription> : null}
                </ItemContent>
                {figures ? <SquadFigure f={figures?.get(r.p)} group={r.group} /> : null}
              </Link>
            </Item>
          </li>
        ))}
      </ul>
      {figures?.size ? <p className="text-footnote text-muted-foreground">Runs and wickets for this side in its last {TEAM_WINDOW} {fmt} matches.</p> : null}
      </Section>
      <TeamPhaseHeat store={store} teamIdx={teamIdx} fmt={fmt} />
    </div>
  );
}
