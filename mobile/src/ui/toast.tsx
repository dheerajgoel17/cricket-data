import { useSyncExternalStore } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeInDown, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getToast, subscribeToast } from "@/lib/toast-store";
import { Text } from "@/ui/text";
import { color, duration, space, surface, t, TAB_BAR_HEIGHT } from "@/ui/tokens";

/**
 * The app's one transient message. Mount once (root layout); anything calls `showToast("Saved")` from `lib/toast-store`. It rides above the dock, on the card surface, and is announced
 * to screen readers as a polite live region. One message at a time; a new one replaces the old.
 */
export function ToastHost() {
  const msg = useSyncExternalStore(subscribeToast, getToast, getToast);
  const insets = useSafeAreaInsets();
  if (!msg) return null;
  return (
    <View pointerEvents="none" style={[styles.wrap, { bottom: Math.max(insets.bottom, space.stack) + TAB_BAR_HEIGHT + space.stack }]}>
      <Animated.View key={msg.id} entering={FadeInDown.duration(duration.base)} exiting={FadeOut.duration(duration.fast)} style={styles.pill} accessibilityRole="alert" accessibilityLiveRegion="polite">
        <Text style={styles.text}>{msg.text}</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  pill: { ...surface.card, paddingHorizontal: space.gutter, paddingVertical: space.snug },
  text: { ...t.bodyLabel, color: color.foreground },
});
