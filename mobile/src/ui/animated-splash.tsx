import { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import * as SplashScreen from "expo-splash-screen";
import { Text } from "@/ui/text";
import { BAIL, STUMPS } from "@/ui/brand";
import { color, fs, duration } from "@/ui/tokens";
import { easeOutCubic, easeOutExpo, bounce } from "@/ui/curves";

/** The mark's drawing units (the site's `BrandMark`: a 64-unit tile) and the size it is drawn at. */
const SIZE = 112, U = SIZE / 64;
/** The shortest the splash stays up, so the drawing is seen through, and how long it takes to dissolve into the app. */
const MIN_MS = 1100, FADE_MS = 300;
const out = easeOutCubic;

/**
 * The splash after the system's: the same black, then the three stumps rise in turn and the bail springs off the tallest, the wordmark rises under it, and
 * the whole thing dissolves into the app once its fonts are in. Only transforms and opacity, all on the UI thread, so it is as light on a low-end phone as on a new one. The system splash
 * is plain black (no image: a launcher icon is masked differently by every phone), so this is the first thing drawn. With the phone's reduce-motion on, the mark is simply there and fades out.
 */
export function AnimatedSplash({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const calm = useReducedMotion();
  const t0 = useRef(Date.now());
  const low = useSharedValue(calm ? 1 : 0), mid = useSharedValue(calm ? 1 : 0), tall = useSharedValue(calm ? 1 : 0), bail = useSharedValue(calm ? 1 : 0);
  const word = useSharedValue(calm ? 1 : 0), shell = useSharedValue(1);

  useEffect(() => {
    if (calm) return;
    low.value = withTiming(1, { duration: duration.moderate, easing: out });
    mid.value = withDelay(150, withTiming(1, { duration: duration.moderate, easing: out }));
    tall.value = withDelay(270, withTiming(1, { duration: duration.moderate, easing: out }));
    bail.value = withDelay(430, withSpring(1, bounce.splash));
    word.value = withDelay(620, withTiming(1, { duration: duration.moderate, easing: out })); // in the system font, so it never waits for the app's fonts
  }, [calm, low, mid, tall, bail, word]);

  // Everything above runs on the UI thread from the first frame, so it plays through even while the JS thread is busy mounting the app (the app mounts the moment its fonts are in). Only the
  // dissolve waits on JS: for the app to be ready and for the splash to have been up for MIN_MS, counted from its first frame.
  useEffect(() => {
    if (!ready) return;
    const wait = Math.max(0, MIN_MS - (Date.now() - t0.current));
    const id = setTimeout(() => { shell.value = withTiming(0, { duration: FADE_MS, easing: easeOutExpo }, (finished) => { if (finished) scheduleOnRN(onDone); }); }, wait);
    return () => clearTimeout(id);
  }, [ready, shell, onDone]);

  const lowS = useAnimatedStyle(() => ({ transform: [{ scaleY: low.value }] }));
  const midS = useAnimatedStyle(() => ({ transform: [{ scaleY: mid.value }] }));
  const tallS = useAnimatedStyle(() => ({ transform: [{ scaleY: tall.value }] }));
  const bailS = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - bail.value) * 8 * U }, { rotate: `${-18 * bail.value}deg` }, { scale: bail.value }] }));
  const wordS = useAnimatedStyle(() => ({ opacity: word.value, transform: [{ translateY: (1 - word.value) * 10 }] }));
  const shellS = useAnimatedStyle(() => ({ opacity: shell.value, transform: [{ scale: 1 + (1 - shell.value) * 0.05 }] }));

  const piece = (p: { x: number; y: number; width: number; height: number; rx: number; fill: string }) => ({ position: "absolute" as const, left: p.x * U, top: p.y * U, width: p.width * U, height: p.height * U, borderRadius: p.rx * U, backgroundColor: p.fill });
  return (
    <Animated.View style={[styles.fill, shellS]} pointerEvents="none" onLayout={() => void SplashScreen.hideAsync()}>
      <View style={styles.center}>
        <View style={{ width: SIZE, height: SIZE }}>
          {[lowS, midS, tallS].map((grow, i) => <Animated.View key={STUMPS[i]!.x} style={[piece(STUMPS[i]!), grow, { transformOrigin: "bottom" } as object]} />)}
          <Animated.View style={[piece(BAIL), bailS]} />
        </View>
        <Animated.View style={wordS}><Text style={styles.word}>Fancy.cash</Text></Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill, backgroundColor: color.background, zIndex: 100 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14 },
  word: { fontSize: fs.display, fontWeight: "700", letterSpacing: -0.5, color: color.foreground },
});
