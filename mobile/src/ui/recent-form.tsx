/* eslint-disable @typescript-eslint/no-explicit-any */
import { StyleSheet, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { shortDate } from "@site/lib/format";
import { formFixture, historyLink } from "@site/lib/ground";
import { openFixture } from "@/lib/nav";
import { fixturesQuery } from "@/lib/queries";
import { Press } from "@/ui/press";
import { TeamBadge } from "@/ui/team-badge";
import { Text } from "@/ui/text";
import { color, font, space, type, tint, radius, t, d, w } from "@/ui/tokens";
import { EmptyState } from "@/ui/empty-state";

const CHIP: Record<string, string> = { W: color.primary, L: color.miss, T: color["muted-foreground"], D: color["muted-foreground"], NR: color["muted-foreground"] };
const WORD: Record<string, string> = { W: "Won", L: "Lost", T: "Tied", D: "Drawn", NR: "No result" };

/** W / L / NR chips, oldest to newest; full size underlines the latest, compact is the closed row's size. */
export function FormChips({ results, compact }: { results: string[]; compact?: boolean }) {
  const s = compact ? 20 : 28;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: compact ? 3 : 6 }} accessibilityLabel={`Recent results, oldest first: ${results.map((r) => WORD[r]).join(", ")}`}>
      {results.map((r, i) => (
        <View key={i} style={{ alignItems: "center", gap: 3 }}>
          <View style={{ width: s, height: s, borderRadius: 7, backgroundColor: CHIP[r], alignItems: "center", justifyContent: "center" }}><Text style={[styles.chipText, { fontSize: compact ? 10.5 : 12 }]}>{r}</Text></View>
          {!compact ? <View style={{ width: 18, height: 2, borderRadius: 1, backgroundColor: i === results.length - 1 ? tint.white(0.6) : "transparent" }} /> : null}
        </View>
      ))}
    </View>
  );
}

/** The closed row's right side: each side's last three results. */
export function FormHeadline({ forms }: { forms: { name: string; idx: number; games: any[] }[] }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.snug, maxWidth: "70%" }}>
      {forms.filter((f) => f.games.length).map(({ name, idx, games }) => (
        <View key={idx} style={{ flexDirection: "row", alignItems: "center", gap: space.hair }}><TeamBadge name={name} size={20} /><FormChips compact results={games.map((g) => g.result)} /></View>
      ))}
    </View>
  );
}

/** One side's last games, newest first (result, opponent, date, scores). A row opens that game's match page, as on the site. */
export function FormGames({ games, store, team, inset }: { games: any[]; store: any; /** The team whose games these are. */ team: number; inset?: boolean }) {
  const fixtures = useQuery(fixturesQuery).data;
  return (
    <>
          {[...games].reverse().map((g) => (
            <Press key={g.m} scale={0.98} onPress={() => openFixture({ id: formFixture(fixtures, g, team, store.M?.f?.[g.m])?.id ?? historyLink(store, g.m) })} accessibilityRole="link" style={[styles.game, inset && { paddingHorizontal: space.gutter }]}>
              <View style={[styles.mark, { backgroundColor: CHIP[g.result] }]}><Text style={styles.chipText}>{g.result}</Text></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.vs} numberOfLines={1}>vs {store.teamName(g.opp)}</Text>
                <Text style={styles.muted} numberOfLines={1}>{shortDate(g.date)}{g.event != null && store.events[g.event] ? ` · ${store.events[g.event]}` : ""}</Text>
              </View>
              <View style={{ alignItems: "flex-end" }}><Text style={styles.own}>{g.own ?? "–"}</Text><Text style={styles.muted}>{g.theirs ?? "–"}</Text></View>
            </Press>
          ))}
    </>
  );
}

/** Last results in this format, newest first under each side (the site's `RecentForm`). */
export function RecentForm({ forms, store, fmt }: { forms: { name: string; idx: number; games: any[] }[]; store: any; fmt: string }) {
  return (
    <View accessibilityLabel="Recent form" style={{ paddingBottom: space.snug }}>
      {forms.map(({ name, idx, games }) => (
        <View key={idx}>
          <View style={styles.team}>
            <TeamBadge name={name} size={28} />
            <Text style={styles.teamName} numberOfLines={1}>{name}</Text>
            {games.length ? <FormChips results={games.map((g) => g.result)} /> : <EmptyState compact title={`No ${fmt} results`} />}
          </View>
          <FormGames games={games} store={store} team={idx} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  chipText: { ...w.strong, color: color["primary-foreground"] },
  team: { flexDirection: "row", alignItems: "center", gap: space.snug, paddingVertical: space.snug },
  teamName: { ...t.calloutLabel, color: color.foreground, flex: 1 },
  game: { flexDirection: "row", alignItems: "center", gap: space.snug, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline, paddingVertical: space.snug },
  mark: { width: 28, height: 28, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  vs: { ...t.calloutLabel, color: color.foreground },
  muted: { ...type.footnote, color: color["muted-foreground"] },
  own: { ...d.footnote, color: color.foreground },
});
