import type { ReactNode } from "react";
import { StyleSheet } from "react-native";
import * as Haptics from "expo-haptics";
import { GlassFill, useGlass } from "@/ui/glass";
import { Press } from "@/ui/press";
import { hitSlopFor } from "@/ui/platform";
import { color, state } from "@/ui/tokens";

/** Diameter of the round header / sheet buttons (the drawing; the touch target is topped up to the platform minimum by `hitSlopFor`). */
export const ROUND = 40;

/** The app's one round icon button (back, search, account, share, close, save): a quiet filled circle with a hairline ring and its icon. An optional `onLongPress` (the back button's history menu) replaces the tap only on a hold; `haptic={false}` silences the tap. Never restyle a `Press` into a circle by hand. */
export function RoundButton({ label, onPress, onLongPress, hint, children, active, haptic = true }: { label: string; onPress: () => void; onLongPress?: () => void; hint?: string; children: ReactNode; active?: boolean; haptic?: boolean }) {
  const glass = useGlass();
  return (
    <Press accessibilityRole="button" accessibilityLabel={label} accessibilityHint={onLongPress ? hint : undefined} accessibilityState={{ selected: !!active }} hitSlop={hitSlopFor(ROUND)} onPress={() => { if (haptic) void Haptics.selectionAsync(); onPress(); }} onLongPress={onLongPress ? () => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); onLongPress(); } : undefined} delayLongPress={350} style={({ pressed }) => [styles.round, glass ? styles.roundGlass : styles.roundSolid, pressed && state.pressed]}>
      <GlassFill radius={ROUND / 2} />
      {children}
    </Press>
  );
}

const styles = StyleSheet.create({
  round: { width: ROUND, height: ROUND, borderRadius: ROUND / 2, alignItems: "center", justifyContent: "center" },
  // On iOS 26 the system glass is the fill and the ring; elsewhere the quiet fill and hairline ring.
  roundSolid: { backgroundColor: color["control-fill"], borderWidth: StyleSheet.hairlineWidth, borderColor: color["control-ring"] },
  roundGlass: { overflow: "hidden" },
});
