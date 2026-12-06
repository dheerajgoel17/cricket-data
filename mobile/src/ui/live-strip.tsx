import { StyleSheet, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { fixturesQuery, linesQuery } from "@/lib/queries";
import { liveStrip } from "@/lib/live-strip";
import { fixturePath, push } from "@/lib/nav";
import { useLive } from "@/lib/use-live";
import { Glass } from "@/ui/glass";
import { LiveDot } from "@/ui/motion";
import { Press } from "@/ui/press";
import { Text } from "@/ui/text";
import { color, space, t, TAB_BAR_HEIGHT } from "@/ui/tokens";

const H = 40;

/** The live match strip above the dock: the match in play, both scores, a tap opens it. Glass on iOS 26, the solid control surface elsewhere. Shows nothing when no match is in play. */
export function LiveStrip({ bottom }: { bottom: number }) {
  const live = useLive(), fx = useQuery(fixturesQuery), lines = useQuery(linesQuery);
  const s = liveStrip(live.data, fx.data, lines.data);
  if (!s) return null;
  const label = s.sides.map((x) => `${x.name} ${x.score}`.trim()).join(", ");
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: bottom + TAB_BAR_HEIGHT + space.snug }]}>
      <Press accessibilityRole="button" accessibilityLabel={`Live: ${label}. Open match`} onPress={() => push(fixturePath(s.id))}>
        <Glass radius={H / 2} style={styles.pill} fallback={{ backgroundColor: color.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color["control-ring"] }}>
          <LiveDot />
          <Text numberOfLines={1} style={styles.text}>{s.sides.map((x) => `${x.name.slice(0, 3).toUpperCase()} ${x.score}`.trim()).join("  ·  ")}</Text>
          {s.more ? <Text style={styles.more}>+{s.more}</Text> : null}
        </Glass>
      </Press>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, alignItems: "center", zIndex: 9 },
  pill: { height: H, flexDirection: "row", alignItems: "center", gap: space.snug, paddingHorizontal: space.gutter },
  text: { ...t.captionLabel, color: color.foreground },
  more: { ...t.captionLabel, color: color["muted-foreground"] },
});
