import { useId, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Press } from "@/ui/press";
import { Text } from "@/ui/text";
import * as Haptics from "expo-haptics";
import { odds } from "@site/lib/format";
import { BookBadge } from "@/ui/book-badge";
import { ChevronDown } from "@/ui/icons";
import { cap, color, font, space, type, t, d, w, state, icon } from "@/ui/tokens";

type Priced = { source: string; over: number | null; under: number | null };
export type SubLine = { at: string; line: number; over?: number | null; under?: number | null; score?: string | null; outcome: string; state: string };
const clock = (at: string) => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** The books that are not already shown up front (`shown`: their sources) for one line — "+N books" toggle (web `BookTable` twin). */
export function BookTable({ books, shown }: { books: Priced[]; shown: (string | undefined)[] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const rest = books.filter((b) => !shown.includes(b.source));
  if (!rest.length) return null;
  return (
    <View style={styles.wrap} nativeID={id}>
      <Press
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={open ? "Hide extra books" : `Show ${rest.length} more books`}
        onPress={() => { void Haptics.selectionAsync(); setOpen((v) => !v); }}
        style={({ pressed }) => [styles.toggle, pressed && state.pressed]}
      >
        <Text style={styles.toggleText}>{open ? "Hide" : `+${rest.length} book${rest.length > 1 ? "s" : ""}`}</Text>
        <View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}>
          <ChevronDown size={icon.sm} color={color["muted-foreground"]} />
        </View>
      </Press>
      {open ? (
        <View style={styles.table}>
          <View style={styles.head}>
            <Text style={[styles.headCell, styles.bookCol]}>Book</Text>
            <Text style={styles.headCell}>Over</Text>
            <Text style={styles.headCell}>Under</Text>
          </View>
          {rest.map((b) => (
            <View key={b.source} style={styles.row}>
              <View style={styles.bookCol}><BookBadge source={b.source} /></View>
              <Text style={styles.price}>{odds(b.over)}</Text>
              <Text style={styles.price}>{odds(b.under)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Every line an in-play market moved through, oldest first (web `SubLines` twin). Nothing for a line that never moved. */
export function SubLines({ lines }: { lines?: SubLine[] }) {
  const [open, setOpen] = useState(false);
  if (!lines || lines.length < 2) return null;
  return (
    <View style={styles.subs}>
      <Press
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={open ? "Hide line moves" : `Show ${lines.length} lines`}
        onPress={() => { void Haptics.selectionAsync(); setOpen((v) => !v); }}
        style={({ pressed }) => [styles.toggle, pressed && state.pressed]}
      >
        <Text style={styles.toggleText}>{open ? "Hide" : `${lines.length} lines`}</Text>
        <View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}>
          <ChevronDown size={icon.sm} color={color["muted-foreground"]} />
        </View>
      </Press>
      {open ? (
        <View>
          <View style={styles.subRow}>
            {["Time", "Score", "Line", "Over", "Under", "Result"].map((h, i) => <Text key={h} style={[styles.subHead, SUB_COLS[i]]} numberOfLines={1}>{h}</Text>)}
          </View>
          {lines.map((l) => (
            <View key={l.at} style={styles.subRow}>
              {[clock(l.at), l.score || "–", l.line, odds(l.over ?? null), odds(l.under ?? null), l.state === "open" ? "–" : l.outcome].map((v, i) => (
                <Text key={i} style={[styles.subCell, SUB_COLS[i], (i === 2 || (i === 5 && l.state === "graded")) && styles.subStrong]} numberOfLines={1}>{v}</Text>
              ))}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const SUB_COLS = [{ flex: 1.1 }, { flex: 1.5 }, { flex: 0.9 }, { flex: 0.9 }, { flex: 0.9 }, { flex: 1.5 }];

const styles = StyleSheet.create({
  subs: { gap: 2, paddingHorizontal: space.gutter, paddingBottom: space.snug },
  subRow: { flexDirection: "row", alignItems: "center", gap: space.tight, paddingVertical: 2 },
  subHead: { ...type.footnote, ...cap, ...w.label, color: color["muted-foreground"] },
  subCell: { ...d.footnote, color: color["muted-foreground"] },
  subStrong: { color: color.foreground },
  wrap: { gap: 2 },
  toggle: { flexDirection: "row", alignItems: "center", gap: 2, alignSelf: "flex-start", paddingHorizontal: space.tight, borderRadius: 999 },
  toggleText: { ...t.footnoteLabel, color: color["text-soft"] },
  table: { maxWidth: 320 },
  head: { flexDirection: "row", alignItems: "center", gap: space.snug },
  headCell: { ...type.footnote, ...cap, ...w.label, color: color["muted-foreground"], width: 52, textAlign: "right" },
  bookCol: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: space.snug, paddingVertical: 2 },
  price: { ...d.footnote, width: 52, textAlign: "right", color: color["muted-foreground"] },
});
