/* eslint-disable @typescript-eslint/no-explicit-any */
import { StyleSheet, View } from "react-native";
import { Text } from "@/ui/text";
import { ListRow } from "@/ui/list";
import { TeamBadge } from "@/ui/team-badge";
import { dayLabel, hasTime, localTime, city } from "@/lib/format";
import { fixturePath, push } from "@/lib/nav";
import type { UpcomingEvent } from "@/lib/league";
import { color, space, surface, t, d, type } from "@/ui/tokens";

const startOf = (f: any) => new Date(String(f.start).length > 10 ? f.start : `${f.start}T12:00:00Z`);

/** A competition that has not started yet: what the schedule knows (format, first day) and its fixtures, each opening the match page. */
export function UpcomingLeague({ league }: { league: UpcomingEvent }) {
  const list = league.fixtures;
  const first = list[0] ? startOf(list[0]) : null;
  const formats = [...new Set(list.map((f) => f.fmt).filter(Boolean))].join(" · ") || "Cricket";
  return (
    <View style={styles.root}>
      <View style={styles.meta}>
        <Text style={styles.metaText}>{formats} · {list.length} {list.length === 1 ? "fixture" : "fixtures"}{first ? ` · from ${dayLabel(first)}` : ""}</Text>
      </View>
      <View style={styles.card}>
        <View style={styles.head}>
          <Text style={styles.title}>Scheduled matches</Text>
          <Text style={styles.count}>{list.length}</Text>
        </View>
        {list.map((f: any, n: number) => {
          const when = startOf(f), place = city(f.venue);
          return (
            <ListRow
              key={f.id || `${f.a}-${f.b}-${f.start}`}
              first={n === 0}
              left={<TeamBadge name={f.a} size={36} />}
              title={`${f.a} v ${f.b}`}
              sub={`${dayLabel(when)}${hasTime(f) ? ` · ${localTime(when)}` : ""}${place ? ` · ${place}` : ""} · ${f.fmt || "T20"}`}
              onPress={f.id ? () => push(fixturePath(f.id)) : undefined}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.stack },
  meta: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  metaText: { ...type.callout, color: color["muted-foreground"] },
  card: { ...surface.card, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: space.stack, paddingTop: space.snug, paddingBottom: space.tight },
  title: { ...t.bodyLabel, color: color.foreground },
  count: { ...d.footnote, color: color["muted-foreground"] },
});
