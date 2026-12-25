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
import Svg, { Circle, G, Path, Rect } from "react-native-svg";
import { BAIL, logoLayout, MARK_SIZE, MARK_TILE, MARK_TILE_RX, STUMPS, WORD, WORD_STROKE } from "@cricket/engine/logo.js";
import { color, duration, HEADER_HEIGHT, space, type, fs, icon } from "@/ui/tokens";

export type LogoVariant = "full" | "mark" | "wordmark" | "stacked";

/** The Fancy.cash logo (engine/logo.js holds the drawing; twin of the site's `Logo`). `full` mark and name, `mark` icon only, `wordmark` name only, `stacked` name under the mark. Sized by height. */
export function Logo({ variant = "full", height = 36 }: { variant?: LogoVariant; height?: number }) {
  const layout = logoLayout(variant);
  return (
    <Svg width={(layout.width / layout.height) * height} height={height} viewBox={`0 0 ${layout.width} ${layout.height}`}>
      {layout.mark ? (
        <G transform={`translate(${layout.mark.x} ${layout.mark.y})`}>
          <Rect width={MARK_SIZE} height={MARK_SIZE} rx={MARK_TILE_RX} fill={MARK_TILE} />
          {STUMPS.map((p) => <Rect key={p.x} {...p} />)}
          <Rect x={BAIL.x} y={BAIL.y} width={BAIL.width} height={BAIL.height} rx={BAIL.rx} fill={BAIL.fill} transform={`rotate(${BAIL.angle} ${BAIL.cx} ${BAIL.cy})`} />
        </G>
      ) : null}
      {layout.word ? (
        <G transform={`translate(${layout.word.x} ${layout.word.y}) scale(${layout.word.scale})`} fill="none" strokeWidth={WORD_STROKE} strokeLinecap="round" strokeLinejoin="round">
          {WORD.letters.map((g) => <Path key={g.x} d={g.d} transform={`translate(${g.x} 0)`} stroke={g.accent ? color.primary : color.foreground} />)}
          <Circle cx={WORD.dot.cx} cy={WORD.dot.cy} r={WORD.dot.r} fill={color.primary} />
        </G>
      ) : null}
    </Svg>
  );
}

/**
 * Top bar. The Fixtures tab carries the full logo; every other tab puts its own heading here instead (`title`, with `info` beside it and `action` before the search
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
          <View style={styles.brand} accessible accessibilityLabel="Fancy.cash"><Logo /></View>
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
  brand: { flex: 1, alignItems: "flex-start" },
});
