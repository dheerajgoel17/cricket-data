import { useEffect, useRef, type ComponentRef, type ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type TextStyle } from "react-native";
import { ROUND, RoundButton } from "@/ui/round-button";
import { Text } from "@/ui/text";
import Animated, { type AnimatedStyle } from "react-native-reanimated";
import { usePathname } from "expo-router";
import { backEntries, setMenu, setTitle } from "@/lib/back-history";
import { goBack } from "@/lib/nav";
import { ChevronLeft } from "@/ui/icons";
import { font, color, space, type, t, icon, HEADER_HEIGHT } from "@/ui/tokens";

/**
 * The bar over a page one level down (a match, a player), as in the reference app: a round back button, the name and what it is centred, and round buttons at the right
 * (save, share). The brand stays on the tabs.
 * Optional `titleStyle` / `subtitleStyle` (e.g. scroll opacity) so a hero name below is not doubled at the top of the page.
 */
export function PageHeader({ title, subtitle, right, buttons = 1, titleStyle, subtitleStyle }: {
  title: string; subtitle?: string; right?: ReactNode; buttons?: number;
  titleStyle?: StyleProp<AnimatedStyle<TextStyle>>;
  subtitleStyle?: StyleProp<AnimatedStyle<TextStyle>>;
}) {
  const path = usePathname();
  const backRef = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => { setTitle(path, title); }, [path, title]); // the back-history menu on the next page names this one by its title
  // holding Back lists the pages behind this one (lib/back-history.ts); with none behind, the hold does nothing and the tap is as ever
  const openHistory = () => {
    if (!backEntries(path).length) return;
    backRef.current?.measureInWindow((x, y, _w, h) => setMenu({ x, y: y + h }));
  };
  const side = { width: right ? buttons * ROUND + (buttons - 1) * space.tight : ROUND }; // both sides as wide as the buttons, so the title stays centred
  return (
    <View style={styles.bar}>
      <View ref={backRef} collapsable={false} style={[side, { alignItems: "flex-start" }]}>
        <RoundButton label="Back" hint="Hold for earlier pages" onPress={goBack} onLongPress={openHistory}>
          <ChevronLeft size={icon.lg} color={color.foreground} />
        </RoundButton>
      </View>
      <View style={styles.mid} accessibilityRole="header">
        <Animated.Text style={[styles.title, titleStyle]} numberOfLines={1}>{title}</Animated.Text>
        {subtitle ? <Animated.Text style={[styles.subtitle, subtitleStyle]} numberOfLines={1}>{subtitle}</Animated.Text> : null}
      </View>
      <View style={[side, styles.right]}>{right}</View>
    </View>
  );
}

export { RoundButton } from "@/ui/round-button";

const styles = StyleSheet.create({
  bar: { height: HEADER_HEIGHT, flexDirection: "row", alignItems: "center", gap: space.snug, paddingHorizontal: space.gutter },
  mid: { flex: 1, alignItems: "center", gap: 1 },
  title: { ...t.bodyStrong, color: color.foreground },
  subtitle: { ...type.footnote, color: color["muted-foreground"] },
  right: { flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: space.tight },
});
