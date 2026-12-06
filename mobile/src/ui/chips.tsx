import { type ReactNode } from "react";
import { useChoice } from "@/lib/use-choice";
import { StripItem, TabStrip } from "@/ui/tab-strip";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Press } from "@/ui/press";
import { useReducedMotion } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { AnimatedText, Text } from "@/ui/text";
import { color, control, radius, space, type, font, tint, duration, t, d, state, icon } from "@/ui/tokens";
import { CHIP_SLOP } from "@/ui/platform";

/** The site's series chips: one row that scrolls sideways, the chosen one filled with the accent colour (one pill springs between chips and the row scrolls to centre the chosen one, `ui/tab-strip.tsx`); each carries how many matches it holds. */
export function Chips({ items, value: valueProp, onChange: onChangeProp, flush, sub }: { items: [id: string, label: string, count?: number | string, muted?: boolean][]; value: string; onChange: (id: string) => void; flush?: boolean; /** The second level (the site's `PillGroup chips`): small outlined chips, the chosen one outlined in the accent; under a parent row of filled chips. */ sub?: boolean }) {
  const [value, onChange] = useChoice(valueProp, onChangeProp);
  const calm = useReducedMotion();
  return (
    <TabStrip active={value} pill={!sub} contentStyle={flush ? styles.flushRow : styles.row}>
      {(onTab) => items.map(([id, label, count, muted]) => (
        <StripItem key={id} id={id} onTab={onTab}>
          <Chip sub={sub} calm={calm} label={label} count={count} muted={muted} on={id === value} onPress={() => { if (id !== value) { void Haptics.selectionAsync(); onChange(id); } }} />
        </StripItem>
      ))}
    </TabStrip>
  );
}

export const chipFillTransition = { transitionProperty: "backgroundColor", transitionDuration: duration.fast, transitionTimingFunction: "ease-out" } as const;
export const chipTextTransition = { ...chipFillTransition, transitionProperty: "color" } as const;

function Chip({ label, count, on, muted, onPress, calm, sub }: { sub?: boolean; calm: boolean; label: string; count?: number | string; on: boolean; muted?: boolean; onPress: () => void }) {
  const ink = sub ? (on ? color.foreground : color["muted-foreground"]) : on ? color["primary-foreground"] : color.foreground;
  if (sub) {
    return (
      <Press hitSlop={CHIP_SLOP} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={onPress}>
        <View style={[styles.subChip, on && styles.subChipOn]}>
          <Text style={[styles.subLabel, { color: ink }]}>{label}</Text>
          {count != null ? <Text style={[styles.count, { color: color["muted-foreground"] }]}>{count}</Text> : null}
        </View>
      </Press>
    );
  }
  return (
    <Press hitSlop={CHIP_SLOP} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={onPress}>
      <View style={[styles.chip, !on && styles.chipOff, muted && !on && state.dim]}>
        <AnimatedText style={[styles.label, { color: ink }, !calm && chipTextTransition]}>{label}</AnimatedText>
        {count != null ? <AnimatedText style={[styles.count, { color: on ? ink : color["muted-foreground"] }, !calm && chipTextTransition]}>{count}</AnimatedText> : null}
      </View>
    </Press>
  );
}

/** The one "open the filters" button (Props, Fancy, Grid, Home): options icon, a label, and the number of active filters as a badge on the corner (the site's `Filters` button). */
export function FilterButton({ label = "Filters", count = 0, onPress, style }: { label?: string; count?: number; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <Press scale={1} onPress={() => { void Haptics.selectionAsync(); onPress(); }} accessibilityRole="button" accessibilityLabel={`Filters${count ? `, ${count} active` : ""}`} style={[styles.filterBtn, style]}>
      <Ionicons name="options-outline" size={icon.sm} color={color.foreground} />
      <Text style={styles.filterLbl}>{label}</Text>
      {count > 0 ? <View style={styles.filterBadge}><Text style={styles.filterBadgeTxt}>{count}</Text></View> : null}
    </Press>
  );
}

/** Dismissible active-filter chip (Props / Fancy / Grid sheets). */
export function ActiveChip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <Press scale={1} hitSlop={CHIP_SLOP} onPress={onClear} accessibilityRole="button" style={styles.active}>
      <Text style={styles.activeTxt}>{label}</Text>
      <Ionicons name="close" size={icon.xs} color={color.primary} />
    </Press>
  );
}

/** Sheet / accordion choice chip (on = the accent fill, as the site's `Chip`; off = `secondary`, which reads on the sheet's `card` surface). Same height, minimum width and padding everywhere. */
export function ChoiceChip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Press scale={1} hitSlop={CHIP_SLOP} onPress={onPress} accessibilityRole="button" style={[styles.choice, on && styles.choiceOn]}>
      <Text style={[styles.choiceTxt, on && styles.choiceTxtOn]}>{label}</Text>
    </Press>
  );
}

/** Row of ChoiceChips with wrap. */
export function ChoiceRow({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.choiceRow, style]}>{children}</View>;
}

/** The chips beside a Filters button: they scroll sideways and dissolve into the button (a 24 px fade at the right edge) instead of being cut off hard. */
export function ChipsEdge({ children }: { children: ReactNode }) {
  return (
    <View style={filterBar.chips}>
      {children}
      <LinearGradient pointerEvents="none" colors={[tint.black(0), color.background]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.chipFade} />
    </View>
  );
}

/** Full-width filter chrome. Use flush chips so the bar owns the padding. */
export const filterBar = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.snug, paddingHorizontal: space.gutter, paddingVertical: space.snug, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.hairline },
  chips: { flex: 1, minWidth: 0 },
  active: { alignItems: "center", gap: space.snug, paddingHorizontal: space.gutter, paddingVertical: space.snug },
  clear: { ...t.calloutLabel, color: color["muted-foreground"], paddingHorizontal: space.snug, lineHeight: control },
});

const styles = StyleSheet.create({
  chipFade: { position: "absolute", right: 0, top: 0, bottom: 0, width: 24 },
  flushRow: { gap: space.tight },
  row: { gap: space.tight, paddingHorizontal: space.gutter, paddingVertical: space.snug },
  chipOff: { backgroundColor: color.card },
  chip: { height: control, paddingHorizontal: space.stack, borderRadius: radius.chip, flexDirection: "row", alignItems: "center", gap: space.tight },
  subChip: { height: 32, paddingHorizontal: space.snug, borderRadius: radius.chip, flexDirection: "row", alignItems: "center", gap: space.tight, borderWidth: StyleSheet.hairlineWidth, borderColor: color.hairline },
  subChipOn: { borderColor: color.primary, backgroundColor: color.card },
  subLabel: { ...t.footnoteLabel },
  label: { ...t.calloutLabel },
  count: { ...d.footnote },
  active: { height: control, flexDirection: "row", alignItems: "center", gap: space.hair, paddingLeft: space.snug, paddingRight: space.tight, borderRadius: radius.chip, backgroundColor: tint.primary(0.15) },
  activeTxt: { ...type.callout, color: color.primary },
  choice: { height: control, minWidth: 56, paddingHorizontal: space.stack, borderRadius: radius.chip, borderCurve: "continuous", backgroundColor: color.secondary, alignItems: "center", justifyContent: "center" },
  choiceOn: { backgroundColor: color.primary },
  choiceTxt: { ...type.callout, color: color.foreground },
  choiceTxtOn: { color: color["primary-foreground"] },
  filterBtn: { height: control, flexDirection: "row", alignItems: "center", gap: space.tight, paddingHorizontal: space.snug, borderRadius: radius.chip, backgroundColor: color.card },
  filterLbl: { ...t.callout, color: color.foreground },
  filterBadge: { position: "absolute", top: -4, right: -4, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: color.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: 3 },
  filterBadgeTxt: { ...t.captionStrong, color: color.background },
  choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: space.snug },
});
