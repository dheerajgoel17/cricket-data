import { useEffect, useState } from "react";
import { elevation } from "@/ui/platform";
import { useChoice } from "@/lib/use-choice";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { Text } from "@/ui/text";
import { color, font, type, tint, duration, w } from "@/ui/tokens";
import { easeOutCubic } from "@/ui/curves";
import { GlassFill, useGlass } from "@/ui/glass";

export interface SegmentedProps<T extends string> {
  items: [id: T, label: string][];
  value: T;
  onChange: (id: T) => void;
  /** What it picks, for screen readers. */
  label: string;
  /** Width in points; the full width of the parent when left out. */
  width?: number;
  height?: number;
}

/**
 * A segmented control drawn like iOS's: a dark track, a raised thumb that slides to the chosen segment on the UI thread.
 * Same control on iOS, Android and the browser preview; on iOS 26 the thumb is system glass.
 */
export function Segmented<T extends string>({ items, value: valueProp, onChange: onChangeProp, label, width, height = 36 }: SegmentedProps<T>) {
  const [value, onChange] = useChoice(valueProp, onChangeProp);
  const [w, setW] = useState(0);
  const index = Math.max(0, items.findIndex(([id]) => id === value));
  const x = useSharedValue(index);
  const calm = useReducedMotion();
  const glass = useGlass();
  useEffect(() => { x.value = calm ? index : withTiming(index, { duration: duration.base, easing: easeOutCubic }); }, [index, x, calm]);
  const seg = w ? (w - 4) / items.length : 0;
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * seg }] }));
  return (
    <View style={[styles.track, { width: width ?? "100%", height }]} onLayout={(e) => setW(e.nativeEvent.layout.width)} accessibilityRole="tablist" accessibilityLabel={label}>
      {seg ? <Animated.View pointerEvents="none" style={[styles.thumb, glass ? styles.thumbGlass : styles.thumbSolid, { width: seg }, thumb]}><GlassFill radius={999} interactive /></Animated.View> : null}
      {items.map(([id, text]) => {
        const on = id === value;
        return (
          <Pressable key={id} onPress={() => { if (!on) { void Haptics.selectionAsync(); onChange(id); } }} accessibilityRole="tab" accessibilityState={{ selected: on }} style={styles.hit}>
            <Text style={[styles.text, on && styles.textOn]} numberOfLines={1}>{text}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: "row", backgroundColor: color["segment-track"], borderRadius: 999, padding: 2, borderWidth: StyleSheet.hairlineWidth, borderColor: tint.white(0.16) },
  thumb: { position: "absolute", top: 2, bottom: 2, left: 2, borderRadius: 999 },
  thumbSolid: { backgroundColor: color["segment-thumb"], ...elevation.thumb },
  thumbGlass: { overflow: "hidden" }, // iOS 26: the system glass is the thumb
  hit: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  text: { ...type.callout, ...w.copy, color: color.foreground },
  textOn: { ...w.label },
});
