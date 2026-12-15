/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { SQUAD_GROUPS, filterSquad, squadCounts, squadPlayers, squadRows } from "@cricket/engine/squad.js";
import { FORMATS } from "@cricket/engine/util.js";
import { useQuery } from "@tanstack/react-query";
import { push } from "@/lib/nav";
import { playerLabel } from "@/lib/player-label";
import { profilesQuery } from "@/lib/queries";
import { useStore } from "@/lib/use-store";
import { Chips, ChipsEdge, filterBar } from "@/ui/chips";
import { EmptyState } from "@/ui/empty-state";
import { PlayerAvatar } from "@/ui/player-avatar";
import { Press } from "@/ui/press";
import { Text } from "@/ui/text";
import { color, control, space, state, t, type } from "@/ui/tokens";
import { TeamPhaseHeat } from "@/ui/phase-heat";

/**
 * A team's squad, as the reference app shows it when you tap a team: All / Bat / Bowl / AR chips with counts, then the regulars of the format (most recent games first) with their role.
 * Players come from the stats store (the team's last fixtures in the format), roles from the profiles table; a player without a profile is in All with no role line.
 */
export function SquadList({ teamIdx, fmt }: { teamIdx: number; fmt: string }) {
  const stats = useStore();
  const store: any = stats.data?.store, names = stats.data?.names;
  const profiles = useQuery(profilesQuery).data;
  const [group, setGroup] = useState("all");
  const rows = useMemo(() => {
    if (!store?.M) return [];
    return squadRows(squadPlayers(store, teamIdx, FORMATS.indexOf(fmt)), { idOf: (p: number) => store.P.id[p], nameOf: (p: number) => playerLabel(store, names, p), profiles });
  }, [store, names, teamIdx, fmt, profiles]);
  const counts = squadCounts(rows);
  const shown = filterSquad(rows, group);
  if (!rows.length) return <EmptyState compact title="No squad yet" body={`No recent ${fmt} players for this team.`} />;
  return (
    <View>
      {store ? <TeamPhaseHeat store={store} teamIdx={teamIdx} fmt={fmt} /> : null}
      <View style={styles.wrap}>
      <View style={filterBar.row}>
        <ChipsEdge><Chips flush items={(SQUAD_GROUPS as string[][]).map(([id, label]) => [id, label, counts[id as keyof typeof counts]] as [string, string, number])} value={group} onChange={setGroup} /></ChipsEdge>
      </View>
      {shown.map((r: any, i: number) => (
        <Press key={r.p} scale={1} onPress={() => push(`/player/${r.p}`)} accessibilityRole="link" accessibilityLabel={r.detail ? `${r.name}, ${r.detail}` : r.name}
          style={({ pressed }) => [styles.row, i > 0 && styles.sep, pressed && state.pressed]}>
          <PlayerAvatar pid={r.pid} team={store.teamName(teamIdx)} size={control} name={r.name} />
          <View style={styles.text}>
            <Text style={styles.name} numberOfLines={1}>{r.name}</Text>
            {r.detail ? <Text style={styles.role} numberOfLines={1}>{r.detail}</Text> : null}
          </View>
        </Press>
      ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: -space.gutter },
  row: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: space.snug, paddingHorizontal: space.gutter, paddingVertical: space.snug },
  sep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline },
  text: { flex: 1, minWidth: 0, gap: space.hair },
  name: { ...t.bodyStrong, color: color.foreground },
  role: { ...type.footnote, color: color["muted-foreground"] },
});
