import { RoundButton } from "@/ui/round-button";
import { useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { HeaderSearch } from "@/ui/header-search";
import { AccountSheet } from "@/ui/account-sheet";
import { useAuth } from "@/lib/auth";
import { easeOutExpo } from "@/ui/curves";
import { Press } from "@/ui/press";
import { Text } from "@/ui/text";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Rect } from "react-native-svg";
import { color, duration, HEADER_HEIGHT, space, type, fs, icon } from "@/ui/tokens";

/** The mark's pieces in its 64-unit tile (same drawing as the site's `BrandMark`): three rising stumps, then the bail flying off the tallest. The splash animates the same ones. */
export const STUMPS = [
  { x: 12, y: 36, width: 9, height: 19, rx: 4.5, fill: "#1d8a62" },
  { x: 26, y: 29, width: 9, height: 26, rx: 4.5, fill: "#2fd692" },
  { x: 40, y: 22, width: 9, height: 33, rx: 4.5, fill: "#9af7cd" },
] as const;
export const BAIL = { x: 35, y: 11, width: 17, height: 5, rx: 2.5, fill: "#9af7cd" } as const;

/** The Fancy.cash mark: the stumps and bail on a rounded dark tile. */
export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Rect width={64} height={64} rx={15} fill={color["primary-foreground"]} />
      {STUMPS.map((p) => <Rect key={p.x} {...p} />)}
      <Rect {...BAIL} transform="rotate(-18 43.5 13.5)" />
    </Svg>
  );
}

/**
 * Top bar. The Fixtures tab carries the brand (the mark and the wordmark); every other tab puts its own heading here instead (`title`, with `info` beside it and `action` before the search
 * button), so its page starts straight on its content. A hairline underneath.
 */
export function AppHeader({ title, info, action }: { title?: string; info?: ReactNode; action?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [bar, setBar] = useState(0);
  const [menu, setMenu] = useState(false);
  const { user, openSignIn } = useAuth();
  const progress = useSharedValue(0);
  const lead = useAnimatedStyle(() => ({ opacity: 1 - progress.value }));
  const grow = () => { setOpen(true); progress.value = withTiming(1, { duration: duration.base, easing: easeOutExpo }); };
  return (
    <View style={styles.bar} onLayout={(e) => setBar(e.nativeEvent.layout.width)}>
      <Animated.View style={[styles.lead, lead]}>
        {title ? (
          <View style={styles.titleRow}><Text style={styles.heading} numberOfLines={1}>{title}</Text>{info}</View>
        ) : (
          <>
            <BrandMark />
            <Text style={styles.word}>Fancy.cash</Text>
          </>
        )}
        {action}
      </Animated.View>
      <Animated.View style={lead} pointerEvents={open ? "none" : "auto"}>
        <RoundButton label={user ? "Account" : "Sign in"} active={!!user} onPress={() => (user ? setMenu(true) : openSignIn())}>
          <Ionicons name={user ? "person" : "person-outline"} size={icon.md} color={user ? color.primary : color.foreground} />
        </RoundButton>
      </Animated.View>
      <Animated.View style={lead} pointerEvents={open ? "none" : "auto"}>
        <RoundButton label="Search" onPress={grow}>
          <Ionicons name="search-outline" size={icon.md} color={color.foreground} />
        </RoundButton>
      </Animated.View>
      <AccountSheet visible={menu} onClose={() => setMenu(false)} />
      {open ? <HeaderSearch progress={progress} bar={bar} onClosed={() => setOpen(false)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { height: HEADER_HEIGHT, flexDirection: "row", alignItems: "center", gap: space.snug, paddingHorizontal: space.gutter, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.hairline },
  lead: { flex: 1, flexDirection: "row", alignItems: "center", gap: space.snug },
  titleRow: { flex: 1, flexDirection: "row", alignItems: "center", gap: space.snug },
  heading: { ...type.display, fontSize: fs.display, lineHeight: 34, color: color.foreground, flexShrink: 1 },
  word: { ...type.title, color: color.foreground, flex: 1 },
});
