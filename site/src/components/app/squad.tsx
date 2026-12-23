/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { SQUAD_GROUPS, filterSquad, squadCounts, squadPlayers, squadRows } from "@cricket/engine/squad.js";
import { FORMATS } from "@cricket/engine/util.js";
import { loadJson, useData } from "@/lib/data";
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { EmptyState } from "./empty-state";
import { PillGroup } from "./pill-group";
import { PlayerBadge } from "./badges";
import { PlayerName } from "./player-name";
import { TeamPhaseHeat } from "./phase-heat";
import { useKept } from "@/lib/use-kept";

/** A team's squad, as the reference app shows it on tapping a team: All / Bat / Bowl / AR chips with counts, then the regulars of the format (most recent games first) with their role. The app's `SquadList` twin. */
export function Squad({ teamIdx, fmt }: { teamIdx: number; fmt: string }) {
  const { store } = useData();
  const profiles = useQuery({ queryKey: ["profiles"], queryFn: () => loadJson("/data/profiles.json"), staleTime: 60 * 60_000 }).data;
  const [group, setGroup] = useKept("squad-role", "all");
  const rows = useMemo(
    () => squadRows(squadPlayers(store, teamIdx, FORMATS.indexOf(fmt)), { idOf: (p: number) => store.P.id[p], nameOf: (p: number) => store.playerName?.(p) ?? "", profiles }),
    [store, teamIdx, fmt, profiles],
  );
  if (!rows.length) return <EmptyState title="No squad yet" body={`No recent ${fmt} players for this team.`} />;
  const counts: Record<string, number> = squadCounts(rows);
  const shown = filterSquad(rows, group);
  return (
    <div className="flex flex-col gap-snug">
      <TeamPhaseHeat store={store} teamIdx={teamIdx} fmt={fmt} />
      <PillGroup chips layoutId="squad-role" label="Role" value={group} onChange={setGroup} items={(SQUAD_GROUPS as string[][]).map(([id, label]) => [id, `${label} ${counts[id]}`])} />
      <ul className="-mx-4 sm:mx-0">
        {shown.map((r: any) => (
          <li key={r.p} className="relative after:absolute after:bottom-0 after:left-[calc(var(--gutter)+3.5rem)] after:right-0 after:h-px after:bg-hairline last:after:hidden">
            <Item asChild size="sm" className="rounded-none border-0 px-gutter py-snug transition-colors active:bg-card">
              <Link to={`/player/${r.p}`}>
                <ItemMedia><PlayerBadge idx={r.p} size="md" /></ItemMedia>
                <ItemContent className="min-w-0 gap-hair">
                  <ItemTitle className="max-w-full"><span className="truncate"><PlayerName idx={r.p} /></span></ItemTitle>
                  {r.detail ? <ItemDescription className="truncate text-footnote">{r.detail}</ItemDescription> : null}
                </ItemContent>
              </Link>
            </Item>
          </li>
        ))}
      </ul>
    </div>
  );
}
