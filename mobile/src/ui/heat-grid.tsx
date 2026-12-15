import { StyleSheet, View } from "react-native";
import { rateStep, type HeatRow } from "@site/lib/heat";
import { Bleed } from "@/ui/bleed";
import { Text } from "@/ui/text";
import { color, radius, space, tint, cap, t, d } from "@/ui/tokens";

const CELL: Record<string, [string, string]> = {
  "2": [tint.primary(0.45), color.primary],
  "1": [tint.primary(0.2), color.primary],
  "0": [tint.amber(0.25), color.amber],
  "-1": [tint.miss(0.2), color.miss],
  "-2": [tint.miss(0.45), color.miss],
};

function cellTone(p: number | null): [string, string] {
  const s = rateStep(p);
  if (s == null) return [color.muted, color["muted-foreground"]];
  return CELL[String(s)] || [color.muted, color["muted-foreground"]];
}

/**
 * Native twin of web `HeatGrid`: 2-D token heat (primary / miss / amber via `rateStep`).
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
      <Bleed>
        <View style={styles.head}>
          <Text style={[styles.headLab, styles.labCol]} />
          {cols.map((c) => (
            <Text key={c} style={[styles.headLab, styles.cellCol]}>{c}</Text>
          ))}
        </View>
        {rows.map((r, i) => (
          <View key={r.label} style={[styles.row, i === 0 && styles.rowFirst]}>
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
  head: { flexDirection: "row", alignItems: "center", paddingHorizontal: space.gutter, paddingVertical: space.tight, gap: space.tight },
  headLab: { ...cap, color: color["muted-foreground"] },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: space.gutter, paddingVertical: space.tight, gap: space.tight, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline },
  rowFirst: { borderTopWidth: StyleSheet.hairlineWidth },
  labCol: { flex: 1.4, minWidth: 0 },
  cellCol: { flex: 1, minWidth: 0, alignItems: "center" },
  label: { ...t.calloutLabel, color: color.foreground },
  cell: { minHeight: 40, minWidth: 48, paddingHorizontal: space.tight, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  cellText: { ...d.caption },
  caption: { ...t.footnote, color: color["muted-foreground"], paddingHorizontal: space.gutter },
});
