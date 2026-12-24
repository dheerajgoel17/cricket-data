/**
 * Frosted chrome: the blur behind the app's floating surfaces (dock, live pill, a header once content is under it). Never behind rows of data.
 * iOS draws it (`expo-blur`); a build without the native module (an over-the-air update can reach one) keeps the solid fill, and so does Android:
 * it blurs a recorded copy of the content, redone on every scrolled frame, several ms for a blur a 90% wash all but hides. So on Android the targets are plain Views.
 * iOS 26 has its own glass (`ui/glass.tsx`), which callers try first.
 *
 * The dock lives outside the screens, so each tab screen's `DockTarget` registers itself as the thing under the dock while it has focus.
 */
import { useCallback, useRef, useSyncExternalStore, type ComponentRef, type ReactNode, type RefObject } from "react";
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useFocusEffect } from "expo-router";
import { requireOptionalNativeModule } from "expo";
import { color } from "@/ui/tokens";

type BlurLib = typeof import("expo-blur");
export type FrostRef = RefObject<ComponentRef<typeof View> | null>;

function load(): BlurLib | null {
  if (Platform.OS !== "ios") return null;
  try {
    if (!requireOptionalNativeModule("ExpoBlur")) return null;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("expo-blur") as BlurLib;
  } catch {
    return null;
  }
}
const lib = load();
export const FROST_SUPPORTED = lib !== null;

export function FrostTarget({ ref, style, children }: { ref?: FrostRef; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  if (!lib) return <View ref={ref} style={style}>{children}</View>;
  return <lib.BlurTargetView ref={ref} style={style}>{children}</lib.BlurTargetView>;
}

/** Fills its parent (which gives the shape, with `overflow: "hidden"`): the blur, then a wash of the card colour so text on it keeps its contrast. Nothing where unsupported. */
export function Frost({ target, wash = 0.78, tone = color.background }: { target?: FrostRef | null; wash?: number; /** The wash colour (a hex colour). */ tone?: string }) {
  if (!lib) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <lib.BlurView blurTarget={target ?? undefined} tint="dark" intensity={90} style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: tone, opacity: wash }]} />
    </View>
  );
}

let dock: FrostRef | null = null;
const listeners = new Set<() => void>();
const publish = (next: FrostRef | null) => { dock = next; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** What the dock and the live pill blur: the focused tab screen's content. Null until one has registered, and then they stay solid. */
export const useDockTarget = () => useSyncExternalStore(subscribe, () => dock, () => null);

export function DockTarget({ style, children }: { style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  useFocusEffect(useCallback(() => {
    publish(ref);
    return () => { if (dock === ref) publish(null); };
  }, []));
  return <FrostTarget ref={ref} style={[{ flex: 1 }, style]}>{children}</FrostTarget>;
}
