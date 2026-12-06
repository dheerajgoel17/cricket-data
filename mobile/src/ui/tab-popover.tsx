/**
 * Long-press quick actions on the tab bar. The motion is adapted from "Motion Bottom Tabs Popovers" by Ritesh (github.com/rit3zh/expo-motion-tabs, `animated-tab-bar.tsx`,
 * `use-panel-motion.ts`): a panel that rises out of the dock, fading in while it settles from 0.97 to full size, with a tap-away layer behind it.
 * Theirs: that panel motion (fade + scale-settle, the tap-away layer). Ours: everything else. We dropped the expo-blur panel blur, the measured card morph and the three example
 * popups; the surface is the app's `Glass` (iOS 26) or card colour, the spring is `spring.settle` from the tokens, and the actions (`lib/quick-actions.ts`) are ours.
 * The same panel also hangs under the round back button (`top`, `ui/back-history-menu.tsx`): the list is then the pages behind this one.
 */
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import type { ComponentProps } from "react";
import { easeOutCubic } from "@/ui/curves";
import { Glass } from "@/ui/glass";
import { Press } from "@/ui/press";
import { Text } from "@/ui/text";
import { color, duration, icon, radius, space, spring, t, TAB_BAR_HEIGHT } from "@/ui/tokens";

const W = 200;

/** One row of the panel: what a quick action and a back-history entry share. */
export type PopoverItem = { id: string; label: string; icon: ComponentProps<typeof Ionicons>["name"] };

/**
 * The popover above the dock, centred on the pressed tab (`anchorX`, screen x) and kept inside the screen. With `top` (screen y of the button's lower edge) it hangs under that point
 * instead, its left edge at `anchorX`. Mount it while it is open; `onClose` runs after the exit.
 */
export function TabPopover<A extends PopoverItem>({ actions, anchorX, bottom = 0, top, label = "Close quick actions", onPick, onClose }: { actions: A[]; anchorX: number; bottom?: number; top?: number; label?: string; onPick: (a: A) => void; onClose: () => void }) {
  const { width } = useWindowDimensions();
  const calm = useReducedMotion();
  const p = useSharedValue(0);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => { p.set(calm ? 1 : withSpring(1, spring.settle)); }, [p, calm]);
  const style = useAnimatedStyle(() => ({ opacity: p.get(), transform: [{ translateY: (1 - p.get()) * (top == null ? 8 : -8) }, { scale: 0.97 + 0.03 * p.get() }] }));
  const left = Math.min(Math.max(space.gutter, top == null ? anchorX - W / 2 : anchorX), width - W - space.gutter);
  const place = top == null ? { bottom: bottom + TAB_BAR_HEIGHT + space.snug, transformOrigin: "bottom" as const } : { top: top + space.snug, transformOrigin: "top left" as const };

  function close(after?: () => void) {
    if (leaving) return;
    setLeaving(true);
    p.set(withTiming(0, { duration: calm ? duration.instant : duration.fast, easing: easeOutCubic }, (done) => { if (done) runOnJS(onClose)(); }));
    if (after) after();
  }
  return (
    <>
      <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel={label} onPress={() => close()} />
      <Animated.View accessibilityViewIsModal style={[styles.wrap, { left, width: W, ...place }, style]}>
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
