/* The cards of the team and ground pages, twin of the site's `components/app/insight-cards.tsx`: a quiet title, one figure that answers it, then the picture behind the figure. */
import { usePageTint } from "@/ui/page-tint";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Press } from "@/ui/press";
import { Text } from "@/ui/text";
import { ChevronRight } from "@/ui/icons";
import { color, num, space, surface, t, tint, type } from "@/ui/tokens";

export function InsightCard({ title, aside, value, unit, note, onMore, moreLabel, children }: {
  title: string; aside?: string; value?: ReactNode; unit?: string; note?: string; onMore?: () => void; moreLabel?: string; children?: ReactNode;
}) {
  const page = usePageTint();
  return (
    <View style={[styles.card, page && { backgroundColor: page.card }]} accessibilityLabel={title}>
      <View style={styles.body}>
        <View style={styles.head}>
          <Text style={styles.title} numberOfLines={1} accessibilityRole="header">{title}</Text>
          {aside ? <Text style={styles.meta}>{aside}</Text> : null}
        </View>
        {value != null ? (
          <View style={styles.valueRow}><Text style={styles.stat}>{value}</Text>{unit ? <Text style={styles.unit}>{unit}</Text> : null}</View>
        ) : null}
        {children}
        {note ? <Text style={styles.meta}>{note}</Text> : null}
      </View>
      {onMore ? (
        <Press scale={1} onPress={onMore} accessibilityRole="button" style={({ pressed }) => [styles.more, pressed && styles.pressed]}>
          <Text style={styles.moreText}>{moreLabel}</Text>
          <ChevronRight color={color["muted-foreground"]} />
        </Press>
      ) : null}
    </View>
  );
}

const pct = (n: number) => `${Math.round(n)}%`;

function Track({ share, lead, height = 8 }: { share: number; lead: boolean; height?: number }) {
  return (
    <View style={[styles.track, { height, borderRadius: height / 2 }]}>
      <View style={{ width: `${Math.max(0, Math.min(100, share))}%`, height, borderRadius: height / 2, backgroundColor: lead ? color.primary : tint.white(0.4) }} />
    </View>
  );
}

/** Separate rates one under the other (won batting first, won chasing): each has its own bar out of 100%, the best one green. */
export function RateRows({ rows }: { rows: { label: string; pct: number | null; sub: string }[] }) {
  const best = Math.max(...rows.map((r) => r.pct ?? -1));
  return (
    <View style={{ gap: space.stack }}>
      {rows.map((r) => (
        <View key={r.label} style={{ gap: space.tight }} accessible accessibilityLabel={`${r.label}: ${r.pct == null ? "no matches" : pct(r.pct)}, ${r.sub}`}>
          <View style={styles.head}>
            <Text style={styles.label} numberOfLines={1}>{r.label} <Text style={styles.meta}>{r.sub}</Text></Text>
            <Text style={[styles.metric, r.pct != null && r.pct === best && styles.lead]}>{r.pct == null ? "—" : pct(r.pct)}</Text>
          </View>
          <Track share={r.pct ?? 0} lead={r.pct === best} />
        </View>
      ))}
    </View>
  );
}

/** Two shares of one whole (batting first against chasing): a figure at each end over one split bar. The larger share is the green one. */
export function SplitBar({ a, b }: { a: { label: string; pct: number }; b: { label: string; pct: number } }) {
  const up = a.pct >= b.pct;
  const end = (x: typeof a, lead: boolean, right?: boolean) => (
    <View style={right && { alignItems: "flex-end" }}>
      <Text style={styles.meta}>{x.label}</Text>
      <Text style={[styles.stat, lead && styles.lead]}>{pct(x.pct)}</Text>
    </View>
  );
  return (
    <View style={{ gap: space.snug }} accessible accessibilityLabel={`${a.label} ${pct(a.pct)}, ${b.label} ${pct(b.pct)}`}>
      <View style={styles.head}>{end(a, up)}{end(b, !up, true)}</View>
      <View style={styles.split}>
        <View style={{ flex: Math.max(a.pct, 0.001), backgroundColor: up ? color.primary : tint.white(0.3) }} />
        <View style={{ flex: Math.max(100 - a.pct, 0.001), backgroundColor: up ? tint.white(0.3) : color.primary }} />
      </View>
    </View>
  );
}

/** A usual range on a shared scale (8 matches in 10 fall inside the band) with a mark at the average. Rows with the same `max` line up. */
export function RangeRow({ label, low, high, avg, max }: { label: string; low: number; high: number; avg: number; max: number }) {
  const at = (n: number) => `${Math.min(100, Math.max(0, (n / max) * 100))}%` as const;
  return (
    <View style={{ gap: space.tight }} accessible accessibilityLabel={`${label}: average ${Math.round(avg)}, usually ${Math.round(low)} to ${Math.round(high)}`}>
      <View style={styles.head}><Text style={styles.unit}>{label}</Text><Text style={styles.metric}>{Math.round(avg)}</Text></View>
      <View style={styles.range}>
        <View style={[styles.band, { left: at(low), width: at(high - low) }]} />
        <View style={[styles.mark, { left: at(avg) }]} />
      </View>
      <View style={styles.head}><Text style={styles.meta}>Usually {Math.round(low)}–{Math.round(high)}</Text></View>
    </View>
  );
}

/** Label and figure rows inside an `InsightCard`. */
export function FactRows({ rows }: { rows: [string, string][] }) {
  return (
    <View>
      {rows.map(([k, v], i) => (
        <View key={k} style={[styles.fact, i > 0 && styles.sep]}><Text style={styles.unit}>{k}</Text><Text style={styles.factValue}>{v}</Text></View>
      ))}
    </View>
  );
}

/** Runs in each phase of an innings, one group per phase with a bar per row, all on one scale. A phase with no over tape is a dash, never zero. */
export function PhaseBars({ cols, rows }: { cols: string[]; rows: { label: string; values: (number | null)[] }[] }) {
  const max = Math.max(...rows.flatMap((r) => r.values.map((v) => v ?? 0)), 1);
  return (
    <View style={{ gap: space.stack }}>
      {cols.map((c, k) => (
        <View key={c} style={{ gap: space.tight }}>
          <Text style={styles.label}>{c}</Text>
          {rows.map((r, i) => (
            <View key={r.label} style={styles.phase} accessible accessibilityLabel={`${c}, ${r.label}: ${r.values[k] == null ? "no data" : Math.round(r.values[k]!)}`}>
              <Text style={styles.phaseLabel} numberOfLines={1}>{r.label}</Text>
              <View style={styles.fill}><Track share={((r.values[k] ?? 0) / max) * 100} lead={i % 2 === 0} /></View>
              <Text style={styles.phaseValue}>{r.values[k] == null ? "—" : Math.round(r.values[k]!)}</Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** A short ranking: face, name and one quiet line, the figure, and a bar against the leader under each row. */
export function RankRows({ rows }: { rows: { key: string | number; onPress: () => void; media: ReactNode; title: string; sub?: string; value: number }[] }) {
  const top = Math.max(...rows.map((r) => r.value), 1);
  return (
    <View style={styles.bleed}>
      {rows.map((r, i) => (
        <Press key={r.key} scale={1} onPress={r.onPress} accessibilityRole="link" accessibilityLabel={`${r.title}, ${r.value}${r.sub ? `, ${r.sub}` : ""}`} style={({ pressed }) => [styles.rank, pressed && styles.pressed]}>
          {r.media}
          <View style={styles.rankText}>
            <View style={styles.head}>
              <Text style={styles.name} numberOfLines={1}>{r.title}{r.sub ? <Text style={styles.meta}>{"  "}{r.sub}</Text> : null}</Text>
              <Text style={[styles.metric, i === 0 && styles.lead]}>{r.value}</Text>
            </View>
            <Track share={(r.value / top) * 100} lead={i === 0} height={4} />
          </View>
        </Press>
      ))}
    </View>
  );
}

/** One bar per match (oldest left) against a line: green over, red under, amber level. */
export function LineBars({ values, line, labels }: { values: number[]; line: number; labels?: string[] }) {
  const top = Math.max(line * 1.25, ...values, 1);
  return (
    <View style={{ gap: space.tight }} accessible accessibilityLabel={`Last ${values.length} matches: ${values.join(", ")}; line ${line}`}>
      <View style={styles.bars}>
        {values.map((v, i) => (
          <View key={i} style={[styles.bar, { height: `${Math.max((v / top) * 100, 4)}%`, backgroundColor: v > line ? color.primary : v < line ? color.miss : color.amber }]} />
        ))}
        <View pointerEvents="none" style={[styles.rule, { bottom: `${Math.min(100, (line / top) * 100)}%` }]} />
        <Text style={[styles.ruleText, { bottom: `${Math.min(100, (line / top) * 100)}%` }]} maxFontSizeMultiplier={1}>{line}</Text>
      </View>
      {labels?.length ? (
        <View style={styles.labels}>{labels.map((l, i) => <Text key={i} style={styles.barLabel} numberOfLines={1} maxFontSizeMultiplier={1}>{l}</Text>)}</View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { ...surface.card, overflow: "hidden" },
  body: { padding: space.inset, gap: space.snug },
  head: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: space.snug },
  title: { ...t.calloutLabel, color: color.foreground, flexShrink: 1 },
  meta: { ...type.footnote, color: color["muted-foreground"] },
  valueRow: { flexDirection: "row", alignItems: "baseline", gap: space.tight },
  stat: { ...type.display, ...num, color: color.foreground },
  unit: { ...type.callout, color: color["muted-foreground"] },
  label: { ...type.callout, color: color.foreground, flexShrink: 1 },
  name: { ...t.bodyLabel, color: color.foreground, flexShrink: 1 },
  metric: { ...type.title, ...num, color: color.foreground },
  lead: { color: color.primary },
  track: { backgroundColor: tint.white(0.08), overflow: "hidden" },
  more: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48, paddingHorizontal: space.inset, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline },
  moreText: { ...t.calloutLabel, color: color["muted-foreground"] },
  pressed: { backgroundColor: color["surface-hover"] },
  split: { flexDirection: "row", height: 8, gap: 2, borderRadius: 4, overflow: "hidden" },
  range: { height: 8, borderRadius: 4, backgroundColor: tint.white(0.08) },
  band: { position: "absolute", top: 0, bottom: 0, borderRadius: 4, backgroundColor: tint.primary(0.45) },
  mark: { position: "absolute", top: -2, bottom: -2, width: 2, marginLeft: -1, borderRadius: 1, backgroundColor: color.foreground },
  fact: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: space.snug, paddingVertical: space.snug },
  sep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline },
  factValue: { ...type.title, ...num, color: color.foreground, flexShrink: 1, textAlign: "right" },
  phase: { flexDirection: "row", alignItems: "center", gap: space.snug },
  phaseLabel: { ...type.footnote, color: color["muted-foreground"], width: 104 },
  phaseValue: { ...t.bodyLabel, ...num, color: color.foreground, width: 36, textAlign: "right" },
  fill: { flex: 1 },
  bleed: { marginHorizontal: -space.inset, marginBottom: -space.snug },
  rank: { flexDirection: "row", alignItems: "center", gap: space.snug, paddingHorizontal: space.inset, paddingVertical: space.snug },
  rankText: { flex: 1, minWidth: 0, gap: space.tight },
  bars: { height: 112, flexDirection: "row", alignItems: "flex-end", gap: 3 },
  bar: { flex: 1, borderRadius: 3 },
  rule: { position: "absolute", left: 0, right: 0, borderTopWidth: 1, borderStyle: "dashed", borderColor: tint.white(0.5) },
  ruleText: { ...type.caption, ...num, position: "absolute", right: 0, color: color["muted-foreground"], backgroundColor: color.card, paddingHorizontal: space.hair },
  labels: { flexDirection: "row", gap: 3 },
  barLabel: { ...type.caption, flex: 1, textAlign: "center", color: color["muted-foreground"] },
});
