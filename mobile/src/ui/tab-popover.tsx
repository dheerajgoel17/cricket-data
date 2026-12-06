/**
 * Long-press quick actions on the tab bar. The motion is adapted from "Motion Bottom Tabs Popovers" by Ritesh (github.com/rit3zh/expo-motion-tabs, `animated-tab-bar.tsx`,
 * `use-panel-motion.ts`): a panel that rises out of the dock, fading in while it settles from 0.97 to full size, with a tap-away layer behind it.
 * Theirs: that panel motion (fade + scale-settle, the tap-away layer). Ours: everything else. We dropped the expo-blur panel blur, the measured card morph and the three example
 * popups; the surface is the app's `Glass` (iOS 26) or card colour, the spring is `spring.settle` from the tokens, and the actions (`lib/quick-actions.ts`) are ours.
 */
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import type { QuickAction } from "@/lib/quick-actions";
import { easeOutCubic } from "@/ui/curves";
import { Glass } from "@/ui/glass";
import { Press } from "@/ui/press";
import { Text } from "@/ui/text";
import { color, duration, icon, radius, space, spring, t, TAB_BAR_HEIGHT } from "@/ui/tokens";

const W = 200;

/** The quick-action popover above the dock, centred on the pressed tab (`anchorX`, screen x) and kept inside the screen. Mount it while it is open; `onClose` runs after the exit. */
export function TabPopover({ actions, anchorX, bottom, onPick, onClose }: { actions: QuickAction[]; anchorX: number; bottom: number; onPick: (a: QuickAction) => void; onClose: () => void }) {
  const { width } = useWindowDimensions();
  const calm = useReducedMotion();
  const p = useSharedValue(0);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => { p.set(calm ? 1 : withSpring(1, spring.settle)); }, [p, calm]);
  const style = useAnimatedStyle(() => ({ opacity: p.get(), transform: [{ translateY: (1 - p.get()) * 8 }, { scale: 0.97 + 0.03 * p.get() }] }));
  const left = Math.min(Math.max(space.gutter, anchorX - W / 2), width - W - space.gutter);

  function close(after?: () => void) {
    if (leaving) return;
    setLeaving(true);
    p.set(withTiming(0, { duration: calm ? duration.instant : duration.fast, easing: easeOutCubic }, (done) => { if (done) runOnJS(onClose)(); }));
    if (after) after();
  }
  return (
    <>
      <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Close quick actions" onPress={() => close()} />
      <Animated.View accessibilityViewIsModal style={[styles.wrap, { bottom: bottom + TAB_BAR_HEIGHT + space.snug, left, width: W, transformOrigin: "bottom" }, style]}>
        <Glass radius={radius.card} style={styles.panel} fallback={{ backgroundColor: color.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color["control-ring"] }}>
          {actions.map((a) => (
            <Press key={a.id} scale={1} accessibilityRole="menuitem" accessibilityLabel={a.label}
              onPress={() => { void Haptics.selectionAsync(); close(() => onPick(a)); }} style={styles.row}>
              <Ionicons name={a.icon} size={icon.md} color={color.primary} />
              <View style={styles.grow}><Text style={styles.label} numberOfLines={1}>{a.label}</Text></View>
            </Press>
          ))}
        </Glass>
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", zIndex: 11 },
  panel: { paddingVertical: space.tight, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: space.snug, paddingHorizontal: space.gutter, paddingVertical: space.snug },
  grow: { flex: 1 },
  label: { ...t.bodyLabel, color: color.foreground },
});
