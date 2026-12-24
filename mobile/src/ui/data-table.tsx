import { useEffect, useMemo, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { Press } from "@/ui/press";
import { Text } from "@/ui/text";
import { arrowDeg, nextSort, sortableCols, sortedOrder, type SortDir, type SortState, type SortValue } from "@/ui/table-sort";
import { easeOutCubic } from "@/ui/curves";
import { Ionicons } from "@expo/vector-icons";
import { cap, color, font, space, type, t, surface, tint, fs, radius, d, dStrong, w, icon, duration, state } from "@/ui/tokens";

/** Stats tables / game logs on a card in the page margin: no outline and no row rules, the columns already line up (as the scorecard). */
export const TABLE_BLEED = {
  ...surface.card,
  paddingHorizontal: space.snug,
  paddingVertical: space.hair,
  overflow: "hidden",
} as const;

/** A header cell. Sortable ones are a press target with a small arrow that fades in and turns (0° = high-to-low) on the UI thread; the others are plain text. */
function Head({ label, first, flex, dir, onPress }: { label: string; first: boolean; flex: number; dir?: SortDir; onPress?: () => void }) {
  const calm = useReducedMotion();
  const on = useSharedValue(dir ? 1 : 0), deg = useSharedValue(arrowDeg(dir));
  useEffect(() => {
    on.value = calm ? (dir ? 1 : 0) : withTiming(dir ? 1 : 0, { duration: duration.fast, easing: easeOutCubic });
    if (dir) deg.value = calm ? arrowDeg(dir) : withTiming(arrowDeg(dir), { duration: duration.base, easing: easeOutCubic });
  }, [dir, calm, on, deg]);
  const arrow = useAnimatedStyle(() => ({ opacity: on.value, transform: [{ rotate: `${deg.value}deg` }] }));
  const text = <Text style={[styles.head, dir && styles.headOn]} numberOfLines={1}>{label}</Text>;
  const align = first ? "flex-start" : "flex-end";
  if (!onPress) return <View style={{ flex, alignItems: align }}>{text}</View>;
  return (
    <Press scale={1} onPress={onPress} accessibilityRole="button" accessibilityLabel={`Sort by ${label}`} accessibilityState={{ selected: !!dir }}
      hitSlop={{ top: 8, bottom: 8 }} style={[styles.headPress, { flex, justifyContent: align }]}>
      {first ? null : <Animated.Text style={[styles.arrow, arrow]}>▾</Animated.Text>}
      {text}
      {first ? <Animated.Text style={[styles.arrow, arrow]}>▾</Animated.Text> : null}
    </Press>
  );
}

/**
 * A table that fits the width it is given: a header row of small caps, hairlines between rows, the first column left and the numbers right (tabular figures). `flex` weighs the columns (the first one wide by default). `bleed` puts it on a card without row rules (`TABLE_BLEED`).
 * `sortValues` (one value per row and column, same shape as `rows`) turns on sortable headers: tap cycles high-to-low, low-to-high, off (`table-sort.ts`); with none chosen the rows keep the order they come in, so in-play lines stay first. `highlight` is an index into `rows` and follows its row. `onRowPress` makes rows press targets.
 */
export function DataTable({ columns, rows, flex, highlight, bleed, sortValues, onRowPress }: { columns: string[]; rows: ReactNode[][]; flex?: number[]; highlight?: number; bleed?: boolean; sortValues?: SortValue[][]; onRowPress?: (row: number) => void }) {
  const f = (i: number) => flex?.[i] ?? (i === 0 ? 2 : 1);
  const [sort, setSort] = useState<SortState>(null);
  const can = useMemo(() => (sortValues ? sortableCols(sortValues, columns.length) : null), [sortValues, columns.length]);
  const order = useMemo(() => (sortValues ? sortedOrder(sortValues, sort) : rows.map((_, i) => i)), [sortValues, sort, rows]);
  return (
    <View style={bleed ? TABLE_BLEED : undefined}>
      <View style={styles.row}>
        {columns.map((c, i) => (
          <Head key={`${i}${c}`} label={c} first={i === 0} flex={f(i)} dir={sort?.col === i ? sort.dir : undefined}
            onPress={can?.[i] ? () => { void Haptics.selectionAsync(); setSort(nextSort(sort, i)); } : undefined} />
        ))}
      </View>
      {order.map((ri, n) => {
        const r = rows[ri];
        const body = r.map((cell, i) => (
          <View key={i} style={{ flex: f(i), alignItems: i === 0 ? "flex-start" : "flex-end" }}>
            {typeof cell === "string" || typeof cell === "number" ? <Text style={[styles.cell, i === 0 && styles.first]} numberOfLines={i === 0 ? 2 : 1}>{cell}</Text> : cell}
          </View>
        ));
        const box = [styles.row, !bleed && n > 0 && styles.sep, ri === highlight && styles.on];
        return onRowPress
          ? <Press key={ri} scale={1} onPress={() => onRowPress(ri)} accessibilityRole="button" style={({ pressed }) => [box, pressed && state.pressed]}>{body}</Press>
          : <View key={ri} style={box}>{body}</View>;
      })}
    </View>
  );
}

/** A figure in a tinted pill of one width, so a column of them lines up: green from 60%, red to 40%, amber between (the site's hit-rate cell). */
export function Pill({ text, tone, width = 60 }: { text: string; tone: "up" | "down" | "mid" | "none"; width?: number }) {
  const bg = tone === "up" ? tint.primary(0.2) : tone === "down" ? tint.miss(0.2) : tone === "mid" ? tint.amber(0.2) : "transparent";
  const fg = tone === "up" ? color.primary : tone === "down" ? color.miss : tone === "mid" ? color.amber : color["muted-foreground"];
  return <View style={[styles.pill, { width, backgroundColor: bg }]}><Text style={[styles.pillText, { color: fg }]} numberOfLines={1}>{text}</Text></View>;
}

/** A reading note on a card: an info mark, a short title and one dotted point per line (the site's `Note`). */
export function Note({ title, items }: { title: string; items: ReactNode[] }) {
  return (
    <View style={styles.note} accessibilityRole="summary" accessibilityLabel={title}>
      <View style={styles.noteHead}>
        <Ionicons name="information-circle-outline" size={icon.sm} color={color["muted-foreground"]} />
        <Text style={styles.noteTitle}>{title}</Text>
      </View>
      {items.map((t, i) => (
        <View key={i} style={styles.noteRow}>{items.length > 1 ? <View style={styles.noteDot} /> : null}<Text style={styles.noteText}>{t}</Text></View>
      ))}
    </View>
  );
}

/** A small-caps label over a value (the site's `Metric`): the strip of numbers at the top of a player page. */
/** One labelled figure. `compact` is the player page's small grid (a 10 pt label over a 16 pt value, as in the reference app). */
export function Metric({ k, children, sub, tone, text, cols = 3, compact }: { k: string; children: ReactNode; /** A quiet line under the value, aligned to its column. */ sub?: string; tone?: "up" | "down"; text?: boolean; cols?: 2 | 3; compact?: boolean }) {
  return (
    <View style={[styles.metric, cols === 2 && { width: "50%" }, compact && styles.metricSm]}>
      <Text style={styles.metricKey} numberOfLines={1}>{k}</Text>
      <View style={[styles.metricValue, compact && { minHeight: 24 }]}>
        {typeof children === "string" || typeof children === "number"
          ? <Text style={[text ? (compact ? styles.metricTextSm : styles.metricText) : compact ? styles.metricNumSm : styles.metricNum, tone === "up" && { color: color.primary }, tone === "down" && { color: color.miss }]} numberOfLines={text ? 2 : 1}>{children}</Text>
          : children}
      </View>
      {sub ? <Text style={styles.metricSub} numberOfLines={1}>{sub}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", minHeight: 44, gap: space.tight },
  on: { backgroundColor: tint.row, marginHorizontal: -space.tight, paddingHorizontal: space.tight, borderRadius: radius.sm },
  pill: { borderRadius: radius.sm, paddingVertical: 3, alignItems: "center" },
  pillText: { ...w.data, fontSize: fs.body, fontVariant: ["tabular-nums"] },
  sep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline },
  /** Web `TABLE_HEAD` twin: footnote + label-cap (not caption / BOARD_HEAD). */
  head: { ...type.footnote, color: color["muted-foreground"], ...cap },
  headOn: { color: color.foreground },
  headPress: { flexDirection: "row", alignItems: "center", gap: 2, minHeight: 44 },
  arrow: { ...type.footnote, color: color.foreground, lineHeight: 14 },
  cell: { ...d.callout, fontSize: fs.body, color: color.foreground, fontVariant: ["tabular-nums"] },
  first: { ...w.copy, fontSize: fs.callout, lineHeight: 18 },
  note: { ...surface.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color.hairline, padding: space.snug, gap: space.tight },
  noteHead: { flexDirection: "row", alignItems: "center", gap: space.snug },
  noteTitle: { ...t.calloutStrong, color: color.foreground },
  noteRow: { flexDirection: "row", gap: space.snug },
  noteDot: { width: 4, height: 4, borderRadius: 2, marginTop: 7, backgroundColor: tint.white(0.4) },
  noteText: { ...type.footnote, flex: 1, lineHeight: 17, color: color["muted-foreground"] },
  metric: { width: "33.33%", gap: space.hair, paddingRight: space.tight },
  metricSub: { ...type.footnote, color: color["muted-foreground"] },
  metricKey: { ...type.footnote, color: color["muted-foreground"], ...cap },
  metricValue: { minHeight: 24, justifyContent: "center" },
  metricNum: { fontSize: fs.figure, lineHeight: 28, letterSpacing: -0.48, ...w.data, color: color.foreground, fontVariant: ["tabular-nums"] },
  metricText: { ...dStrong.body, fontSize: fs.title, color: color.foreground },
  metricSm: { gap: 2 },
  metricNumSm: { fontSize: fs.metric + 2, lineHeight: 24, letterSpacing: -0.44, ...w.data, color: color.foreground, fontVariant: ["tabular-nums"] },
  metricTextSm: { ...w.data, fontSize: fs.metric + 2, lineHeight: 24, letterSpacing: -0.44, color: color.foreground },
});
