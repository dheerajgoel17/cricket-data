import { useState, type ComponentProps } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { FAB_PAD, FAB_ROW, FAB_SIZE, blend, panelSize } from "@/ui/expandable-fab-layout";
import { Text } from "@/ui/text";
import { color, icon, radius, space, spring, state, t, tint } from "@/ui/tokens";

/**
 * A round action button that grows into a small menu of actions, then folds back.
 * Adapted from "Expandable FAB" by Hewad Mubariz (https://github.com/hewad-mubariz/reactnative-50-days, expandable-fab; no licence file upstream, used with the author's credit):
 * the idea and the motion are his (a round button whose width, height and corner radius grow together into a panel of rows, the plus fading out as the rows fade in).
 * Ours: Ionicons for lucide, `spring.settle` (his spring literals dropped), tokens for colour / radius / type, a dimmed backdrop that closes it, a menu of `FabAction`s
 * instead of his fixed three, reduced motion snaps, and the caller places it (`bottom` clears the safe area or tab bar). Used on Saved lines only.
 */
export type FabAction = { key: string; label: string; icon: ComponentProps<typeof Ionicons>["name"]; onPress: () => void; destructive?: boolean };

export function ExpandableFab({ actions, bottom, label = "Actions" }: { actions: FabAction[]; bottom: number; label?: string }) {
  const { width: screenW } = useWindowDimensions();
  const calm = useReducedMotion();
  const [open, setOpen] = useState(false);
  const p = useSharedValue(0);
  const target = panelSize(actions.length, screenW - space.gutter * 2);
  const go = (on: boolean) => {
    setOpen(on);
    void Haptics.selectionAsync();
    p.value = calm ? (on ? 1 : 0) : withSpring(on ? 1 : 0, spring.settle);
  };

  const box = useAnimatedStyle(() => {
    const b = blend(p.value, target, radius.card);
    return { width: b.width, height: b.height, borderRadius: b.radius };
  });
  const plus = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, p.value * 3) }));
  const rows = useAnimatedStyle(() => ({ opacity: Math.max(0, p.value * 2 - 1) }));

  return (
    <>
      {open ? <Pressable style={StyleSheet.absoluteFill} onPress={() => go(false)} accessibilityLabel="Close menu" /> : null}
      <Animated.View style={[styles.fab, { right: space.gutter, bottom }, box]}>
        <Animated.View style={[styles.rows, rows]} pointerEvents={open ? "auto" : "none"}>
          {actions.map((a) => (
            <Pressable key={a.key} accessibilityRole="button" accessibilityLabel={a.label}
              onPress={() => { go(false); a.onPress(); }}
              style={({ pressed }) => [styles.row, pressed && state.pressed]}>
              <Ionicons name={a.icon} size={icon.md} color={a.destructive ? color.destructive : color.foreground} />
              <Text style={[t.calloutLabel, { color: a.destructive ? color.destructive : color.foreground }]} numberOfLines={1}>{a.label}</Text>
            </Pressable>
          ))}
        </Animated.View>
        <Animated.View style={[styles.plus, plus]} pointerEvents="none"><Ionicons name="ellipsis-horizontal" size={icon.lg} color={color["primary-foreground"]} /></Animated.View>
        {!open ? <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel={label} onPress={() => go(true)} /> : null}
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  fab: { position: "absolute", overflow: "hidden", backgroundColor: color.primary, borderWidth: StyleSheet.hairlineWidth, borderColor: tint.white(0.12) },
  rows: { position: "absolute", left: 0, right: 0, bottom: 0, padding: FAB_PAD, backgroundColor: color.card },
  row: { height: FAB_ROW, flexDirection: "row", alignItems: "center", gap: space.snug, paddingHorizontal: space.snug },
  plus: { position: "absolute", right: 0, bottom: 0, width: FAB_SIZE, height: FAB_SIZE, alignItems: "center", justifyContent: "center" },
});
