import { DockTarget } from "@/ui/frost";
import { mark } from "@/lib/perf";
import { lazyTab } from "@/ui/lazy-tab";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { memo, useMemo, useState } from "react";
import { useLiquidList } from "@/ui/liquid-refresh";
import { Platform, StyleSheet, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { Press } from "@/ui/press";
import { Text } from "@/ui/text";
import { fancyFm } from "@cricket/engine/fancy-edge.js";
import { hotDay, hotDayCells, matchChipId } from "@site/lib/hot-lines";
import { cardModel } from "@/lib/card";
import { city, dayLabel, localTime, seriesName } from "@/lib/format";
import { useFancyCards, type FancyCard as Card } from "@/lib/fancy";
import { fancyMarketPath, fixturePath, push } from "@/lib/nav";
import { useScreenNow } from "@/lib/use-screen-now";
import { AppHeader } from "@/ui/brand";
import { LineTape } from "@/ui/line-tape";
import { DateStrip } from "@/ui/date-strip";
import { EmptyState, ErrorState } from "@/ui/empty-state";
import { OverviewRow } from "@/ui/fancy-row";
import { foldFancy } from "@cricket/engine/fancy-edge.js";
import { LiveScore } from "@/ui/fixture-card";
import { useScreenInsets } from "@/ui/insets";
import { ChevronRight } from "@/ui/icons";
import { MatchChips } from "@/ui/match-chip";
import { Working } from "@/ui/motion";
import { StatusLabel } from "@/ui/status-label";
import { TeamBadge } from "@/ui/team-badge";
import { color, font, radius, space, type, surface, t, d, icon } from "@/ui/tokens";
import { useTabDockScroll } from "@/components/tab-dock-scroll";

const SHOWN_ROWS = 4; // the best-edge markets on the card; the rest are one tap away on the match's Fancy tab
const fxChip = (f: any) => matchChipId(`${f.a} vs ${f.b}`, f.start, f.fmt);

/** Fancy: every priced match with its best-edge markets (the book's line, the edge and the last ten results against it), each match linking to its own Fancy tab. Matches in play lead, as on the Home rail. Day + match chips mirror Props. */
function Fancy() {
  const onDockScroll = useTabDockScroll();
  mark("render:Fancy");
  const inset = useScreenInsets();
  const { cards, ready, error, refetch } = useFancyCards();
  const Scroller = useLiquidList(refetch);
  const [day, setDay] = useState("0");
  const [match, setMatch] = useState("all");
  const dateCells = useMemo(() => hotDayCells(), []);
  const scored = useMemo(() => cards.filter((c) => c.rows.length > 0), [cards]);
  const dayCards = useMemo(() => scored.filter((c) => hotDay(c.f.start, c.f.fmt) === Number(day)), [scored, day]);
  const matchChips = useMemo(() => dayCards.map((c) => ({ id: fxChip(c.f), a: c.f.a, b: c.f.b, start: c.f.start, fmt: c.f.fmt })), [dayCards]);
  const pick = matchChips.some((c) => c.id === match) ? match : "all";
  const shown = useMemo(() => (pick === "all" ? dayCards : dayCards.filter((c) => fxChip(c.f) === pick)), [dayCards, pick]);
  const otherDay = useMemo(() => scored.some((c) => { const d = hotDay(c.f.start, c.f.fmt); return d >= 0 && d !== Number(day); }), [scored, day]);
  const matchTags = useMemo(() => {
    const t: Record<string, { text: string; session: boolean }> = {};
    for (const c of dayCards) if (c.match?.status === "live") t[fxChip(c.f)] = { text: "Live", session: false };
    return t;
  }, [dayCards]);
  // Chips bleed to the screen edge; cards keep gutter via contentContainerStyle.
  const header = scored.length ? (
    <View style={styles.filters}>
      <DateStrip cells={dateCells} value={day} onChange={(d) => { setDay(d); setMatch("all"); }} />
      {matchChips.length ? <MatchChips all items={matchChips} tags={matchTags} value={pick} onChange={setMatch} /> : null}
    </View>
  ) : null;
  return (
    <View style={[styles.root, { paddingTop: inset.top }]}>
      <AppHeader title="Fancy" />
      <LineTape />
      {/* the dock blurs only what is inside: the ever-moving tape stays outside, or the blur is redone on every frame */}
      <DockTarget>
      <FlashList
        onScroll={onDockScroll}
        scrollEventThrottle={16}
        renderScrollComponent={Scroller}
        data={ready ? shown : []}
        keyExtractor={(c) => c.f.id || `${c.f.a}${c.f.b}${c.f.start}`}
        renderItem={({ item }) => <MatchCard {...item} />}
        ListHeaderComponent={header}
        contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: inset.bottom + 24 }}
        ListEmptyComponent={
          !ready
            ? (error ? <View style={styles.emptyPad}><ErrorState title="Could not score fancy lines" body="Something went wrong scoring the fancy lines." onRetry={refetch} /></View> : <Working label="Scoring the fancy lines…" caption />)
            : !scored.length
              ? <View style={styles.emptyPad}><EmptyState art="chart" title="No fancy lines yet" body="They open a day or two before a match, once there are past matches to score them on." /></View>
              : <View style={styles.emptyPad}><EmptyState art="chart" title={day === "0" ? "No fancy lines today" : "No fancy lines for this day"} body={otherDay ? "Lines are priced on other days — pick another chip above." : "Lines usually land a day or two before the toss."} /></View>
        }
        showsVerticalScrollIndicator={false}
        drawDistance={Platform.OS === "android" ? 280 : 480}
        removeClippedSubviews={Platform.OS === "android"}
      />
      </DockTarget>
    </View>
  );
}

/** Desktop Fancy panel twin: FixtureCard shell + zoned header / rows / footer. */
function MatchCardView({ f, ms, rows, match }: Card) {
  const stumps = /stumps|close of (?:play|day)|end of (?:the )?day/i.test(String(match?.summary || match?.session || ""));
  const now = useScreenNow(stumps ? 1000 : 30_000);
  const model = cardModel({ fixture: f, live: match }, now);
  const place = city(f.venue);
  const top = foldFancy(rows).shown.slice(0, SHOWN_ROWS); // picks only, unless the match has none
  const to = (fm?: string, sc?: number) => (fm ? fancyMarketPath(f.id, { fm, sc: sc != null && sc >= 0 ? sc : null }) : `${fixturePath(f.id)}?tab=fancy`);
  return (
    <View style={styles.card}>
      <Press onPress={() => push(to())} accessibilityRole="button" accessibilityLabel={`${f.a} v ${f.b}`} style={styles.top}>
        <View style={styles.meta}>
          {model.session ? (
            <StatusLabel tone="session" surface="plain">{model.session}</StatusLabel>
          ) : model.live ? (
            <StatusLabel tone="live" surface="dot" />
          ) : (
            <StatusLabel tone="muted" surface="plain">{model.final ? "Final" : model.started ? "Started" : "Upcoming"}</StatusLabel>
          )}
          <Text style={styles.metaDot}>·</Text>
          <Text style={styles.cap}>{f.fmt || "T20"}{f.gender === "female" ? " · W" : ""}</Text>
          {place ? <Text style={styles.ground} numberOfLines={1}>{place}</Text> : null}
        </View>
        <View style={styles.sides}>
          {model.sides.map((s, k) => (
            <View key={s.name} style={styles.side}>
              <TeamBadge name={s.name} size={36} />
              <Text style={[styles.team, s.lost && styles.lost]} numberOfLines={1}>{s.name}</Text>
              {model.hasScore || model.live ? (
                <LiveScore s={s.score} dim={s.lost} pending={model.live && !match} live={model.live && !model.session} />
              ) : k === 0 && !model.final ? (
                <View style={styles.when}>
                  <Text style={styles.whenDay}>{dayLabel(model.when, now)}</Text>
                  {model.timed ? <Text style={styles.whenTime}>{localTime(model.when)}</Text> : null}
                </View>
              ) : null}
            </View>
          ))}
        </View>
      </Press>
      <View style={styles.rows}>
        {top.map((r: any) => (
          <OverviewRow key={r.id} r={r} inset onOpen={() => push(to(fancyFm(r.key, r.inn || 0), r.scope))} />
        ))}
      </View>
      <Press onPress={() => push(to())} accessibilityRole="button" style={styles.foot}>
        <View style={styles.status}>
          <Text style={styles.statusText} numberOfLines={2}>{model.status}</Text>
          <Text style={styles.series} numberOfLines={1}>{seriesName(f)}{ms.length ? ` · last ${ms.length}` : ""}</Text>
        </View>
        <View style={styles.linkRow}><Text style={styles.link}>{rows.length > top.length ? `All ${rows.length} markets` : "Fancy"}</Text><ChevronRight color={color.primary} size={icon.sm} /></View>
      </Press>
    </View>
  );
}

/** A card re-renders only when its fixture, rows or live match changed, not on every list render. */
const MatchCard = memo(MatchCardView);

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.background },
  emptyPad: { paddingTop: space.snug },
  filters: { marginHorizontal: -space.gutter, marginBottom: space.snug },
  // Same shell as FixtureCard / web Fancy from md: card fill, radius, overflow for zoned header/footer.
  card: { ...surface.card, overflow: "hidden", marginBottom: space.stack },
  top: { paddingHorizontal: space.inset, paddingVertical: space.inset, gap: space.snug, backgroundColor: color["surface-raised"] },
  meta: { flexDirection: "row", alignItems: "center", gap: space.tight },
  metaDot: { ...type.footnote, color: color["muted-foreground"] },
  cap: { ...type.footnote, color: color["muted-foreground"] },
  ground: { ...type.footnote, color: color["muted-foreground"], flexShrink: 1, marginLeft: "auto" },
  sides: { gap: space.snug },
  side: { flexDirection: "row", alignItems: "center", gap: space.snug },
  team: { ...t.bodyStrong, color: color.foreground, flex: 1 },
  lost: { color: color["muted-foreground"] },
  when: { alignItems: "flex-end" },
  whenDay: { ...type.footnote, color: color["muted-foreground"] },
  whenTime: { ...d.callout, color: color.foreground },
  rows: {},
  foot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.snug, paddingHorizontal: space.inset, paddingVertical: space.stack, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline, backgroundColor: color.surface },
  status: { flex: 1, minWidth: 0 },
  statusText: { ...t.footnoteLabel, color: color.foreground },
  series: { ...type.caption, color: color["muted-foreground"] },
  linkRow: { flexDirection: "row", alignItems: "center", gap: 2 },
  link: { ...t.footnoteLabel, color: color.primary },
});

export default lazyTab(Fancy, "Fancy");
