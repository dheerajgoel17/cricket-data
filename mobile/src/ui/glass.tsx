import { useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { color } from "@/ui/tokens";

type GlassModule = typeof import("expo-glass-effect");

/**
 * The system's Liquid Glass (iOS 26), or nothing. `expo-glass-effect` draws it in the OS compositor, so it costs the JavaScript thread and the GPU nothing we pay for;
 * on Android, on iOS before 26, and in a build that does not contain the native module it is absent, and every caller keeps today's solid surface.
 * The module is required inside a `try` so an over-the-air update can never crash a build that predates it.
 */
function load(): GlassModule | null {
  if (Platform.OS !== "ios") return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const m = require("expo-glass-effect") as GlassModule;
    return m.isLiquidGlassAvailable() ? m : null;
  } catch {
    return null;
  }
}
const native = load();

/** True where the phone can draw system glass (a static fact of the build and the OS). */
export const GLASS_SUPPORTED = native !== null;

/**
 * Whether to draw glass right now: supported, and the phone's Reduce Transparency setting is off (then every glass surface falls back to its solid tint, which keeps text legible).
 * Always false off iOS 26, so a caller can branch on it without a platform check.
 */
export function useGlass(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (!GLASS_SUPPORTED) return;
    let live = true;
    void AccessibilityInfo.isReduceTransparencyEnabled().then((on) => { if (live) setReduced(on); });
    const sub = AccessibilityInfo.addEventListener("reduceTransparencyChanged", setReduced);
    return () => { live = false; sub.remove(); };
  }, []);
  return GLASS_SUPPORTED && !reduced;
}

/** A solid stand-in for glass: the control fill and ring the app already uses for quiet round and pill controls. */
export const glassFallback: ViewStyle = { backgroundColor: color["control-fill"], borderWidth: StyleSheet.hairlineWidth, borderColor: color["control-ring"] };

/**
 * A glass surface that fills its parent (give the parent the shape: size and `borderRadius`; pass the same radius as `radius`). Renders nothing when glass is off, so the parent
 * keeps its own solid fill (`useGlass()` tells it which to wear). `clear` is the thinner glass for use over photographs; `regular` (default) is for controls over content.
 * Never put it behind more than a control's worth of area, and never behind rows of data: glass is for chrome that floats.
 */
export function GlassFill({ radius, clear, interactive, style, children }: { radius: number; clear?: boolean; interactive?: boolean; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const on = useGlass();
  if (!on || !native) return null;
  const GlassView = native.GlassView;
  return (
    <GlassView
      pointerEvents="none"
      colorScheme="dark"
      glassEffectStyle={clear ? "clear" : "regular"}
      isInteractive={interactive}
      style={[StyleSheet.absoluteFill, { borderRadius: radius }, style]}>
      {children}
    </GlassView>
  );
}

/** Wraps children over a glass surface when it is on, over `fallback` when it is not. For a control that is only its own background and content. */
export function Glass({ radius, clear, interactive, fallback = glassFallback, style, children }: { radius: number; clear?: boolean; interactive?: boolean; fallback?: ViewStyle; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const on = useGlass();
  return (
    <View style={[{ borderRadius: radius, overflow: "hidden" }, on ? null : fallback, style]}>
      <GlassFill radius={radius} clear={clear} interactive={interactive} />
      {children}
    </View>
  );
}
