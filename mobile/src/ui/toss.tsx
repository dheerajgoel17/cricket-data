/* eslint-disable @typescript-eslint/no-explicit-any */
/* Toss tab: the toss winner's price (a book's, else the 1.95 default), each side's toss history, and a decision × result table at this ground (twin of the site's `pages/Toss.tsx`). History only: a coin flip carries no edge. */
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { tossImpact, tossMarket, tossMarks } from "@cricket/engine/toss.js";
import { venueIndices } from "@cricket/engine/markets.js";
import { FORMATS } from "@cricket/engine/util.js";
import { abbr, fixtureStart, shortVenue } from "@site/lib/format";
import { useStore } from "@/lib/use-store";
import { ChoiceChip, ChoiceRow, FilterButton, filterBar } from "@/ui/chips";
import { DataTable } from "@/ui/data-table";
import { EmptyState } from "@/ui/empty-state";
import { MarkRow, MarkSection, markStyles, type MarkData } from "@/ui/mark-rows";
import { Working } from "@/ui/motion";
import { FilterSection, FilterSheet } from "@/ui/sheet";
import { BookBadge } from "@/ui/book-badge";
import { TeamBadge } from "@/ui/team-badge";
import { Text } from "@/ui/text";
import { color, icon, space, type } from "@/ui/tokens";

const WINDOWS = [5, 10, 20, 30];
const SMALL = 5;
const day = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" }) : "");
const winCell = (arm: { winPct: number | null }) => (arm.winPct == null ? "–" : `${arm.winPct}%`);

function TossRow({ title, sub, marks, vsName }: { title: string; sub: string; marks: any[] | null; vsName: (i: number) => string }) {
  if (!marks?.length) return null;
  const won = marks.filter((x) => x.won).length, bat = marks.filter((x) => x.bat === true).length, chose = marks.filter((x) => x.bat != null).length;
  const data: MarkData[] = marks.map((x) => ({
    on: x.won, letter: x.won ? "W" : "L", label: `${x.won ? "Won" : "Lost"} the toss v ${vsName(x.vs)}, ${day(x.date)}`,
    detail: `${x.won ? "Won" : "Lost"} the toss${x.bat != null ? `, chose to ${x.bat ? "bat" : "field"}` : ""} · v ${vsName(x.vs)} · ${day(x.date)}`,
  }));
  return <MarkRow title={title} sub={sub} headline={`${won} of ${marks.length} won`} headlineSub={chose ? `chose to bat ${bat} of ${chose}` : undefined} marks={data}
    note={marks.length < SMALL ? `Only ${marks.length} match${marks.length === 1 ? "" : "es"}` : undefined} />;
}

export function Toss({ fx, doc }: { fx: any; doc: any }) {
  const stats = useStore();
  const store: any = stats.data?.store;
  const ready = !!store && stats.matchesReady; // the store object is the same before and after matches.json joins: memos must key on this
  const [win, setWin] = useState(10), [draftWin, setDraftWin] = useState(10), [open, setOpen] = useState(false);
  const fmtIdx = FORMATS.indexOf(fx.fmt), gender = fx.gender === "female" ? 1 : 0;
  const venue = useMemo(() => (ready ? ((venueIndices as any)(store, fx.venue) as number[]) : []), [ready, store, fx.venue]);
  const market = useMemo(() => (tossMarket as any)(doc, { a: fx.a, b: fx.b, fmt: fx.fmt, startMs: fixtureStart(fx).getTime() }), [doc, fx]);
  const sides = useMemo(() => (ready ? [[fx.a, fx.a_ix, fx.b_ix], [fx.b, fx.b_ix, fx.a_ix]].map(([name, ix, opp]: any, i: number) => {
    const base: any = { fmt: fmtIdx, gender };
    return {
      name, side: market.sides[i], last: (tossMarks as any)(store, ix, { ...base, lastN: win }),
      vs: opp >= 0 ? (tossMarks as any)(store, ix, { ...base, opp, lastN: 5 }) : null,
      here: venue.length ? (tossMarks as any)(store, ix, { ...base, venue, lastN: win }) : null,
    };
  }) : []), [ready, store, fx.a, fx.b, fx.a_ix, fx.b_ix, fmtIdx, gender, venue, win, market]) as any[];
  const impact = useMemo(() => (ready && venue.length ? (tossImpact as any)(store, { fmt: fmtIdx, gender, venue }) : null), [ready, store, fmtIdx, gender, venue]);
  if (!ready) return <Working label="Loading…" shape="rows" />;
  const vsName = (i: number) => abbr(store.teamName(i, true));
  const ground = shortVenue(fx.venue);
  const none = !sides.some((s) => s.last?.length);
  return (
    <View>
      <View style={[filterBar.row, { justifyContent: "flex-end" }]}>
        <FilterButton label={`L${win}`} count={win !== 10 ? 1 : 0} onPress={() => { setDraftWin(win); setOpen(true); }} />
      </View>
      <FilterSheet visible={open} onClose={() => setOpen(false)} onClear={() => setDraftWin(10)} onApply={() => { setWin(draftWin); setOpen(false); }}>
        <FilterSection label="Window">
          <ChoiceRow>{WINDOWS.map((n) => <ChoiceChip key={n} label={`L${n}`} on={draftWin === n} onPress={() => setDraftWin(n)} />)}</ChoiceRow>
        </FilterSection>
      </FilterSheet>
      <View style={styles.impact}>
        <View style={styles.impactHead}>
          <View style={styles.impactTitle}>
            <Ionicons name="location-outline" size={icon.sm} color={color["muted-foreground"]} />
            <Text style={styles.h2} accessibilityRole="header">Toss impact</Text>
          </View>
          <Text style={styles.note}>{ground}{impact?.n ? ` · ${impact.n} decided` : ""}</Text>
        </View>
        {!impact?.n ? (
          <View style={styles.pad}>
            <EmptyState
              compact
              title="No toss results at this ground"
              body={venue.length
                ? `No decided ${fx.fmt} matches with a recorded toss decision at ${ground}.`
                : "This match has no venue to score toss impact against."}
            />
          </View>
        ) : (
          <>
            <DataTable
              bleed
              columns={["Decision", "Won", "Lost", "Win %"]}
              rows={[
                ["Bat", String(impact.bat.won), String(impact.bat.lost), winCell(impact.bat)],
                ["Field", String(impact.field.won), String(impact.field.lost), winCell(impact.field)],
              ]}
            />
            <Text style={styles.caption}>Toss winner’s match result after choosing to bat or field. Decided matches only.</Text>
            {impact.small ? <Text style={styles.warn} accessibilityRole="text">Small sample ({impact.n} decided): treat these with caution.</Text> : null}
          </>
        )}
      </View>
      {sides.map((s) => (
        <MarkSection key={s.name} label={s.name} head={<><TeamBadge name={s.name} size={28} /><Text style={markStyles.name} numberOfLines={1}>{s.name}</Text><Text style={markStyles.muted}>toss winner</Text></>}>
          <MarkRow title="Price" sub={market.default ? "Default, no book lists the toss" : `Best of ${market.books.length} book${market.books.length === 1 ? "" : "s"}`} headline={s.side.price.toFixed(2)} headlineSub={s.side.book ? <BookBadge source={s.side.book} /> : "default"} marks={[]} hideWhenEmpty={false} />
          <TossRow title="Last tosses" sub={`Last ${win}`} marks={s.last} vsName={vsName} />
          <TossRow title="At this ground" sub={`${ground} · last ${win}`} marks={s.here} vsName={vsName} />
          <TossRow title={`v ${abbr(s.name === fx.a ? fx.b : fx.a)}`} sub="Head to head · last 5" marks={s.vs} vsName={vsName} />
        </MarkSection>
      ))}
      {none ? <EmptyState title="No toss history yet" body={`No ${fx.fmt} matches with a recorded toss for these sides.`} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  impact: { gap: space.snug, paddingBottom: space.stack },
  impactHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.snug, paddingHorizontal: space.gutter },
  impactTitle: { flexDirection: "row", alignItems: "center", gap: space.tight, flex: 1, minWidth: 0 },
  h2: { ...type.heading, color: color.foreground },
  note: { ...type.footnote, color: color["muted-foreground"] },
  pad: { paddingHorizontal: space.gutter },
  caption: { ...type.footnote, color: color["muted-foreground"], paddingHorizontal: space.gutter },
  warn: { ...type.footnote, color: color.amber, paddingHorizontal: space.gutter },
});
