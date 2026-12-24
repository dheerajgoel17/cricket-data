import type { ReactNode } from "react";
import { Button } from "@/ui/button";
import { IconBadge } from "@/ui/icon-badge";
import { Rise } from "@/ui/motion";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { StyleSheet, View } from "react-native";
import { Text } from "@/ui/text";
import { color, radius, space, tint, type, t } from "@/ui/tokens";

export type EmptyArt = "rows" | "match" | "chart" | "search" | "offline";

const LINE = tint.white(0.15), FAINT = tint.white(0.08);
const bar = (x: number, y: number, w: number, h: number, fill: string, key?: number) => <Rect key={key} x={x} y={y} width={w} height={h} rx={Math.min(h / 2, 3)} fill={fill} />;

/** What goes on the front card: the shape of the thing that will be listed here, with one green mark (the site's `FRONT`). */
const FRONT: Record<EmptyArt, ReactNode> = {
  rows: <><Circle cx={52} cy={58} r={10} fill={LINE} />{bar(70, 49, 46, 6, LINE)}{bar(70, 61, 28, 5, FAINT)}{[8, 14, 6, 20, 11].map((h, i) => bar(140 + i * 9, 70 - h, 5, h, i === 3 ? color.primary : LINE, i))}</>,
  match: <><Circle cx={50} cy={49} r={7} fill={LINE} /><Circle cx={50} cy={68} r={7} fill={FAINT} />{bar(64, 46, 52, 6, LINE)}{bar(64, 65, 40, 6, FAINT)}{bar(156, 46, 24, 6, LINE)}<Circle cx={177} cy={68} r={3.5} fill={color.primary} /></>,
  chart: <>{[14, 24, 10, 30, 20, 16, 34, 22].map((h, i) => bar(45 + i * 17, 76 - h, 10, h, i === 6 ? color.primary : i % 2 ? FAINT : LINE, i))}<Path d="M40 57H180" stroke={tint.white(0.25)} strokeDasharray="3 4" /></>,
  search: <><Circle cx={54} cy={57} r={8} stroke={color.primary} strokeWidth={2.5} fill="none" /><Path d="M60 63l6 6" stroke={color.primary} strokeWidth={2.5} strokeLinecap="round" />{bar(78, 54, 68, 6, LINE)}</>,
  offline: <>{bar(52, 54, 40, 6, LINE)}{bar(52, 66, 24, 5, FAINT)}<Path d="M104 58H128M148 58H172" stroke={tint.white(0.25)} strokeWidth={3} strokeLinecap="round" /><Path d="M134 52l8 12M142 52l-8 12" stroke={color.miss} strokeWidth={2.5} strokeLinecap="round" /></>,
};

/** Three stacked cards, the front one a ghost of a real row, so the space says what belongs in it. Decoration only. */
function Ghost({ art }: { art: EmptyArt }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={220} height={96} viewBox="0 0 220 96">
        <Rect x={44.5} y={6.5} width={131} height={40} rx={10} fill={color.card} stroke={tint.white(0.05)} />
        <Rect x={34.5} y={18.5} width={151} height={44} rx={11} fill={color.card} stroke={tint.white(0.08)} />
        <Rect x={24.5} y={32.5} width={171} height={51} rx={12} fill={color.secondary} stroke={tint.white(0.15)} />
        {FRONT[art]}
      </Svg>
    </View>
  );
}

/**
 * Empty section / page (the site's EmptyState): a ghost of what belongs here, a short title, one supporting line and, where there is a way on, one button.
 * Centred on the page's own background, no box. `compact` (a named section under a heading) is the words alone in a dashed slot.
 */
export function EmptyState({
  art = "rows",
  icon,
  title,
  body,
  action,
  compact,
}: {
  art?: EmptyArt;
  /** Replaces the drawing, for a state the four shapes do not describe. */
  icon?: ReactNode;
  title: string;
  body?: string;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <View style={[styles.box, compact ? styles.compact : styles.pad]} accessibilityRole="text">
      {icon ? <IconBadge size={40}>{icon}</IconBadge> : compact ? null : <Rise><Ghost art={art} /></Rise>}
      <Rise i={1} on={!compact} style={styles.words}>
        <Text style={[styles.title, !compact && styles.lead]}>{title}</Text>
        {body ? <Text style={styles.body}>{body}</Text> : null}
      </Rise>
      {action ? <Rise i={2} on={!compact}>{action}</Rise> : null}
    </View>
  );
}

/**
 * A load that failed: the same quiet surface as `EmptyState` plus one "Try again" button that re-runs the request (`onRetry`, usually `query.refetch`).
 * Use it wherever a screen says "Could not load…"; never a sentence telling the person to reopen the page.
 */
export function ErrorState({ title, body = "Check your connection and try again.", onRetry, compact }: { title: string; body?: string; onRetry: () => void; compact?: boolean }) {
  return <EmptyState art="offline" compact={compact} title={title} body={body} action={<Button size="sm" variant="secondary" label="Try again" onPress={onRetry} />} />;
}

const styles = StyleSheet.create({
  box: { alignItems: "center", gap: space.stack },
  pad: { paddingHorizontal: space.gutter, paddingVertical: space.group },
  compact: { paddingHorizontal: space.inset, paddingVertical: space.section, borderWidth: 1, borderStyle: "dashed", borderColor: color.border, borderRadius: radius.card },
  words: { gap: space.tight, maxWidth: 384 },
  title: { ...t.bodyLabel, color: color.foreground, textAlign: "center" },
  lead: { ...type.title },
  body: { ...type.callout, color: color["muted-foreground"], textAlign: "center" },
});
