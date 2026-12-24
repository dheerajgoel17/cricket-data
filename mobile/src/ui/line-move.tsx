/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { distinctMoves, fixtureMoves, moveLabel } from "@cricket/engine/lines.js";
import { STATS } from "@cricket/engine/rules.js";
import { Text } from "@/ui/text";
import { HScroll } from "@/ui/h-scroll";
import { color, d, dStrong, icon, radius, space, t, type } from "@/ui/tokens";

export const statLabel = (k: string) => (STATS as any)[k]?.label || k;
const MAX = 6;

/** A book moved this line before the start: an arrow the way it went and the line it left ("↑ was 16.5"), twin of the site's `LineMove`. */
export function LineMove({ from, line }: { from?: number | null; line?: number | null }) {
  if (from == null || line == null || from === line) return null;
  const up = line > from;
  return (
    <View style={styles.mark} accessible accessibilityLabel={`Line moved ${up ? "up" : "down"} from ${from} to ${line}`}>
      <Ionicons name={up ? "arrow-up" : "arrow-down"} size={icon.xs} color={color.amber} />
      <Text style={styles.was}>was {from}</Text>
    </View>
  );
}

/** "Lines moved" strip for a match that has not started: one amber chip per market a book moved, newest first. Nothing when no line moved. */
export function LineMovesStrip({ doc, fx }: { doc: any; fx: any }) {
  const shown = useMemo(() => distinctMoves(fixtureMoves(doc, fx)) as any[], [doc, fx]);
  if (!shown.length) return null;
  return (
    <HScroll contentContainerStyle={styles.strip} accessibilityLabel="Lines that moved before the start">
      {shown.slice(0, MAX).map((m, i) => (
        <View key={i} style={styles.chip} accessible accessibilityLabel={`${moveLabel(m, statLabel)} line moved from ${m.open} to ${m.line}`}>
          <Ionicons name={m.line > m.open ? "arrow-up" : "arrow-down"} size={icon.xs} color={color.amber} />
          <Text style={styles.name} numberOfLines={1}>{moveLabel(m, statLabel)}</Text>
          <Text style={styles.from}>{m.open} →</Text>
          <Text style={styles.to}>{m.line}</Text>
        </View>
      ))}
      {shown.length > MAX ? <Text style={styles.was}>+{shown.length - MAX}</Text> : null}
    </HScroll>
  );
}

const styles = StyleSheet.create({
  mark: { flexDirection: "row", alignItems: "center", gap: space.hair },
  was: { ...type.caption, color: color.amber, fontVariant: ["tabular-nums"] },
  strip: { gap: space.snug, paddingHorizontal: space.gutter, paddingVertical: space.tight, alignItems: "center" },
  // a neutral chip: only the arrow carries the amber, so a row of them does not shout
  chip: { flexDirection: "row", alignItems: "center", gap: space.tight, borderRadius: radius.chip, backgroundColor: color.card, paddingHorizontal: space.snug, paddingVertical: space.tight },
  name: { ...t.captionLabel, color: color.foreground, maxWidth: 160, textTransform: "capitalize" },
  from: { ...d.footnote, color: color["muted-foreground"] },
  to: { ...dStrong.footnote, color: color.foreground },
});
