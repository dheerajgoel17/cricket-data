/* Strip <-> icon morph (scale + crossfade, anchored left) adapted from Ritesh's Expandable Bottom Tabs (rit3zh/expandable-bottom-tabs, via rnui.dev; no licence file upstream).
   His is a native tab strip with a blur pulse and extra accessory segments; here only the scale/crossfade idea (ui/tab-morph.ts) is used on our docked bar. Surface morph, lens, swipe, haptics and the quick-action popover are ours. */
import { useEffect, useState, type ComponentProps } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { ReduceMotion, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import Svg, { Rect } from "react-native-svg";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import * as Haptics from "expo-haptics";
import type { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTabDock } from "@/components/tab-dock-scroll";
import { quickActions, requestQuick } from "@/lib/quick-actions";
import { TABS } from "@/lib/tabs";
import { FROST_SUPPORTED, Frost, useDockTarget } from "@/ui/frost";
import { GlassFill, useGlass } from "@/ui/glass";
import { LiveStrip } from "@/ui/live-strip";
import { Press } from "@/ui/press";
import { TabPopover } from "@/ui/tab-popover";
import { Text } from "@/ui/text";
import { easeInOut } from "@/ui/curves";
import { iconLayer, stripLayer } from "@/ui/tab-morph";
import { TAB_DOCK_MARGIN } from "@/ui/insets";
import { color, duration, icon, spring, TAB_BAR_HEIGHT, t, tint } from "@/ui/tokens";

type Props = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

const AnimatedRect = Animated.createAnimatedComponent(Rect);
const LENS_H = TAB_BAR_HEIGHT - 8;
// opaque: with no blur behind it, rows showing faintly through read as a smudge
const DOCK_FILL = color.card;

export function TabBar({ state, emitter, navigateToTab, insets }: Props) {
  const route = state.routes[state.index];
  const active = TABS.find(({ name }) => name === route?.name);
  const { compact, expand } = useTabDock(route?.key);
  const reduceMotion = useReducedMotion();
  const { width } = useWindowDimensions();
  const left = Math.max(12, insets.left);
  const right = Math.max(12, insets.right);
  const availableWidth = width - left - right;
  const tabWidth = Math.min(80, availableWidth / TABS.length);
  const expandedWidth = tabWidth * TABS.length;
  const expandedLeft = (availableWidth - expandedWidth) / 2;
  const progress = useSharedValue(compact ? 1 : 0);
  // Morph the SVG surface without changing the tabs' or scroll view's layout.
  const surfaceProps = useAnimatedProps(() => {
    const shape = reduceMotion ? Number(compact) : progress.get();
    return {
      x: expandedLeft * (1 - shape),
      width: expandedWidth + (TAB_BAR_HEIGHT - expandedWidth) * shape,
    };
  });
  // Same morph for the iOS 26 glass pill: the glass view takes the shape (radius is fixed, only the box changes), the opacity of the tabs on top is separate so no glass parent fades.
  const glass = useGlass();
  // Android 12+ (and iOS before 26): the same pill, frosted over the focused screen
  const under = useDockTarget();
  const frost = !glass && FROST_SUPPORTED && !!under;
  const glassBox = useAnimatedStyle(() => {
    const shape = reduceMotion ? Number(compact) : progress.get();
    return { left: expandedLeft * (1 - shape), width: expandedWidth + (TAB_BAR_HEIGHT - expandedWidth) * shape };
  });
  const expandedStyle = useAnimatedStyle(() => {
    const { opacity, scale } = stripLayer(reduceMotion ? Number(compact) : progress.get());
    return { opacity, transform: [{ scale }] };
  });
  const compactStyle = useAnimatedStyle(() => {
    const { opacity, scale } = iconLayer(reduceMotion ? Number(compact) : progress.get());
    return { opacity, transform: [{ scale }] };
  });
  // The active-tab lens: a capsule behind the chosen tab that slides to the next one (iOS 26: a clear glass lens; elsewhere a tinted Material-style indicator).
  const lensX = useSharedValue(state.index * tabWidth);
  useEffect(() => {
    lensX.set(reduceMotion ? state.index * tabWidth : withSpring(state.index * tabWidth, spring.settle));
  }, [state.index, tabWidth, reduceMotion, lensX]);
  const lensStyle = useAnimatedStyle(() => ({ transform: [{ translateX: lensX.get() }] }));
  useEffect(() => {
    progress.set(withTiming(compact ? 1 : 0, {
      duration: reduceMotion ? duration.instant : duration.base,
      easing: easeInOut,
      reduceMotion: ReduceMotion.Never,
    }));
  }, [compact, progress, reduceMotion]);

  // long-press a tab: its quick actions rise out of the dock (ui/tab-popover.tsx); picking one opens that tab and tells its screen what to show
  const [quick, setQuick] = useState<number | null>(null);
  const quickTab = quick == null ? undefined : state.routes[quick];
  function openQuick(index: number) {
    const name = state.routes[index]?.name;
    if (!name || !quickActions(name).length) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setQuick(index);
  }

  function select(index: number) {
    const route = state.routes[index];
    if (!route) return;
    const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
    if (index === state.index || event.defaultPrevented) return;
    expand();
    void Haptics.selectionAsync();
    navigateToTab(route.key);
  }

  const swipe = Gesture.Pan()
    .activeOffsetX([-16, 16])
    .failOffsetY([-12, 12])
    .maxPointers(1)
    .runOnJS(true)
    .onEnd(({ translationX, translationY }, success) => {
      if (!success || Math.abs(translationX) < 36 || Math.abs(translationX) <= Math.abs(translationY)) return;
      select(state.index + (translationX < 0 ? 1 : -1));
    });

  const bottom = Math.max(TAB_DOCK_MARGIN, insets.bottom);
  return (
    <>
    <LiveStrip bottom={bottom} />
    {quick != null && quickTab ? (
      <TabPopover actions={quickActions(quickTab.name)} anchorX={left + expandedLeft + (quick + 0.5) * tabWidth} bottom={bottom}
        onPick={(a) => { select(quick); requestQuick(quickTab.name, a.intent); }} onClose={() => setQuick(null)} />
    ) : null}
    <View pointerEvents="box-none" style={[styles.dock, { bottom, left, right }]}>
      <View pointerEvents="none" aria-hidden style={StyleSheet.absoluteFill}>
        {glass ? (
          <Animated.View style={[styles.glassBox, glassBox]}>
            <GlassFill radius={TAB_BAR_HEIGHT / 2} />
          </Animated.View>
        ) : frost ? (
          <Animated.View style={[styles.glassBox, styles.frostBox, glassBox]}>
            <Frost target={under} wash={0.9} />
          </Animated.View>
        ) : (
          <Svg width="100%" height={TAB_BAR_HEIGHT}>
            <AnimatedRect animatedProps={surfaceProps} height={TAB_BAR_HEIGHT} rx={TAB_BAR_HEIGHT / 2} fill={DOCK_FILL} />
          </Svg>
        )}
      </View>
      <GestureDetector gesture={swipe.enabled(!compact)} touchAction="pan-y">
        <Animated.View accessibilityRole="tablist" pointerEvents={compact ? "none" : "auto"}
          accessibilityElementsHidden={compact} aria-hidden={compact} importantForAccessibility={compact ? "no-hide-descendants" : "auto"}
          style={[styles.bar, expandedStyle]}>
          <Animated.View pointerEvents="none" style={[styles.lens, { width: tabWidth }, lensStyle]}>
            <View style={[styles.lensFill, glass ? null : styles.lensSolid]}>{glass ? <GlassFill radius={LENS_H / 2} clear /> : null}</View>
          </Animated.View>
          {state.routes.map((route, i) => {
            const t = TABS.find((x) => x.name === route.name);
            if (!t) return null;
            const on = state.index === i;
            const tint = on ? color.primary : color["muted-foreground"];
            return (
              <Press
                key={route.key}
                scale={0.94}
                accessibilityRole="tab"
                accessibilityLabel={t.label}
                accessibilityState={{ selected: on }}
                tabIndex={compact ? -1 : 0}
                onPress={() => select(i)}
                onLongPress={() => openQuick(i)}
                delayLongPress={350}
                style={[styles.tab, { width: tabWidth }]}>
                <Ionicons name={on ? t.on : t.icon} size={icon.lg} color={tint} />
                <Text style={[styles.label, { color: tint }]} numberOfLines={1}>{t.label}</Text>
              </Press>
            );
          })}
        </Animated.View>
      </GestureDetector>
      {active && (
        <Animated.View pointerEvents={compact ? "auto" : "none"}
          accessibilityElementsHidden={!compact} aria-hidden={!compact} importantForAccessibility={compact ? "auto" : "no-hide-descendants"}
          style={[styles.compact, compactStyle]}>
          <Press accessibilityRole="button" accessibilityLabel={`Show navigation tabs, current section ${active.label}`}
            tabIndex={compact ? 0 : -1} onPress={expand} style={styles.compactButton}>
            <Ionicons name={active.on} size={icon.lg} color={color.primary} />
          </Press>
        </Animated.View>
      )}
    </View>
    </>
  );
}

const styles = StyleSheet.create({
  dock: { position: "absolute", zIndex: 10, alignItems: "center" },
  glassBox: { position: "absolute", top: 0, height: TAB_BAR_HEIGHT },
  frostBox: { borderRadius: TAB_BAR_HEIGHT / 2, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth, borderColor: color.hairline },
  bar: { flexDirection: "row", justifyContent: "center", maxWidth: "100%", transformOrigin: "left center" },
  lens: { position: "absolute", top: 4, left: 0, height: LENS_H, paddingHorizontal: 4 },
  lensFill: { flex: 1, borderRadius: LENS_H / 2, overflow: "hidden" },
  lensSolid: { backgroundColor: tint.hex(color.primary, 0.14) },
  compact: { position: "absolute", left: 0, bottom: 0, transformOrigin: "left center" },
  compactButton: { width: TAB_BAR_HEIGHT, height: TAB_BAR_HEIGHT, alignItems: "center", justifyContent: "center" },
  tab: { height: TAB_BAR_HEIGHT, alignItems: "center", justifyContent: "center", gap: 2 },
  label: { ...t.captionLabel, maxWidth: "100%" },
});
