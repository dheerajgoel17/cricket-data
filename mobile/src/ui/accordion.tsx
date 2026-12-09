/**
 * Credit: the open/close motion is adapted from William Candillon's Accordion (github.com/wcandillon/can-it-be-done-in-react-native, reanimated-2/src/Accordion, MIT, via rnui.dev):
 * a single progress value that springs open and eases shut, a measured content height scaled by it, and a chevron turned by it on the UI thread.
 * Ours: the header, badge / value / nested / flush variants, controlled mode, haptics, reduce motion, the `spring.settle` token and the pure maths in `accordion-motion.ts`.
 */
import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Press } from "@/ui/press";
import { Text } from "@/ui/text";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { bodyHeight, bodyOpacity, chevronDeg } from "@/ui/accordion-motion";
import * as Haptics from "expo-haptics";
import { ChevronRight } from "@/ui/icons";
import { color, space, type, duration, spring, state } from "@/ui/tokens";
import { easeOutCubic } from "@/ui/curves";

/**
 * A collapsible section (the site's accordion): a header with the title, what is chosen inside it, and a chevron that turns; the content's height and fade are animated on the
 * UI thread. `open` / `onToggle` make it controlled (an accordion group); without them it keeps its own state.
 */
export function Accordion({ title, value, right, defaultOpen = false, open, onToggle, children, badge, flush, nested }: {
  title: string; value?: string; right?: ReactNode; defaultOpen?: boolean; open?: boolean; onToggle?: (open: boolean) => void; children: ReactNode; badge?: string | number;
  /** Inside fixture `scoreShell`: full-bleed `border-t` + guttered trigger (web ScorecardAccordion twin). */
  flush?: boolean;
  /** A section inside another accordion's body: indented under a left rule, a smaller title and a shorter head, so it reads as part of its parent. */
  nested?: boolean;
}) {
  const [own, setOwn] = useState(defaultOpen);
  const isOpen = open ?? own;
  const [h, setH] = useState(0);
  const p = useSharedValue(isOpen ? 1 : 0);
  const calm = useReducedMotion();
  useEffect(() => { p.value = calm ? (isOpen ? 1 : 0) : isOpen ? withSpring(1, spring.settle) : withTiming(0, { duration: duration.base, easing: easeOutCubic }); }, [isOpen, calm, p]);
  const body = useAnimatedStyle(() => ({ height: bodyHeight(p.value, h), opacity: bodyOpacity(p.value) }));
  // ChevronRight at 90° = down (shut); −90° = up (open) — not a right-pointing disclosure.
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${chevronDeg(p.value)}deg` }] }));
  const toggle = () => { void Haptics.selectionAsync(); const next = !isOpen; if (onToggle) onToggle(next); else setOwn(next); };
  return (
    <View style={flush ? styles.itemFlush : nested ? styles.itemNested : styles.item}>
      <Press scale={1} onPress={toggle} accessibilityRole="button" accessibilityState={{ expanded: isOpen }} style={({ pressed }) => [styles.head, flush && styles.headFlush, nested && styles.headNested, pressed && styles.pressed]}>
        <View style={styles.titleRow}>
          <Text style={nested ? styles.titleNested : styles.title}>{title}</Text>
          {badge != null ? <View style={styles.badge}><Text style={styles.badgeText}>{badge}</Text></View> : null}
        </View>
        {right ?? (value ? <Text style={styles.value} numberOfLines={1}>{value}</Text> : null)}
        <Animated.View style={chevron}><ChevronRight color={color["muted-foreground"]} /></Animated.View>
      </Press>
      <Animated.View style={[styles.clip, h > 0 ? body : { height: isOpen ? undefined : 0 }]}>
        <View onLayout={(e) => { const next = Math.round(e.nativeEvent.layout.height); if (next && next !== h) setH(next); }} style={h > 0 ? styles.measured : undefined}>{children}</View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  item: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.hairline },
  itemNested: { marginLeft: space.snug, paddingLeft: space.snug, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: color.hairline },
  headNested: { minHeight: 44 },
  titleNested: { ...type.callout, color: color.foreground },
  itemFlush: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline },
  head: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: space.snug },
  headFlush: { paddingHorizontal: space.gutter },
  pressed: { ...state.pressed },
  titleRow: { flex: 1, flexDirection: "row", alignItems: "center", gap: space.tight },
  title: { ...type.body, color: color.foreground },
  badge: { backgroundColor: color.secondary, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 1 },
  badgeText: { ...type.caption, color: color["muted-foreground"] },
  value: { ...type.callout, color: color["muted-foreground"], maxWidth: "50%" },
  clip: { overflow: "hidden" },
  measured: { position: "absolute", left: 0, right: 0, top: 0 },
});
