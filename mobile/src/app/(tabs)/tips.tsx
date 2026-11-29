import { mark } from "@/lib/perf";
import { lazyTab } from "@/ui/lazy-tab";
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { LiquidScroll } from "@/ui/liquid-refresh";
import { Press } from "@/ui/press";
import { Text } from "@/ui/text";
import * as Haptics from "expo-haptics";
import { tipsQuery } from "@/lib/queries";
import { AppHeader } from "@/ui/brand";
import { EmptyState, ErrorState } from "@/ui/empty-state";
import { useScreenInsets } from "@/ui/insets";
import { Working } from "@/ui/motion";
import { TipCard, TipsterFace } from "@/ui/tip-card";
import { SourceMark } from "@/ui/source-mark";
import { HScroll } from "@/ui/h-scroll";
import { color, radius, space, t } from "@/ui/tokens";
import { useTabDockScroll } from "@/components/tab-dock-scroll";

const STATUS = [
  { id: "", label: "All" },
  { id: "open", label: "Open" },
  { id: "won", label: "Won" },
  { id: "lost", label: "Lost" },
  { id: "unparseable", label: "Text" },
];

const SOURCES = [
  { id: "", label: "All sources" },
  { id: "telegram", label: "Telegram", mark: "telegram" as const },
  { id: "twitter", label: "X", mark: "twitter" as const },
];

function Tips() {
  const onDockScroll = useTabDockScroll();
  mark("render:Tips");
  const inset = useScreenInsets();
  const [status, setStatus] = useState("");
  const [tipster, setTipster] = useState("");
  const [source, setSource] = useState("");
  const feed = useQuery(tipsQuery({ status: status || undefined, tipster: tipster || undefined, source: source || undefined }));
  const tips = feed.data?.tips || [];
  const tipsters = feed.data?.tipsters || [];
  const chips = useMemo(() => [{ tipster_key: "", tipster_name: "All", won: 0, lost: 0, settled: 0 }, ...tipsters], [tipsters]);

  return (
    <View style={[styles.root, { paddingTop: inset.top }]}>
      <AppHeader title="Tips" />
      <LiquidScroll onScroll={onDockScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingBottom: inset.bottom + 24, paddingHorizontal: space.stack }} onRefresh={() => feed.refetch()}>
        <Text style={styles.blurb}>Tipster picks tracked against match results. Past data, not advice.</Text>
        {tipsters.length > 0 ? (
          <HScroll contentContainerStyle={styles.chips}>
            {chips.map((a) => {
              const on = tipster === a.tipster_key;
              return (
                <Press key={a.tipster_key || "all"} onPress={() => { if (!on) { void Haptics.selectionAsync(); setTipster(a.tipster_key); } }} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[styles.chip, on && styles.chipOn, a.tipster_key ? styles.chipFace : null]}>
                  {a.tipster_key ? <TipsterFace name={a.tipster_name || a.tipster_key} avatar={a.avatar} size={22} /> : null}
                  <Text style={[styles.chipText, on && { color: color["primary-foreground"] }]} numberOfLines={1}>{a.tipster_name || a.tipster_key || "All"}</Text>
                  {a.settled ? <Text style={[styles.chipMeta, on && { color: color["primary-foreground"] }]}>{a.won}-{a.lost}</Text> : null}
                </Press>
              );
            })}
          </HScroll>
        ) : null}
        <HScroll contentContainerStyle={styles.chips}>
          {STATUS.map((s) => {
            const on = status === s.id;
            return (
              <Press key={s.id || "all-status"} onPress={() => { if (!on) { void Haptics.selectionAsync(); setStatus(s.id); } }} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[styles.chip, on && styles.chipOn]}>
                <Text style={[styles.chipText, on && { color: color["primary-foreground"] }]}>{s.label}</Text>
              </Press>
            );
          })}
        </HScroll>
        <HScroll contentContainerStyle={styles.chips}>
          {SOURCES.map((s) => {
            const on = source === s.id;
            return (
              <Press key={s.id || "all-source"} onPress={() => { if (!on) { void Haptics.selectionAsync(); setSource(s.id); } }} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[styles.chip, on && styles.chipOn]}>
                {s.mark ? <SourceMark source={s.mark} size={12} tint={on ? color["primary-foreground"] : color.foreground} /> : null}
                <Text style={[styles.chipText, on && { color: color["primary-foreground"] }]}>{s.label}</Text>
              </Press>
            );
          })}
        </HScroll>
        {feed.isError ? <ErrorState title="Could not load tips" onRetry={() => void feed.refetch()} /> : null}
        {feed.isLoading && !feed.data ? <Working label="Loading tips…" fill shape="rows" /> : null}
        {!feed.isLoading && !feed.isError && tips.length === 0 ? <EmptyState title="No tips yet" body="Tipster picks appear here once channels are configured and the poller has run." /> : null}
        {tips.map((tip: any) => <TipCard key={tip.id} tip={tip} />)}
      </LiquidScroll>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.background },
  blurb: { ...t.callout, color: color["muted-foreground"], marginBottom: space.snug },
  chips: { gap: space.tight, paddingVertical: space.tight, paddingRight: space.stack },
  chip: { flexDirection: "row", alignItems: "center", gap: space.hair, paddingHorizontal: space.snug, paddingVertical: space.hair, borderRadius: radius.chip, borderWidth: StyleSheet.hairlineWidth, borderColor: color.border, backgroundColor: color.card },
  chipFace: { paddingLeft: space.hair },
  chipOn: { backgroundColor: color.primary, borderColor: color.primary },
  chipText: { ...t.calloutStrong, color: color.foreground },
  chipMeta: { ...t.caption, color: color["muted-foreground"] },
});

export default lazyTab(Tips);
