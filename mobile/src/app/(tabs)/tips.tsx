import { mark } from "@/lib/perf";
import { lazyTab } from "@/ui/lazy-tab";
import { useState } from "react";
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
import { TipCard, TipsterFace, type TipRow } from "@/ui/tip-card";
import { ActiveChip, Chips, ChipsEdge, ChoiceChip, ChoiceRow, FilterButton, filterBar } from "@/ui/chips";
import { Button } from "@/ui/button";
import { FilterSection, FilterSheet } from "@/ui/sheet";
import { CHIP_SLOP } from "@/ui/platform";
import { HScroll } from "@/ui/h-scroll";
import { color, control, radius, space, t } from "@/ui/tokens";
import { useTabDockScroll } from "@/components/tab-dock-scroll";

const STATUS: [string, string][] = [["", "All statuses"], ["open", "Open"], ["won", "Won"], ["lost", "Lost"], ["unparseable", "Text"]];
const SOURCES: [string, string][] = [["", "All sources"], ["telegram", "Telegram"], ["twitter", "X"]];

function Tips() {
  const onDockScroll = useTabDockScroll();
  mark("render:Tips");
  const inset = useScreenInsets();
  const [status, setStatus] = useState("");
  const [tipster, setTipster] = useState("");
  const [source, setSource] = useState("");
  const [draftSource, setDraftSource] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const feed = useQuery({
    ...tipsQuery({ status: status || undefined, tipster: tipster || undefined, source: source || undefined }),
    placeholderData: (previous) => previous,
  });
  const tips: TipRow[] = feed.data?.tips || [];
  const tipsters: { tipster_key: string; tipster_name: string; avatar?: string; won: number; lost: number; settled: number }[] = feed.data?.tipsters || [];
  const chips = [{ tipster_key: "", tipster_name: "All tipsters", avatar: undefined, won: 0, lost: 0, settled: 0 }, ...tipsters];
  const loading = feed.isLoading || feed.isPlaceholderData;
  const failed = !loading && (feed.isError || !!feed.data?.error);
  const filtered = !!(tipster || status || source);
  const clear = () => { setTipster(""); setStatus(""); setSource(""); };

  return (
    <View style={[styles.root, { paddingTop: inset.top }]}>
      <AppHeader title="Tips" />
      <LiquidScroll onScroll={onDockScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingBottom: inset.bottom + 24 }} onRefresh={() => feed.refetch()}>
        {tipsters.length > 0 || tipster ? (
          <HScroll contentContainerStyle={styles.chips} accessibilityRole="tablist" accessibilityLabel="Tipsters">
            {chips.map((a) => {
              const on = tipster === a.tipster_key;
              return (
                <Press hitSlop={CHIP_SLOP} key={a.tipster_key || "all"} onPress={() => { if (!on) { void Haptics.selectionAsync(); setTipster(a.tipster_key); } }} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[styles.chip, on && styles.chipOn, a.tipster_key ? styles.chipFace : null]}>
                  {a.tipster_key ? <TipsterFace name={a.tipster_name || a.tipster_key} avatar={a.avatar} size={22} /> : null}
                  <Text style={[styles.chipText, on && { color: color["primary-foreground"] }]} numberOfLines={1}>{a.tipster_name || a.tipster_key || "All"}</Text>
                  {a.settled ? <Text style={[styles.chipMeta, on && { color: color["primary-foreground"] }]}>{a.won}–{a.lost}</Text> : null}
                </Press>
              );
            })}
          </HScroll>
        ) : null}
        <View style={filterBar.row}>
          <ChipsEdge><Chips flush items={STATUS} value={status} onChange={setStatus} /></ChipsEdge>
          <FilterButton count={source ? 1 : 0} onPress={() => { setDraftSource(source); setFiltersOpen(true); }} />
        </View>
        {source ? <HScroll contentContainerStyle={filterBar.active} accessibilityLabel="Active filters">
          <ActiveChip label={source === "twitter" ? "Source X" : "Source Telegram"} onClear={() => setSource("")} />
        </HScroll> : null}
        <View style={styles.feed}>
          {loading ? <Working label="Loading tips…" rows={5} /> : null}
          {failed ? <ErrorState title="Could not load tips" onRetry={() => void feed.refetch()} /> : null}
          {!loading && !failed && !tips.length ? (
            <EmptyState title={filtered ? "No tips match these filters" : "No tips yet"}
              action={filtered ? <Button size="sm" variant="secondary" label="Clear filters" onPress={clear} /> : undefined} />
          ) : null}
          {!loading && !failed ? tips.map((tip) => <TipCard key={tip.id} tip={tip} />) : null}
        </View>
      </LiquidScroll>
      <FilterSheet visible={filtersOpen} onClose={() => setFiltersOpen(false)} onClear={() => setDraftSource("")}
        onApply={() => { setSource(draftSource); setFiltersOpen(false); }}>
        <FilterSection label="Source">
          <ChoiceRow>{SOURCES.map(([id, label]) => <ChoiceChip key={id} label={label} on={draftSource === id} onPress={() => setDraftSource(id)} />)}</ChoiceRow>
        </FilterSection>
      </FilterSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.background },
  chips: { gap: space.snug, paddingTop: space.snug, paddingHorizontal: space.gutter },
  feed: { paddingHorizontal: space.gutter, paddingTop: space.snug },
  chip: { flexDirection: "row", alignItems: "center", gap: space.tight, height: control, paddingHorizontal: space.snug, borderRadius: radius.chip, backgroundColor: color.card },
  chipFace: { paddingLeft: space.snug },
  chipOn: { backgroundColor: color.primary },
  chipText: { ...t.calloutLabel, color: color.foreground, maxWidth: 160 },
  chipMeta: { ...t.caption, color: color["muted-foreground"] },
});

export default lazyTab(Tips);
