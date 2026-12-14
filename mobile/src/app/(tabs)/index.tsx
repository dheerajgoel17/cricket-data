import { memo, Profiler, useEffect, useMemo, useState } from "react";
import { mark, onRender } from "@/lib/perf";
import Animated from "react-native-reanimated";
import { Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import { layoutWidth } from "@/lib/fit";
import type { HomePhase } from "@site/lib/home-phase";
import { EMPTY_PHASE, phaseView, type RailItem } from "@/lib/rail";
import { subscribeQuick, takeQuick, type QuickIntent } from "@/lib/quick-actions";
import { useLater } from "@/lib/use-later";
import { useScreenNow } from "@/lib/use-screen-now";
import { useRail } from "@/lib/use-rail";
import { AppHeader } from "@/ui/brand";
import { EmptyState, ErrorState } from "@/ui/empty-state";
import { FixtureCard } from "@/ui/fixture-card";
import { FluidItem, useFluidScroll } from "@/ui/fluid-rail";
import { LiquidScroll } from "@/ui/liquid-refresh";
import { HotHome, HotHomeSkeleton } from "@/ui/hot-home";
import { useScreenInsets } from "@/ui/insets";
import { keptTab } from "@/ui/lazy-tab";
import { Appear, CardSkeleton, Rise, SkeletonGroup } from "@/ui/motion";
import { PhaseBar } from "@/ui/phase-bar";
import { color, FIXTURE_CARD_SHARE, space } from "@/ui/tokens";
import { useTabDockScroll } from "@/components/tab-dock-scroll";

/** Fallback until the first card reports height — enough for meta + two sides + foot. */
const RAIL_MIN_H = 168;

/**
 * Home, top to bottom, as the site's phone Home: the brand header, the phase tabs, the horizontal fixture rail, then the props (the only part that scrolls). The rail is a
 * **sibling** of the props ScrollView so FlatList virtualization runs. Its band is as tall as the tallest card drawn so far: a cell takes its card's own height (`alignSelf`), reports
 * it, and every cell is then held to that height so the cards are equal (the site's `h-full`). The first cards of a phase spring up into place, one after another (`Rise`).
 */
function Fixtures() {
  const onDockScroll = useTabDockScroll();
  mark("render:Fixtures");
  const fluid = useFluidScroll();
  const { ready: railReady, settled, liveKnown, items, error, refetch } = useRail();
  const ready = railReady && settled; // wait for the live feed: which phase opens depends on what is in play
  const pull = () => { void refetch(); };
  const inset = useScreenInsets();
  const width = layoutWidth(useWindowDimensions().width, Platform.OS);
  const [asked, setAsked] = useState<HomePhase>();
  // a long-press quick action on the Fixtures tab (components/tab-bar.tsx) picks the phase, as a tap on the phase bar would
  useEffect(() => {
    const apply = (i: QuickIntent) => { if (i.kind === "phase") setAsked(i.phase); };
    const first = takeQuick("index");
    if (first) apply(first);
    return subscribeQuick("index", apply);
  }, []);
  const [railH, setRailH] = useState(0);
  // the rail paints first; the props block (the tape, the chips, the rows) mounts after it as a transition, in slices
  const propsReady = useLater(ready);

  // Once the live feed has chosen the opening phase it stays: a score poll or a match starting under your thumb never yanks the page to another tab; only a tap on the bar changes it.
  const [opened, setOpened] = useState<HomePhase>();
  const { counts, phase, shown } = useMemo(() => phaseView(items, asked ?? opened), [items, asked, opened]);
  useEffect(() => { if (ready && liveKnown && !opened && !asked) setOpened(phase); }, [ready, liveKnown, opened, asked, phase]);

  const cardW = Math.round(width * FIXTURE_CARD_SHARE);
  const gap = space.snug;
  // when this phase's rail was put up: only the cards mounted in its first moments rise in; one that scrolls back into the window later is simply there
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const born = useMemo(() => Date.now(), [phase, ready]);
  const bandH = Math.max(railH, RAIL_MIN_H) + space.stack;

  return (
    <View style={[styles.root, { paddingTop: inset.top }]}>
      <AppHeader />
      <PhaseBar value={phase} counts={counts} onChange={setAsked} />
      <View style={styles.propsScroll}>
      <LiquidScroll
        onScroll={onDockScroll}
        scrollEventThrottle={16}
        style={styles.propsScroll}
        contentContainerStyle={{ paddingBottom: inset.bottom + 24 }}
        onRefresh={refetch}
        removeClippedSubviews={Platform.OS === "android"}
      >
        <View style={{ height: bandH }}>
          <Profiler id="rail" onRender={onRender}>
          {!ready ? (
            error ? <View style={styles.emptyPad}><ErrorState title="Could not load fixtures" onRetry={pull} /></View> : <RailSkeleton width={cardW} />
          ) : shown.length === 0 ? (
            <View style={styles.emptyPad}><EmptyState title={EMPTY_PHASE[phase].title} body={EMPTY_PHASE[phase].body} /></View>
          ) : (
            <Animated.FlatList<RailItem>
              key={phase}
              onScroll={fluid.onScroll}
              scrollEventThrottle={16}
              horizontal
              data={shown}
              keyExtractor={(i) => `${i.fixture.id}${i.fixture.a}${i.fixture.b}`}
              renderItem={({ item, index }) => (
                <Rise
                  i={index}
                  on={Date.now() - born < 900}
                  style={{ width: cardW, minHeight: railH || undefined, alignSelf: "flex-start" }}
                >
                  <FluidItem x={fluid.x} index={index} step={cardW + gap}>
                  <View
                    style={styles.cell}
                    onLayout={(e) => {
                      const h = Math.ceil(e.nativeEvent.layout.height);
                      if (h > railH) setRailH((prev) => Math.max(prev, h));
                    }}
                  >
                    <RailCard item={item} holo={phase === "live" && index === 0} />
                  </View>
                  </FluidItem>
                </Rise>
              )}
              ItemSeparatorComponent={() => <View style={{ width: gap }} />}
              getItemLayout={(_, index) => ({ length: cardW + gap, offset: (cardW + gap) * index, index })}
              initialNumToRender={2}
              windowSize={5}
              maxToRenderPerBatch={2}
              removeClippedSubviews={Platform.OS === "android"}
              snapToInterval={cardW + gap}
              snapToAlignment="start"
              decelerationRate="fast"
              contentContainerStyle={{ paddingLeft: space.gutter, paddingRight: Math.max(space.gutter, width - cardW - space.gutter), paddingTop: space.stack }}
              showsHorizontalScrollIndicator={false}
            />
          )}
          </Profiler>
        </View>
        {ready && propsReady ? <Profiler id="hothome" onRender={onRender}><Appear><HotHome phase={phase} /></Appear></Profiler> : error ? null : <HotHomeSkeleton />}
      </LiquidScroll>
      </View>
    </View>
  );
}

/** One rail card with its own clock. Memoized on its item: the rail re-renders its cells when the band's height is measured and on every poll, and a card whose match did not move stays as it is. */
const RailCard = memo(function RailCard({ item, holo }: { item: RailItem; holo: boolean }) {
  const stumps = /stumps|close of (?:play|day)|end of (?:the )?day/i.test(String(item.live?.summary || item.live?.session || ""));
  const now = useScreenNow(stumps ? 1000 : 30_000);
  return <FixtureCard item={item} now={now} holo={holo} />;
});

export default keptTab(Fixtures);

function RailSkeleton({ width }: { width: number }) {
  return (
    <SkeletonGroup style={styles.skeletonRow}>
      <CardSkeleton width={width} />
      <CardSkeleton width={width} />
    </SkeletonGroup>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.background },
  cell: { flexGrow: 1 },
  propsScroll: { flex: 1 },
  emptyPad: { paddingVertical: space.stack, paddingHorizontal: space.gutter },
  skeletonRow: { overflow: "hidden", flexDirection: "row", gap: space.snug, paddingTop: space.stack, paddingHorizontal: space.gutter },
});
