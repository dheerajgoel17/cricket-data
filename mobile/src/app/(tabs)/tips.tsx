import { mark } from "@/lib/perf";
import { lazyTab } from "@/ui/lazy-tab";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { LiquidScroll } from "@/ui/liquid-refresh";
import { Text } from "@/ui/text";
import * as Haptics from "expo-haptics";
import { tipsQuery } from "@/lib/queries";
import { AppHeader } from "@/ui/brand";
import { EmptyState, ErrorState } from "@/ui/empty-state";
import { useScreenInsets } from "@/ui/insets";
import { Working } from "@/ui/motion";
import { PnlCurve, TipCard, TipsRecord, pnlSeries, TipsterCard, summarize, type TipRow, type TipsterAgg } from "@/ui/tip-card";
import { ActiveChip, Chips, ChipsEdge, ChoiceChip, ChoiceRow, FilterButton, filterBar } from "@/ui/chips";
import { Button } from "@/ui/button";
import { FilterSection, FilterSheet } from "@/ui/sheet";
import { HScroll } from "@/ui/h-scroll";
import { cap, color, space } from "@/ui/tokens";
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
  const tipsters: TipsterAgg[] = feed.data?.tipsters || [];
  const all = summarize(tipsters);
  const chips: TipsterAgg[] = [{ tipster_key: "", tipster_name: "All tipsters", won: all.won, lost: all.lost, settled: all.settled, pnl_u: all.pnl }, ...tipsters];
  const days = groupByDay(tips);
  const pnl = pnlSeries(tips);
  const loading = feed.isLoading || feed.isPlaceholderData;
  const failed = !loading && (feed.isError || !!feed.data?.error);
  const filtered = !!(tipster || status || source);
  const clear = () => { setTipster(""); setStatus(""); setSource(""); };

  return (
    <View style={[styles.root, { paddingTop: inset.top }]}>
      <AppHeader title="Tips" />
      <LiquidScroll onScroll={onDockScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingBottom: inset.bottom + 24 }} onRefresh={() => feed.refetch()}>
        {tipsters.length > 0 || tipster ? (
          <>
            <View style={styles.record}><TipsRecord rows={tipster ? tipsters.filter((x) => x.tipster_key === tipster) : tipsters} /></View>
            {pnl.length > 1 ? <View style={styles.record}><PnlCurve series={pnl} /></View> : null}
            <HScroll contentContainerStyle={styles.chips} accessibilityRole="tablist" accessibilityLabel="Tipsters">
              {chips.map((a) => (
                <TipsterCard key={a.tipster_key || "all"} a={a} selected={tipster === a.tipster_key}
                  onSelect={() => { if (tipster !== a.tipster_key) { void Haptics.selectionAsync(); setTipster(a.tipster_key); } }} />
              ))}
            </HScroll>
          </>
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
          {!loading && !failed ? days.map(([day, rows]) => (
            <View key={day} style={styles.day}>
              <Text style={styles.dayLabel}>{day}</Text>
              {rows.map((tip) => <TipCard key={tip.id} tip={tip} />)}
            </View>
          )) : null}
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

/** Tips under Today / Yesterday / date headings, newest first (the feed already is). Twin of the site's `groupByDay`. */
function groupByDay(tips: TipRow[]): [string, TipRow[]][] {
  const out: [string, TipRow[]][] = [];
  const key = (d: Date) => d.toLocaleDateString("en-CA");
  const today = key(new Date()), yesterday = key(new Date(Date.now() - 864e5));
  for (const tip of tips) {
    const d = new Date(tip.posted_at);
    const k = Number.isNaN(d.getTime()) ? "" : key(d);
    const label = !k ? "Earlier" : k === today ? "Today" : k === yesterday ? "Yesterday" : d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
    const last = out[out.length - 1];
    if (last && last[0] === label) last[1].push(tip); else out.push([label, [tip]]);
  }
  return out;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.background },
  record: { paddingHorizontal: space.gutter, paddingTop: space.snug },
  chips: { gap: space.snug, paddingTop: space.snug, paddingHorizontal: space.gutter },
  feed: { paddingHorizontal: space.gutter, paddingTop: space.snug, gap: space.stack },
  day: { gap: space.snug },
  dayLabel: { ...cap, color: color["muted-foreground"] },
});

export default lazyTab(Tips);
