import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/ui/text";
import { LiveDot } from "@/ui/live-pulse";
import { cap, color, space, tint, w } from "@/ui/tokens";

export type StatusTone = "live" | "inPlay" | "session" | "pending" | "void" | "hit" | "miss" | "muted";
export type StatusSurface = "plain" | "soft" | "outline" | "dot";

/**
 * The one status-mark recipe — twin of web `StatusLabel` (components/app/status-label.tsx). Tone = meaning, surface = how it is drawn;
 * never hand-write a coloured Text or a one-off Badge for LIVE / In play line / session / VOID / Not in XI / Hit / Miss.
 * Tones: live · inPlay (red) · session · pending (amber) · void (grey, "did not play") · hit (primary) · miss (red) · muted (grey).
 * Surfaces: plain (caption) · soft (caption beside a name / in a header) · outline (caption in a table slot) · dot (pulse + text). No surface draws a background or border container.
 */
export function StatusLabel({
  tone = "muted",
  surface = "plain",
  children,
}: {
  tone?: StatusTone;
  surface?: StatusSurface;
  children?: ReactNode;
}) {
  const label = children ?? (tone === "live" ? "Live" : tone === "inPlay" ? "In play line" : tone === "void" ? "VOID" : null);
  const fg = FG[tone];
  const pulse = tone === "live" || tone === "inPlay"; // LIVE and In play line stand out with the on-air dot on every surface
  const text = <Text numberOfLines={1} ellipsizeMode="tail" style={[styles.text, styles.fit, { color: fg }]}>{label}</Text>; // truncates, never overflows its slot
  const body = pulse ? <View style={styles.dotRow}><LiveDot />{text}</View> : text;
  return <View accessibilityRole="text" style={styles.plainBox}>{body}</View>; // soft / outline / dot / plain: coloured caption only, no fill or border
}

const FG: Record<StatusTone, string> = {
  live: color.destructive,
  inPlay: color.miss,
  miss: color.miss,
  session: color.amber,
  pending: color.amber,
  void: color["muted-foreground"],
  hit: color.primary,
  muted: color["muted-foreground"],
};

const styles = StyleSheet.create({
  text: { ...cap, ...w.strong, fontSize: 11 },
  dotRow: { flexDirection: "row", alignItems: "center", gap: space.tight, flexShrink: 1 },
  plainBox: { alignSelf: "flex-start", maxWidth: "100%" },
  fit: { flexShrink: 1 },
});
