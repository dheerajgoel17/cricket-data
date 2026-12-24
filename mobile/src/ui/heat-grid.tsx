import { StyleSheet, View } from "react-native";
import { rateStep, type HeatRow } from "@site/lib/heat";
import { Bleed } from "@/ui/bleed";
import { Text } from "@/ui/text";
import { color, radius, space, tint, cap, t, dStrong } from "@/ui/tokens";

// Runs in a phase are how much, not hit or miss: one green that deepens with the figure, so the eye finds the big phases and red and amber keep meaning "missed" elsewhere.
const CELL: Record<string, string> = { "2": tint.primary(0.62), "1": tint.primary(0.42), "0": tint.primary(0.26), "-1": tint.primary(0.15), "-2": tint.primary(0.07) };

function cellTone(p: number | null): [string, string] {
  const s = rateStep(p);
  if (s == null) return ["transparent", color["muted-foreground"]];
  return [CELL[String(s)]!, color.foreground];
}

/**
 * Twin of web `HeatGrid` (same steps, `rateStep`), drawn as one hue by depth.
 * No unnamed variants.
 */
export function HeatGrid({ title, cols, rows, caption }: {
  title: string;
  cols: string[];
  rows: HeatRow[];
  caption?: string;
}) {
  if (!rows.length) return null;
  return (
    <View style={styles.wrap} accessibilityLabel={title}>
      <Bleed style={styles.table}>
        <View style={styles.head}>
          <Text style={[styles.headLab, styles.labCol]} />
          {cols.map((c) => (
            <Text key={c} style={[styles.headLab, styles.cellCol]}>{c}</Text>
          ))}
        </View>
        {rows.map((r) => (
          <View key={r.label} style={styles.row}>
            <Text style={[styles.label, styles.labCol]} numberOfLines={1}>{r.label}</Text>
            {r.cells.map((cell, j) => {
              const [bg, fg] = cellTone(cell.p);
              return (
                <View key={cols[j] || j} style={styles.cellCol}>
                  <View style={[styles.cell, { backgroundColor: bg }]}>
                    <Text style={[styles.cellText, { color: fg }]}>{cell.text}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        ))}
      </Bleed>
      {caption ? <Text style={styles.caption}>{caption}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.snug },
  table: { marginHorizontal: space.gutter, paddingHorizontal: 0 },
  head: { flexDirection: "row", alignItems: "center", paddingHorizontal: space.snug, paddingVertical: space.tight, gap: space.tight },
  headLab: { ...cap, color: color["muted-foreground"] },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: space.snug, paddingVertical: 2, gap: space.hair },
  labCol: { flex: 1.9, minWidth: 0 },
  cellCol: { flex: 1, minWidth: 0, alignItems: "center" },
  label: { ...t.calloutLabel, color: color.foreground },
  cell: { minHeight: 36, alignSelf: "stretch", paddingHorizontal: space.tight, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  cellText: { ...dStrong.callout },
  caption: { ...t.footnote, color: color["muted-foreground"], paddingHorizontal: space.gutter },
});
