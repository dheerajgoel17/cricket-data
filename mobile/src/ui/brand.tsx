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
import Svg, { Circle, Defs, G, LinearGradient, Rect, Stop } from "react-native-svg";
import { color, duration, HEADER_HEIGHT, space, type, fs, icon } from "@/ui/tokens";

/** The Fancy.cash mark: a rounded dark tile with a green F whose top arm ends in a ball (same drawing as the site's `BrandMark`). */
export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Defs>
        <LinearGradient id="f" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#3cf0a6" /><Stop offset="1" stopColor="#1fb877" /></LinearGradient>
      </Defs>
      <Rect width={64} height={64} rx={15} fill={color["primary-foreground"]} />
      <G fill="url(#f)">
        <Rect x={17} y={14} width={10} height={37} rx={5} /><Rect x={17} y={14} width={25} height={10} rx={5} />
        <Rect x={17} y={29.5} width={18} height={10} rx={5} /><Circle cx={48.5} cy={19} r={6} />
      </G>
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
