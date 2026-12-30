import { DockTarget } from "@/ui/frost";
import { mark } from "@/lib/perf";
import { lazyTab } from "@/ui/lazy-tab";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { PausedFold } from "@/ui/paused-fold";
import { subscribeQuick, takeQuick, type QuickIntent } from "@/lib/quick-actions";
import { Platform, StyleSheet, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { useQueryClient } from "@tanstack/react-query";
import { hotDayCells, matchChipId } from "@site/lib/hot-lines";
import {
  DEFAULTS, enoughHistory, narrow, order, type Screener,
} from "@site/lib/screener";
import { MAX_ROWS } from "@/lib/hot";
import { useHotView } from "@/lib/use-hot";
import { AppHeader } from "@/ui/brand";
import { LineTape } from "@/ui/line-tape";
import { STATS } from "@cricket/engine/rules.js";
import { DateStrip } from "@/ui/date-strip";
import { Chips } from "@/ui/chips";
import { makeStabilizer } from "@/lib/stable-rows";
import { useLiquidList } from "@/ui/liquid-refresh";
import { MatchChips } from "@/ui/match-chip";
import { EmptyState, ErrorState } from "@/ui/empty-state";
import { InfoButton } from "@/ui/info-button";
import { useScreenInsets } from "@/ui/insets";
import { Working } from "@/ui/motion";
import { PropRow } from "@/ui/prop-row";
import { withModelSide } from "@/lib/model-side";
import { color, icon, space } from "@/ui/tokens";
import { Ionicons } from "@expo/vector-icons";
import { RoundButton } from "@/ui/round-button";
import { push } from "@/lib/nav";
import { useTabDockScroll } from "@/components/tab-dock-scroll";
import { LINE_PHASES, opensInplay, pickLinePhase, type LinePhase } from "@site/lib/line-phase";
import { partitionPropRows, splitPaused } from "@cricket/engine/inplay-lines.js";

/** Player props: the day's lines, narrowed by the day strip, match chips and prop-type chips (no filter sheet: a player or fixture page carries the detail). */
function PlayerProps() {
  const onDockScroll = useTabDockScroll();
  mark("render:PlayerProps");
  const inset = useScreenInsets();
  const [sc, setSc] = useState<Screener>({ ...DEFAULTS });
  // a long-press quick action on the Player props tab (components/tab-bar.tsx) picks the day, as a tap on the date strip would
  useEffect(() => {
    const apply = (i: QuickIntent) => { if (i.kind === "day") setSc((s) => ({ ...s, day: i.day, match: "all" })); };
    const first = takeQuick("props");
    if (first) apply(first);
    return subscribeQuick("props", apply);
  }, []);
  const dateCells = useMemo(() => hotDayCells(), []);
  const { rows: raw, isLoading, scoring, error, otherDay, soFarOf, outOf, matchOf, refetch } = useHotViewWithRefetch(Number(sc.day), sc.inns === "all" ? undefined : sc.inns);
  // a score tick gives `outOf` a new identity every 3 s while a match is on; rows keep their identity unless their own `live` / `out` changed, so the memos below and each PropRow stay put
  const stabilize = useMemo(() => makeStabilizer<any, { live: boolean; out: boolean }>(), []);
  const dayRows = useMemo(() => stabilize(raw, (r) => ({ live: !!r.quotes?.some((q: any) => q.live), out: outOf(r) })), [raw, outOf, stabilize]);
  const matchChips = useMemo(() => {
    const m = new Map<string, { id: string; a: string; b: string; start: string; fmt: string }>();
    for (const r of dayRows) {
      const id = matchChipId(r.match, r.start, r.fmt);
      if (!m.has(id)) {
        const [a, b] = String(r.match).split(/\s+vs\s+/i);
        m.set(id, { id, a: a || "", b: b || "", start: r.start, fmt: r.fmt });
      }
    }
    return [...m.values()];
  }, [dayRows]);
  // a chip whose match is on says Live under the two sides (the site's `MatchChip`)
  const matchTags = useMemo(() => {
    const t: Record<string, { text: string; session: boolean }> = {};
    for (const r of dayRows) if (matchOf(r)?.status === "live") t[matchChipId(r.match, r.start, r.fmt)] = { text: "Live", session: false };
    return t;
  }, [dayRows, matchOf]);
  // the prop types with the most lines first, ties in the engine's order (the site's stat tabs)
  const statTabs = useMemo(() => {
    const count = new Map<string, number>();
    for (const r of dayRows) count.set(r.stat, (count.get(r.stat) || 0) + 1);
    const known = Object.keys(STATS);
    const have = [...count.keys()].filter((k) => (STATS as any)[k]).sort((x, y) => count.get(y)! - count.get(x)! || known.indexOf(x) - known.indexOf(y));
    return [["all", "All props"], ...have.map((k) => [k, (STATS as any)[k].label])] as [string, string][];
  }, [dayRows]);
  const pick = matchChips.some((c) => c.id === sc.match) ? sc.match : "all";
  const [linePhaseAsked, setLinePhaseAsked] = useState<LinePhase | null>(null);
  const scored = useMemo(() => dayRows
    .filter((r) => r.day === Number(sc.day) && (pick === "all" || matchChipId(r.match, r.start, r.fmt) === pick)
      && (sc.stat === "all" || r.stat === sc.stat) && enoughHistory(r, sc.win))
    // the rows arrive scored on the last 10 games: another window takes its side and edge with it, so the row's figure and price agree
    .map((r) => (sc.win === "l10" ? r : withModelSide(r, sc.win))), [dayRows, sc.day, sc.stat, sc.win, pick]);
  const ordered = useMemo(() => order(narrow(scored as any, { ...sc, match: pick }), { ...sc, match: pick }).slice(0, MAX_ROWS), [scored, sc, pick]);
  const parts = useMemo(() => partitionPropRows(ordered), [ordered]);
  const showPhase = pick !== "all";
  const hasInplay = parts.inplay.length > 0;
  const inplaySplit = splitPaused(parts.inplay, (r: any) => soFarOf(r)?.state);
  const seenOpen = useRef(new Set<string>());
  const autoInplay = opensInplay(seenOpen.current, `${sc.day}|${pick}`, inplaySplit.open.length, parts.pre.length);
  const linePhase = pickLinePhase(hasInplay && showPhase, showPhase ? linePhaseAsked : "pre", autoInplay);
  const showInplay = showPhase ? linePhase === "inplay" : hasInplay && autoInplay;
  const shown = showInplay ? inplaySplit.open : parts.pre;
  const paused: any[] = showInplay ? inplaySplit.paused : [];
  const row = (item: any, index: number) => <PropRow r={item} i={index} soFar={soFarOf(item)} out={outOf(item)} bars={sc.bars} win={sc.win} linePhase={showPhase ? linePhase : undefined} />;
  const phaseItems = (hasInplay ? LINE_PHASES : [["pre", "Pre-match"] as [LinePhase, string]]) as [string, string][];
  const Scroller = useLiquidList(refetch);
  // Filters scroll with the list (ListHeader) — pinning the full chip stack outside FlashList eats the phone viewport.
  const header = (
    <View>
      <DateStrip cells={dateCells} value={sc.day} onChange={(day) => setSc((s) => ({ ...s, day, match: "all" }))} />
      {matchChips.length ? <MatchChips all items={matchChips} tags={matchTags} value={pick} onChange={(match) => setSc((s) => ({ ...s, match }))} /> : null}
      {showPhase ? <Chips sub items={phaseItems} value={linePhase} onChange={(v) => setLinePhaseAsked(v as LinePhase)} /> : null}
      <Chips items={statTabs} value={statTabs.some(([k]) => k === sc.stat) ? sc.stat : "all"} onChange={(stat) => setSc((s) => ({ ...s, stat }))} />
    </View>
  );
  return (
    <View style={[styles.root, { paddingTop: inset.top }]}>
      <AppHeader title="Player props" info={<InfoButton topic="player-props" />} action={<RoundButton label="Saved lines" onPress={() => push("/saved")}><Ionicons name="star-outline" size={icon.md} color={color.foreground} /></RoundButton>} />
      <LineTape />
      {/* the dock blurs only what is inside: the ever-moving tape stays outside, or the blur is redone on every frame */}
      <DockTarget>
      <FlashList
        onScroll={onDockScroll}
        scrollEventThrottle={16}
        data={isLoading ? [] : (shown as any[])}
        extraData={soFarOf}
        keyExtractor={(r: any) => `${r.idx}${r.stat}${r.start}${r.inn}`}
        renderItem={({ item, index }: { item: any; index: number }) => row(item, index)}
        ListHeaderComponent={header}
        ListEmptyComponent={
          paused.length ? null
          : isLoading || (scoring && !ordered.length) ? <Working label="Scoring the day's lines…" caption />
            : error ? <View style={styles.emptyPad}><ErrorState title="Could not score the lines" body="Something went wrong scoring today's lines." onRetry={() => void refetch()} /></View>
            : (
              <View style={styles.emptyPad}>
                <EmptyState
                  title={showPhase && linePhase === "inplay" ? "No in-play lines" : sc.day === "0" ? "No props priced today" : "No props for this day"}
                  body={showPhase && linePhase === "inplay" ? "Switch to Pre-match for frozen lines, or wait for live prices." : otherDay ? `${otherDay} lines are priced on other days — pick another chip above.` : "Lines usually land a few hours before the toss."}
                />
              </View>
            )
        }
        ListFooterComponent={<>
          {scoring && shown.length ? <Working label="Scoring more lines…" more caption /> : null}
          <PausedFold count={paused.length}>{paused.map((item: any, i: number) => <Fragment key={`${item.idx}${item.stat}${item.start}${item.inn}`}>{row(item, i)}</Fragment>)}</PausedFold>
        </>}
        contentContainerStyle={{ paddingBottom: inset.bottom + 24 }}
        showsVerticalScrollIndicator={false}
        drawDistance={Platform.OS === "android" ? 280 : 480}
        removeClippedSubviews={Platform.OS === "android"}
        maintainVisibleContentPosition={{ disabled: true }}
        renderScrollComponent={Scroller}
      />
      </DockTarget>
    </View>
  );
}

function useHotViewWithRefetch(day: number, innings?: "first" | "second") {
  const view = useHotView({ day }, undefined, undefined, innings);
  const qc = useQueryClient();
  return {
    ...view,
    refetch: () => Promise.all([
      qc.invalidateQueries({ queryKey: ["hot-rows-prematch", day] }),
      qc.invalidateQueries({ queryKey: ["hot-rows-live", day] }),
    ]),
  };
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.background },
  emptyPad: { paddingVertical: space.stack, paddingHorizontal: space.gutter },
});

export default lazyTab(PlayerProps, "Player props");
