import { DockTarget } from "@/ui/frost";
import { mark } from "@/lib/perf";
import { lazyTab } from "@/ui/lazy-tab";
import { useCallback, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { useQuery } from "@tanstack/react-query";
import { useLiquidList } from "@/ui/liquid-refresh";
import { Text } from "@/ui/text";
import { tipsterNote } from "@cricket/engine/tipster-note.js";
import { cumulative, monthChips, monthRange } from "@cricket/engine/tips-period.js";
import { tipsQuery } from "@/lib/queries";
import { AppHeader } from "@/ui/brand";
import { EmptyState, ErrorState } from "@/ui/empty-state";
import { useScreenInsets } from "@/ui/insets";
import { Rise, Working } from "@/ui/motion";
import { TipCard, TipsHero, TipsterPills, pnlSeries, summarize, type TipRow, type TipsterAgg } from "@/ui/tip-card";
import { Note } from "@/ui/data-table";
import { Chips, ChipsEdge, filterBar } from "@/ui/chips";
import { Button } from "@/ui/button";
import { cap, color, space } from "@/ui/tokens";
import { useTabDockScroll } from "@/components/tab-dock-scroll";

const STATUS: [string, string][] = [["", "All statuses"], ["open", "Open"], ["won", "Won"], ["lost", "Lost"], ["unparseable", "Text"]];

/** One row of the recycling list: a day heading or a tip. */
type Item = { kind: "day"; key: string; label: string } | { kind: "tip"; key: string; tip: TipRow; n: number };

function Tips() {
  const onDockScroll = useTabDockScroll();
  mark("render:Tips");
  const inset = useScreenInsets();
  const [status, setStatus] = useState("");
  const [tipster, setTipster] = useState("");
  const [period, setPeriod] = useState("");
  const range = monthRange(period);
  const feed = useQuery({
    ...tipsQuery({ status: status || undefined, tipster: tipster || undefined, from: range?.from, to: range?.to }),
    placeholderData: (previous) => previous,
  });
  const Scroller = useLiquidList(() => feed.refetch());
  const tips: TipRow[] = feed.data?.tips || [];
  const tipsters: TipsterAgg[] = feed.data?.tipsters || [];
  // The head (tipster pills, month chips, record card) stays put while a filter loads or matches nothing: it remembers every tipster and the first month seen, and only its figures follow the filter.
  const seen = useRef<{ tipsters: Map<string, TipsterAgg>; first: string }>({ tipsters: new Map(), first: "" });
  for (const a of tipsters) seen.current.tipsters.set(a.tipster_key, a);
  if (feed.data?.first) seen.current.first = feed.data.first;
  const pills = [...seen.current.tipsters.values()];
  const sum = summarize(tipster ? tipsters.filter((x) => x.tipster_key === tipster) : tipsters);
  const items = useMemo<Item[]>(() => {
    const out: Item[] = [];
    let n = 0;
    for (const [day, rows] of groupByDay(tips)) {
      out.push({ kind: "day", key: `d:${day}`, label: day });
      for (const tip of rows) out.push({ kind: "tip", key: tip.id, tip, n: n++ });
    }
    return out;
  }, [tips]);
  const note = tipster ? tipsterNote(tipster) : null;
  // The curve comes with the feed (the tipster and month, not the status shown); an older feed without it falls back to the tips on the page.
  const pnl = useMemo(() => (feed.data?.curve ? (cumulative(feed.data.curve) as number[]) : pnlSeries(tips)), [feed.data?.curve, tips]);
  const loading = feed.isLoading || feed.isPlaceholderData;
  const failed = !loading && (feed.isError || !!feed.data?.error);
  const filtered = !!(tipster || status || period);
  const clear = () => { setTipster(""); setStatus(""); setPeriod(""); };
  const pickTipster = useCallback((key: string) => setTipster(key), []);

  const header = (
    <>
      {pills.length > 0 || tipster ? (
        <>
          <View style={styles.pills}><TipsterPills rows={pills} value={tipster} onChange={pickTipster} /></View>
          <View style={styles.record}>
            <TipsHero name={tipster ? seen.current.tipsters.get(tipster)?.tipster_name || tipster : "All tipsters"} sum={sum} series={pnl}
              periods={monthChips(seen.current.first) as [string, string][]} period={period} onPeriod={(v) => setPeriod(v === "all" ? "" : v)} />
          </View>
          {note ? <View style={styles.record}><Note title={note.title} items={note.items} /></View> : null}
        </>
      ) : null}
      <View style={filterBar.row}>
        <ChipsEdge><Chips sub flush items={STATUS} value={status} onChange={setStatus} /></ChipsEdge>
      </View>
    </>
  );

  return (
    <DockTarget>
    <View style={[styles.root, { paddingTop: inset.top }]}>
      <AppHeader title="Tips" />
      <FlashList
        onScroll={onDockScroll}
        scrollEventThrottle={16}
        renderScrollComponent={Scroller}
        data={loading || failed ? [] : items}
        keyExtractor={(x) => x.key}
        getItemType={(x) => x.kind}
        renderItem={({ item }) => item.kind === "day"
          ? <Text style={styles.dayLabel}>{item.label}</Text>
          : <Rise i={item.n} on={item.n < 6} style={styles.row}><TipCard tip={item.tip} /></Rise>}
        ListHeaderComponent={header}
        contentContainerStyle={{ paddingBottom: inset.bottom + 24 }}
        ListEmptyComponent={
          <View style={styles.feed}>
            {loading ? <Working label="Loading tips…" /> : null}
            {failed ? <ErrorState title="Could not load tips" onRetry={() => void feed.refetch()} /> : null}
            {!loading && !failed ? (
              <EmptyState title={filtered ? "No tips match these filters" : "No tips yet"}
                action={filtered ? <Button size="sm" variant="secondary" label="Clear filters" onPress={clear} /> : undefined} />
            ) : null}
          </View>
        }
        showsVerticalScrollIndicator={false}
        drawDistance={Platform.OS === "android" ? 280 : 480}
        removeClippedSubviews={Platform.OS === "android"}
      />
    </View>
    </DockTarget>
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
  pills: { paddingTop: space.snug },
  record: { paddingHorizontal: space.gutter, paddingTop: space.snug },
  feed: { paddingHorizontal: space.gutter, paddingTop: space.snug, gap: space.stack },
  row: { paddingHorizontal: space.gutter, paddingBottom: space.snug },
  dayLabel: { ...cap, color: color["muted-foreground"], paddingHorizontal: space.gutter, paddingTop: space.stack, paddingBottom: space.snug },
});

export default lazyTab(Tips, undefined);
