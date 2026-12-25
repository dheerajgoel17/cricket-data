/**
 * The live strip's expand morph: a pill above the dock that grows into a panel listing the matches in play, and shrinks back.
 * Adapted from "Expandable Mini Player" by Enzo Manuel Mangano (https://github.com/enzomanuelmangano/demos, `.legacy/src/animations/expandable-mini-player`,
 * `bottom-tab-bar/expanded-sheet/index.tsx`), used with the author's credit: one shared progress value (0 pill, 1 open) drives size, corner radius and the cross-fade of the
 * two contents; a tap opens it, a drag down on the open panel follows the finger 1:1 and on release snaps to open (progress above 0.8) or closed.
 * Theirs: the single-progress morph, the tap + pan gesture pair, the 0.8 release threshold, the press-in scale. Ours: everything else. His sheet grows to the full screen over a
 * tab bar and holds a music player; ours grows to a compact panel of live matches (rows open the fixture), keeps clear of the docked tab bar and the safe area, adds a tap-away
 * layer, `spring.settle` from the tokens, the app's `GlassFill` / card surface and reduced motion. Maths lives in `mini-player-math.ts`.
 */
import { useCallback, useState, useEffect } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { interpolate, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { setAboveDock } from "@/ui/insets";
import type { LiveStripMatch } from "@/lib/live-strip";
import { FROST_SUPPORTED, Frost, useDockTarget } from "@/ui/frost";
import { GlassFill, useGlass } from "@/ui/glass";
import { dragProgress, HEAD_H, lerp, panelHeight, panelWidth, PILL_H, ROW_H, staysOpen, visibleRows } from "@/ui/mini-player-math";
import { LiveDot } from "@/ui/live-pulse";
import { Press } from "@/ui/press";
import { Text } from "@/ui/text";
import { color, dStrong, icon, radius, space, spring, t, TAB_BAR_HEIGHT } from "@/ui/tokens";

const abbr = (m: LiveStripMatch) => m.sides.map((x) => `${x.name.slice(0, 3).toUpperCase()} ${x.score}`.trim()).join("  ·  ");

/** The pill and its panel. `matches` are the matches in play in the order to show them (the first is the pill's); `bottom` is the dock's offset from the screen bottom; `onOpen` opens a match. */
export function MiniPlayer({ matches, bottom, onOpen }: { matches: LiveStripMatch[]; bottom: number; onOpen: (id: string) => void }) {
  const { width: screen } = useWindowDimensions();
  const calm = useReducedMotion();
  const glass = useGlass();
  const under = useDockTarget();
  const frost = !glass && FROST_SUPPORTED && !!under;
  const p = useSharedValue(0);
  const pillW = useSharedValue(0);
  const [open, setOpen] = useState(false);
  const { rows, hidden } = visibleRows(matches);
  const panelH = panelHeight(rows.length, hidden);
  const panelW = panelWidth(screen, space.gutter);

  const finish = useCallback((v: number) => { if (v === 0) setOpen(false); }, []);
  const go = useCallback((to: 0 | 1) => {
    if (to === 1) setOpen(true);
    p.set(calm ? to : withSpring(to, spring.settle, (done) => { if (done) runOnJS(finish)(to); }));
    if (calm && to === 0) setOpen(false);
  }, [p, calm, finish]);

  const tap = () => { void Haptics.selectionAsync(); go(1); };
  const pan = Gesture.Pan()
    .enabled(open)
    .activeOffsetY(10)
    .failOffsetX([-24, 24])
    .onUpdate((e) => { p.set(dragProgress(e.translationY)); })
    .onEnd((e) => { runOnJS(go)(staysOpen(p.get(), e.velocityY) ? 1 : 0); });

  const box = useAnimatedStyle(() => ({
    width: lerp(pillW.get() || panelW, panelW, p.get()),
    height: lerp(PILL_H, panelH, p.get()),
    borderRadius: lerp(PILL_H / 2, radius.card, p.get()),
  }));
  const pillStyle = useAnimatedStyle(() => ({ opacity: interpolate(p.get(), [0, 0.35], [1, 0], "clamp") }));
  const panelStyle = useAnimatedStyle(() => ({ opacity: interpolate(p.get(), [0.5, 1], [0, 1], "clamp") }));

  const shown = matches.length > 0;
  useEffect(() => {
    if (!shown) return;
    setAboveDock(PILL_H + space.snug);
    return () => setAboveDock(0);
  }, [shown]);

  const first = matches[0];
  if (!first) return null;
  const label = matches.map(abbr).join("; ");
  return (
    <>
      {open ? <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Close live matches" onPress={() => go(0)} /> : null}
      <View pointerEvents="box-none" style={[styles.wrap, { bottom: bottom + TAB_BAR_HEIGHT + space.snug }]}>
        <GestureDetector gesture={pan}>
          <Animated.View style={[styles.box, glass ? null : frost ? styles.ring : styles.solid, box]}>
            {glass ? <GlassFill radius={radius.card} /> : <Frost target={under} wash={0.9} />}
            <Animated.View pointerEvents={open ? "none" : "auto"} style={[styles.pillLayer, pillStyle]}>
              <Press accessibilityRole="button" accessibilityLabel={`Live: ${label}. Show live matches`} onPress={tap}
                onLayout={(e) => { pillW.set(e.nativeEvent.layout.width); }} style={styles.pill}>
                <LiveDot />
                <Text numberOfLines={1} style={styles.text}>{abbr(first)}</Text>
                {matches.length > 1 ? <Text style={styles.more}>+{matches.length - 1}</Text> : null}
              </Press>
            </Animated.View>
            <Animated.View pointerEvents={open ? "auto" : "none"} accessibilityViewIsModal={open} style={[styles.panel, { width: panelW, height: panelH }, panelStyle]}>
              <View style={styles.head}>
                <LiveDot />
                <Text style={styles.headText}>Live now</Text>
              </View>
              {rows.map((m) => (
                <Press key={m.id} scale={1} accessibilityRole="button" accessibilityLabel={`${m.sides.map((x) => `${x.name} ${x.score}`.trim()).join(", ")}. Open match`}
                  onPress={() => { go(0); onOpen(m.id); }} style={styles.row}>
                  <View style={styles.grow}>
                    {m.sides.map((x) => (
                      <View key={x.name} style={styles.side}>
                        <Text numberOfLines={1} style={styles.name}>{x.name}</Text>
                        <Text style={styles.score}>{x.score}</Text>
                      </View>
                    ))}
                  </View>
                  <Ionicons name="chevron-forward" size={icon.sm} color={color["muted-foreground"]} />
                </Press>
              ))}
              {hidden ? <View style={styles.foot}><Text style={styles.more}>+{hidden} more in play</Text></View> : null}
            </Animated.View>
          </Animated.View>
        </GestureDetector>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, zIndex: 8 },
  wrap: { position: "absolute", left: 0, right: 0, alignItems: "center", zIndex: 9 },
  box: { overflow: "hidden" },
  ring: { borderWidth: StyleSheet.hairlineWidth, borderColor: color.hairline },
  solid: { backgroundColor: color.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color["control-ring"] },
  pillLayer: { position: "absolute", left: 0, top: 0 },
  pill: { height: PILL_H, flexDirection: "row", alignItems: "center", gap: space.snug, paddingHorizontal: space.gutter },
  text: { ...t.captionLabel, color: color.foreground },
  more: { ...t.captionLabel, color: color["muted-foreground"] },
  panel: { position: "absolute", left: 0, top: 0 },
  head: { height: HEAD_H, flexDirection: "row", alignItems: "center", gap: space.snug, paddingHorizontal: space.gutter },
  headText: { ...t.captionLabel, color: color["muted-foreground"] },
  row: { height: ROW_H, flexDirection: "row", alignItems: "center", gap: space.snug, paddingHorizontal: space.gutter },
  grow: { flex: 1 },
  side: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.snug },
  name: { ...t.footnoteLabel, color: color.foreground, flexShrink: 1 },
  score: { ...dStrong.footnote, color: color.foreground },
  foot: { height: HEAD_H, justifyContent: "center", paddingHorizontal: space.gutter },
});
