import { mark } from "@/lib/perf";
import { lazyTab } from "@/ui/lazy-tab";
import { useCallback, useMemo, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { useQuery } from "@tanstack/react-query";
import { useLiquidList } from "@/ui/liquid-refresh";
import { Text } from "@/ui/text";
import * as Haptics from "expo-haptics";
import { tipsterNote } from "@cricket/engine/tipster-note.js";
import { tipsQuery } from "@/lib/queries";
import { AppHeader } from "@/ui/brand";
import { EmptyState, ErrorState } from "@/ui/empty-state";
import { useScreenInsets } from "@/ui/insets";
import { Rise, Working } from "@/ui/motion";
import { PnlCurve, TipCard, TipsRecord, pnlSeries, TipsterCard, summarize, type TipRow, type TipsterAgg } from "@/ui/tip-card";
import { Chips, ChipsEdge, filterBar } from "@/ui/chips";
import { Button } from "@/ui/button";
import { HScroll } from "@/ui/h-scroll";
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
  const feed = useQuery({
    ...tipsQuery({ status: status || undefined, tipster: tipster || undefined }),
    placeholderData: (previous) => previous,
  });
  const Scroller = useLiquidList(() => feed.refetch());
  const tips: TipRow[] = feed.data?.tips || [];
  const tipsters: TipsterAgg[] = feed.data?.tipsters || [];
  const all = summarize(tipsters);
  const chips: TipsterAgg[] = useMemo(() => [{ tipster_key: "", tipster_name: "All tipsters", won: all.won, lost: all.lost, settled: all.settled, pnl_u: all.pnl }, ...tipsters], [tipsters, all.won, all.lost, all.settled, all.pnl]);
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
  const pnl = useMemo(() => pnlSeries(tips), [tips]);
  const loading = feed.isLoading || feed.isPlaceholderData;
  const failed = !loading && (feed.isError || !!feed.data?.error);
  const filtered = !!(tipster || status);
  const clear = () => { setTipster(""); setStatus(""); };
  const pickTipster = useCallback((key: string) => { void Haptics.selectionAsync(); setTipster(key); }, []);

  const header = (
    <>
      {tipsters.length > 0 || tipster ? (
        <>
          <View style={styles.record}><TipsRecord rows={tipster ? tipsters.filter((x) => x.tipster_key === tipster) : tipsters} /></View>
          {pnl.length > 1 ? <View style={styles.record}><PnlCurve series={pnl} /></View> : null}
          <HScroll contentContainerStyle={styles.chips} accessibilityRole="tablist" accessibilityLabel="Tipsters">
            {chips.map((a) => (
              <TipsterCard key={a.tipster_key || "all"} a={a} selected={tipster === a.tipster_key} onSelect={() => { if (tipster !== a.tipster_key) pickTipster(a.tipster_key); }} />
            ))}
          </HScroll>
          {note ? (
            <View style={styles.note} accessibilityRole="summary" accessibilityLabel={note.title}>
              <Text style={styles.noteTitle}>{note.title}</Text>
              {note.items.map((t: string) => <Text key={t} style={styles.noteItem}>{t}</Text>)}
            </View>
          ) : null}
        </>
      ) : null}
      <View style={filterBar.row}>
        <ChipsEdge><Chips flush items={STATUS} value={status} onChange={setStatus} /></ChipsEdge>
      </View>
    </>
  );

  return (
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
            {loading ? <Working label="Loading tips…" rows={5} /> : null}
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
  row: { paddingHorizontal: space.gutter, paddingBottom: space.snug },
  note: { marginHorizontal: space.gutter, marginTop: space.snug, paddingLeft: space.snug, borderLeftWidth: 2, borderLeftColor: color.hairline, gap: 4 },
  noteTitle: { ...cap, color: color["muted-foreground"] },
  noteItem: { color: color["muted-foreground"], fontSize: 13, lineHeight: 18 },
  dayLabel: { ...cap, color: color["muted-foreground"], paddingHorizontal: space.gutter, paddingTop: space.stack, paddingBottom: space.snug },
});

export default lazyTab(Tips);
