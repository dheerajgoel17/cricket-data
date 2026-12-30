import { StyleSheet, View } from "react-native";
import { figureNote, rateBand } from "@cricket/engine/props-view.js";
import { Text } from "@/ui/text";
import { color, d, figure, space, type, w } from "@/ui/tokens";

const BAND = { good: color.primary, bad: color.miss, mid: color["muted-foreground"] } as const;
const RATE = { good: color.primary, bad: color.miss, mid: color.foreground } as const;

/** The colour of a hit rate `p` over `n` games (the engine's `rateBand`, as on the site): neutral on a thin sample. */
export function rateColor(p: number | null, n?: number, high?: number, low?: number): string {
  const band = rateBand(p, n, high, low) as keyof typeof RATE | null;
  return band ? RATE[band] : color["muted-foreground"];
}

/** A scan row's figure (the site's `ScanFigure`): the hit rate on the side the row shows, over the window named by `label`, with the model edge (or, too few games for one, the games held) under it. */
export function ScanFigure({ label, p, n, edge, out }: { label: string; p: number | null; n: number; edge: number | null | undefined; out?: boolean }) {
  const note = figureNote(p, n, edge, out) as { text: string; band: keyof typeof BAND } | null;
  return (
    <View style={styles.col}>
      <Text style={styles.label} numberOfLines={1} maxFontSizeMultiplier={1}>{label}</Text>
      <Text style={[styles.value, { color: rateColor(p, n) }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{p == null ? "–" : `${Math.round(p * 100)}%`}</Text>
      {note ? <Text style={[styles.note, { color: BAND[note.band] }]} numberOfLines={1} maxFontSizeMultiplier={1}>{note.text}</Text> : null}
    </View>
  );
}

/** Keeps the column on a row with no figure, so the bars line up down the list. */
export const ScanFigureGap = () => <View style={styles.col} />;

const styles = StyleSheet.create({
  col: { width: 48, alignItems: "center", gap: space.hair },
  label: { ...type.caption, textTransform: "uppercase", letterSpacing: 0.4, color: color["muted-foreground"] },
  value: { ...figure, ...w.data },
  note: { ...d.caption },
});
