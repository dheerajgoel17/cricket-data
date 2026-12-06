import { useChoice } from "@/lib/use-choice";
import { StripItem, TabStrip } from "@/ui/tab-strip";
import { StyleSheet, View } from "react-native";
import { chipTextTransition } from "@/ui/chips";
import { Press } from "@/ui/press";
import { AnimatedText } from "@/ui/text";
import { useReducedMotion } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { color, control, radius, space, t } from "@/ui/tokens";
import { CHIP_SLOP } from "@/ui/platform";

/**
 * A row of chips, the chosen one filled with the accent colour (the site's `PillGroup` / `Chip`: the stat switch on a player, the sections of a match). Scrolls sideways when there
 * are more than fit; one accent pill springs between the chips on the UI thread (`ui/tab-strip.tsx`, instant with Reduce Motion) and the strip scrolls to centre the chosen one; the label colour cross-fades (150 ms). `muted` items are shown but quieter (a stat no book lists).
 */
export function CapsuleTabs({ items, value: valueProp, onChange: onChangeProp, label, flush }: { items: [id: string, label: string, muted?: boolean][]; value: string; onChange: (id: string) => void; label: string; /** Drop the page gutters when the tabs sit inside another bar. */ flush?: boolean }) {
  const [value, onChange] = useChoice(valueProp, onChangeProp);
  const calm = useReducedMotion();
  return (
    <View style={[styles.track, flush && styles.flush]}>
      <TabStrip active={value} label={label} contentStyle={styles.row}>
        {(onTab) => items.map(([id, text, muted]) => <StripItem key={id} id={id} onTab={onTab}><Tab calm={calm} text={text} muted={muted} on={id === value} onPress={() => { if (id !== value) { void Haptics.selectionAsync(); onChange(id); } }} /></StripItem>)}
      </TabStrip>
    </View>
  );
}

function Tab({ text, on, muted, onPress, calm }: { calm: boolean; text: string; on: boolean; muted?: boolean; onPress: () => void }) {
  return (
    <Press onPress={onPress} hitSlop={CHIP_SLOP} accessibilityRole="tab" accessibilityState={{ selected: on }}>
      <View style={[styles.tab, !on && styles.tabOff]}>
        <AnimatedText style={[styles.text, on ? styles.textOn : muted && styles.textMuted, !calm && chipTextTransition]} numberOfLines={1}>{text}</AnimatedText>
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  track: { marginHorizontal: space.gutter, marginVertical: space.snug },
  flush: { marginHorizontal: 0, marginVertical: 0 },
  row: { alignItems: "center", gap: space.tight },
  tabOff: { backgroundColor: color.card },
  tab: { height: control, paddingHorizontal: space.stack, borderRadius: radius.chip, alignItems: "center", justifyContent: "center" },
  text: { ...t.calloutLabel, color: color.foreground },
  textOn: { color: color["primary-foreground"] },
  textMuted: { color: color["muted-foreground"] },
});
