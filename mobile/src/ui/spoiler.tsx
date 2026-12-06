/**
 * Credit: "Telegram Spoiler" by Blazej Kustra (github.com/blazejkustra/react-native-effects, MIT, via rnui.dev): hidden text sits under a cloud of drifting sparks, a tap blows the cloud away from the finger and shows
 * the text, and after a few seconds it hides again. His cloud is a native WGSL shader over a view-shot mask; that needs a native module this app does not ship (and it is not Skia), so the cloud here is rebuilt
 * with Reanimated and react-native-svg: three static dot layers drifting on the UI thread (maths in `spoiler-math.ts`).
 * Ours: the wrapper (any children, not only text), tap / accessibility reveal, `autoHide`, reduce motion (static dots, instant reveal), the `duration` token and the colours.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";
import * as Haptics from "expo-haptics";
import { Press } from "@/ui/press";
import { color, duration } from "@/ui/tokens";
import { easeOutCubic } from "@/ui/curves";
import { LAYERS, LOOP_S, burstOffset, coverOpacity, layerDrift, sparkField } from "@/ui/spoiler-math";

/** Hides `children` under a cloud of sparks until tapped, then shows them (and hides them again after `autoHide` ms; 0 keeps them shown). Only for content the user chose to hold back, never for numbers a page needs. */
export function Spoiler({ children, autoHide = 6000, label = "Hidden. Double tap to show", style }: { children: ReactNode; autoHide?: number; label?: string; style?: StyleProp<ViewStyle> }) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [shown, setShown] = useState(false);
  const calm = useReducedMotion();
  const burst = useSharedValue(0);
  const clock = useSharedValue(0);
  const tap = useRef<{ x: number; y: number } | null>(null);
  const [push, setPush] = useState({ x: 0, y: 0 });
  const field = useMemo(() => sparkField(size.w, size.h), [size.w, size.h]);
  const layers = useMemo(() => Array.from({ length: LAYERS }, (_, l) => field.filter((s) => s.layer === l)), [field]);

  useEffect(() => {
    if (shown || calm) { cancelAnimation(clock); return; }
    clock.value = 0;
    clock.value = withRepeat(withTiming(1, { duration: LOOP_S * 1000, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(clock);
  }, [shown, calm, clock]);

  useEffect(() => {
    if (!shown || !autoHide) return;
    const id = setTimeout(() => { burst.value = 0; setShown(false); }, autoHide);
    return () => clearTimeout(id);
  }, [shown, autoHide, burst]);

  const reveal = useCallback(() => {
    setPush(burstOffset(1, { x: size.w / 2, y: size.h / 2 }, tap.current));
    void Haptics.selectionAsync();
    setShown(true);
    burst.value = calm ? 1 : withTiming(1, { duration: duration.moderate, easing: easeOutCubic });
  }, [size.w, size.h, calm, burst]);

  const cover = useAnimatedStyle(() => ({ opacity: coverOpacity(burst.value), transform: [{ translateX: push.x * burst.value }, { translateY: push.y * burst.value }] }));
  const l0 = useAnimatedStyle(() => { const d = layerDrift(clock.value, 0); return { transform: [{ translateX: d.x }, { translateY: d.y }] }; });
  const l1 = useAnimatedStyle(() => { const d = layerDrift(clock.value, 1); return { transform: [{ translateX: d.x }, { translateY: d.y }] }; });
  const l2 = useAnimatedStyle(() => { const d = layerDrift(clock.value, 2); return { transform: [{ translateX: d.x }, { translateY: d.y }] }; });
  const drift = [l0, l1, l2];
  const covered = !shown;
  // The cover stays mounted while it is blown away, then goes.
  const [veil, setVeil] = useState(true);
  useEffect(() => {
    if (!shown) { setVeil(true); return; }
    const id = setTimeout(() => setVeil(false), calm ? 0 : duration.moderate);
    return () => clearTimeout(id);
  }, [shown, calm]);

  return (
    <Press scale={1} disabled={shown} onPressIn={(e) => { tap.current = { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY }; }} onPress={reveal}
      accessibilityRole="button" accessibilityLabel={covered ? label : undefined} accessibilityState={{ expanded: shown }} style={style}>
      <View onLayout={(e) => { const { width, height } = e.nativeEvent.layout; setSize((s) => (s.w === width && s.h === height ? s : { w: width, h: height })); }}
        importantForAccessibility={covered ? "no-hide-descendants" : "auto"} style={{ opacity: covered ? 0 : 1 }}>
        {children}
      </View>
      {veil ? (
        <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, top: 0, width: size.w, height: size.h }, cover]}>
          {layers.map((dots, l) => (
            <Animated.View key={l} style={[{ position: "absolute", left: 0, top: 0, width: size.w, height: size.h }, drift[l]]}>
              <Svg width={size.w} height={size.h}>
                {dots.map((d, i) => <Circle key={i} cx={d.x} cy={d.y} r={d.r} fill={color["muted-foreground"]} fillOpacity={d.o} />)}
              </Svg>
            </Animated.View>
          ))}
        </Animated.View>
      ) : null}
    </Press>
  );
}
