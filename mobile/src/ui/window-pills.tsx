import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { Press } from "@/ui/press";
import { Text } from "@/ui/text";
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { cap, color, font, radius, tint, type, duration, d } from "@/ui/tokens";
import { CHIP_SLOP } from "@/ui/platform";
import { RateRing } from "@/ui/progress-ring";
import { rateLabel } from "@/ui/ring-math";

export interface WindowItem { n: number; label: string; p: number | null }

/**
 * Look-back windows as a quiet hairline band (web Player "Games" row twin): label over the hit rate as a tick ring (`RateRing`, same numbers and band colours as before), chosen cell lifted with secondary wash — no card track, no filter button beside.
 */
const CLEAR = tint.hex(color.secondary, 0);

export function WindowPills({ items, value, onChange }: { items: WindowItem[]; value: number; onChange: (n: number) => void }) {
  return (
    <View style={styles.track} accessibilityRole="tablist" accessibilityLabel="Games">
      {items.map((w) => <Cell key={w.n} w={w} on={w.n === value} onPress={() => { if (w.n !== value) { void Haptics.selectionAsync(); onChange(w.n); } }} />)}
    </View>
  );
}

function Cell({ w, on, onPress }: { w: WindowItem; on: boolean; onPress: () => void }) {
  const p = useSharedValue(on ? 1 : 0);
  useEffect(() => { p.value = withTiming(on ? 1 : 0, { duration: duration.base }); }, [on, p]);
  const fill = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(p.value, [0, 1], [CLEAR, color.secondary]) }));
  return (
    <Press onPress={onPress} hitSlop={CHIP_SLOP} accessibilityRole="tab" accessibilityLabel={`${w.label} ${rateLabel(w.p)}`} accessibilityState={{ selected: on }} style={styles.hit}>
      <Animated.View style={[styles.cell, fill]}>
        <Text style={styles.label}>{w.label}</Text>
        <RateRing p={w.p} />
      </Animated.View>
    </Press>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: "row",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: color.hairline,
    paddingVertical: 4,
  },
  hit: { flex: 1, minWidth: 52 },
  cell: { alignItems: "center", justifyContent: "center", borderRadius: radius.chip, paddingVertical: 6, paddingHorizontal: 4, gap: 4 },
  label: { ...type.caption, color: color["muted-foreground"], ...cap },
});
