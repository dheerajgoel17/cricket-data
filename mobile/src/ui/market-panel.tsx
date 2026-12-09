/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState, type ReactNode } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Text } from "@/ui/text";
import { Badge } from "@/ui/badge";
import { Accordion } from "@/ui/accordion";
import { Segmented } from "@/ui/segmented";
import { Chips } from "@/ui/chips";
import { marketQuery, trailQuery } from "@/lib/queries";
import { trailPoints } from "@cricket/engine/inplay-trail.js";
import { lineSeries, oddsViews, type Series, type Tone } from "@/lib/market";
import { heldAt } from "@cricket/engine/smooth-line.js";
import { fmtOdds, sessionShown, withNow } from "@cricket/engine/market-series.js";
import { LinePlot } from "@/ui/line-plot";
import { cap, color, d, dStrong, figure, fs, metric, radius, space, tint } from "@/ui/tokens";

const TONE: Record<Tone, string> = { back: color.primary, lay: color.miss, low: color.primary, high: color.amber };
const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });

/** Odds and line movement: the figure big above the one line chart (`LinePlot`), the time of the moment read, and for two lines a stat row. */
function MoveChart({ series, decimals = 2, title, label, controls }: { series: Series[]; decimals?: number; title: string; label: string; controls?: React.ReactNode }) {
  const [at, setAt] = useState<number | null>(null);
  const plot = useMemo(() => series.map((s) => ({ id: s.id, color: TONE[s.tone], points: s.points })), [series]);
  const all = series.flatMap((s) => s.points);
  if (!all.length) return null;
  const lo = Math.min(...all.map((p) => p.y)), hi = Math.max(...all.map((p) => p.y)), t1 = Math.max(...all.map((p) => p.t));
  const mean = all.reduce((s, p) => s + p.y, 0) / all.length;
  const fmt = (v: number) => v.toFixed(decimals);
  const shown = (s: Series) => (at == null ? s.points.at(-1)!.y : heldAt(s.points, at));
  const summary = series.map((s) => `${s.label} ${fmt(s.points[0].y)} to ${fmt(s.points.at(-1)!.y)}`).join(", ");
  const rails = lo === hi
    ? [{ v: lo, label: fmt(lo) }]
    : [{ v: hi, label: fmt(hi) }, { v: mean, label: fmt(mean) }, { v: lo, label: fmt(lo) }];
  return (
    <View style={styles.chart}>
      {controls ? <View style={styles.controls}>{controls}</View> : null}
      <View style={styles.head}>
        <Text style={styles.cap} numberOfLines={1}>{title}</Text>
        <Text style={styles.time}>{at == null ? `Now · ${clock(t1)}` : clock(at)}</Text>
      </View>
      {series.length === 1 ? <Text style={[styles.big, { color: TONE[series[0].tone] }]}>{fmt(shown(series[0]))}</Text> : null}
      <View style={styles.plot}><LinePlot series={plot} rails={rails} at={at} onAt={setAt} label={`${label}: ${summary}`} /></View>
      {series.length > 1 ? (
        <View style={styles.stats}>
          {series.map((s, i) => (
            <View key={s.id} style={[styles.stat, i > 0 && styles.statRule]}>
              <Text style={styles.cap} numberOfLines={1}>{s.label}</Text>
              <Text style={[styles.metric, { color: TONE[s.tone] }]}>{fmt(shown(s))}</Text>
            </View>
          ))}
        </View>
      ) : <View style={{ height: space.snug }} />}
    </View>
  );
}

/** A session / run line: priced as lower = lay (no), higher = back (yes); both ≤ 0 is suspended (still on the board until `sessionShown` ages it off). */
type LineOffer = { suspended: true } | { suspended?: false; back: string; lay: string };
const linePair = (p?: { a?: string; b?: string } | null): LineOffer | null => {
  if (!p || !(p.a || p.b)) return null;
  if (![p.a, p.b].some((v) => Number(v) > 0)) return { suspended: true };
  const figs = [p.a, p.b].filter(Boolean).sort((x, y) => (parseFloat(x as string) || 0) - (parseFloat(y as string) || 0)) as string[];
  return { back: figs[figs.length - 1], lay: figs[0] };
};

/** Native price cell: tall thumb target, Back green / Lay red wash — not a web CSS grid port. */
function PricePair({ back, lay }: { back: string; lay: string }) {
  return (
    <View style={styles.pair}>
      <View style={[styles.price, styles.priceBack]}>
        <Text style={styles.priceCap}>Back</Text>
        <Text style={[styles.priceFig, { color: color.primary }]} numberOfLines={1}>{back}</Text>
      </View>
      <View style={[styles.price, styles.priceLay]}>
        <Text style={styles.priceCap}>Lay</Text>
        <Text style={[styles.priceFig, { color: color.miss }]} numberOfLines={1}>{lay}</Text>
      </View>
    </View>
  );
}

function MarketCol({ label, children, wide, rule }: { label: string; children: React.ReactNode; wide?: boolean; /** Left hairline between equal columns (web divide-x twin). */ rule?: boolean }) {
  return (
    <View style={[styles.market, wide && styles.marketWide, rule && styles.marketRule]}>
      <Text style={styles.marketLabel} numberOfLines={1}>{label}</Text>
      {children}
    </View>
  );
}

/**
 * Native odds board under the scoreboard (job twin of web OddsStrip — not a layout copy).
 * Full-width equal columns (3-way or fav + lines); session / run line on a second row when present. Tall Back/Lay cells for finger targets.
 */
export function OddsStrip({ markets }: { markets: any }) {
  if (!markets) return null;
  const m3 = Array.isArray(markets.match3) && markets.match3.length === 3 ? markets.match3 : null;
  const m = markets.match, session = linePair(markets.session), lambi = linePair(markets.lambi);
  const odds = (v: number | null | undefined, raw: string | undefined) => (v != null ? fmtOdds(v) : raw || "–");
  const offerBody = (offer: LineOffer) => (offer.suspended
    ? (
      <View style={styles.susp} accessibilityLabel="Suspended">
        <Badge variant="pending">Suspended</Badge>
      </View>
    )
    : <PricePair back={offer.back} lay={offer.lay} />);
  const extraCols: { key: string; label: string; body: React.ReactNode }[] = [];
  if (session) extraCols.push({ key: "session", label: `Session${markets.session_overs ? ` · ${markets.session_overs} ov` : ""}`, body: offerBody(session) });
  if (lambi) extraCols.push({ key: "lambi", label: `Run line${markets.lambi_overs ? ` · ${markets.lambi_overs} ov` : ""}`, body: offerBody(lambi) });
  if (!m3 && !m && !extraCols.length) return null;
  if (m3) {
    return (
      <View style={styles.boardStack} accessibilityLabel="Match odds and lines on offer">
        <View style={styles.board}>
          {m3.map((r: any, i: number) => (
            <MarketCol key={r.id} label={r.abbr || r.name} rule={i > 0}>
              <PricePair back={odds(r.back, r.back_raw)} lay={odds(r.lay, r.lay_raw)} />
            </MarketCol>
          ))}
        </View>
        {extraCols.length ? (
          <View style={[styles.board, styles.boardExtras]}>
            {extraCols.map((c, i) => <MarketCol key={c.key} label={c.label} rule={i > 0}>{c.body}</MarketCol>)}
          </View>
        ) : null}
      </View>
    );
  }
  return (
    <View style={styles.boardStack} accessibilityLabel="Match odds and lines on offer">
      <View style={styles.board}>
        {m ? (
          <MarketCol key="fav" label={markets.fav?.abbr || markets.fav?.name || "Fav"} wide>
            <PricePair back={odds(m.back, m.back_raw)} lay={odds(m.lay, m.lay_raw)} />
          </MarketCol>
        ) : null}
        {extraCols.map((c, i) => (
          <MarketCol key={c.key} label={c.label} rule={!!m || i > 0}>{c.body}</MarketCol>
        ))}
      </View>
    </View>
  );
}

function OddsGraph({ points, teams, fallback, fmt, match3 }: { points: any[]; teams: any[]; fallback: [string, string]; fmt?: string; match3?: any[] | null }) {
  const o = useMemo(() => oddsViews(points, teams, fallback, fmt, match3), [points, teams, fallback, fmt, match3]);
  const [pick, setPick] = useState("");
  const view = o.views[pick] ? pick : o.home;
  const series = o.views[view];
  const items: [string, string][] = (o as any).tabs || [["a", o.names[0]], ["b", o.names[1]], ["both", "Both"]];
  const title = o.title || (view === "both" || !o.switchable ? "Back odds" : `${series[0].label} · back odds`);
  return (
    <MoveChart series={series} title={title} label={view === "both" ? "Match odds movement, both sides back" : "Match odds movement"}
      controls={o.switchable ? <Segmented label="Side" items={items} value={view} onChange={setPick} height={32} /> : undefined} />
  );
}

export type TrailPick = { id?: string; player?: string; stat?: string };

/** One in-play market's line since it first appeared (`/api/trail`), held up to now while the match is on. Nothing when it has no history. */
export function LineTrail({ a, b, start, live, pick, title = "In-play line", style }: { a: string; b: string; start: string; live: boolean; pick: TrailPick; title?: string; style?: object }) {
  const q = useQuery(trailQuery(a, b, start, live));
  const series = useMemo<Series[]>(() => {
    const points: Series["points"] = trailPoints(q.data, pick);
    const last = points[points.length - 1];
    if (!last) return [];
    return [{ id: "line", label: "Line", tone: "back", points: live && q.dataUpdatedAt > last.t ? [...points, { t: q.dataUpdatedAt, y: last.y }] : points }];
  }, [q.data, q.dataUpdatedAt, live, pick.id, pick.player, pick.stat]); // eslint-disable-line react-hooks/exhaustive-deps
  return series.length ? <View style={style}><MoveChart series={series} decimals={1} title={title} label={`${title} movement`} /></View> : null;
}

/**
 * Under the scoreboard: OddsStrip always on; Price & runs movement and Full scorecard as native Accordion flush sections
 * (haptics + spring chevron — job twin of site MarketPanel, not a web button/icon port). One open at a time.
 */
export function MarketPanel({ fx, match, scorecard }: { fx: any; match: any; scorecard?: ReactNode }) {
  const names = (match?.teams || []).map((t: any) => t.name).filter(Boolean);
  const [a, b] = names.length === 2 ? names : [fx?.a || "", fx?.b || ""];
  const start = match?.start || fx?.start || "";
  const q = useQuery(marketQuery(a, b, start, match?.status === "live"));
  const data = useMemo(() => withNow(q.data, match, q.dataUpdatedAt), [q.data, q.dataUpdatedAt, match]);
  const lines = useMemo(() => {
    const named = (list: any[], id: string, name: string) => (list || []).map((g: any) => ({ id: `${id}${g.inn}-${g.overs}`, name: `${name} ${g.overs} ov${g.inn > 1 ? ` · inn ${g.inn}` : ""}`, g }));
    return [...named(data?.session, "s", "Session"), ...named(data?.lambi, "l", "Run line")];
  }, [data]);
  const [pick, setPick] = useState("");
  const [open, setOpen] = useState<"" | "movement" | "scorecard">("");
  const chosen = lines.find((l) => l.id === pick) || lines[0];
  const hasOdds = (data?.match || []).length > 0;
  const now = sessionShown(match?.markets || null, q.data?.session); // the stored groups, not `data`: that holds a line up to now, which would never let a suspended one age
  const fallback = useMemo<[string, string]>(() => [a, b], [a, b]);
  const graphs = hasOdds || !!chosen;
  const hasCard = !!scorecard;
  if (!graphs && !now && !hasCard) return null;
  return (
    <View style={styles.panel} accessibilityLabel="Match odds and line movement">
      <OddsStrip markets={now} />
      {graphs ? (
        <Accordion
          flush
          badge="Beta"
          title={open === "movement" ? "Hide price & runs movement" : "Price & runs movement"}
          open={open === "movement"}
          onToggle={(next) => setOpen(next ? "movement" : "")}
        >
          {hasOdds ? <OddsGraph points={data.match} teams={match?.teams || []} fallback={fallback} fmt={fx?.fmt || match?.fmt} match3={now?.match3} /> : null}
          {chosen ? (
            <View style={hasOdds ? styles.graphRule : undefined}>
              <MoveChart series={lineSeries(chosen.g)} decimals={0} title={chosen.name} label={`${chosen.name} movement`}
                controls={lines.length > 1 ? <Chips sub items={lines.map((l) => [l.id, l.name] as [string, string])} value={chosen.id} onChange={setPick} /> : undefined} />
            </View>
          ) : null}
        </Accordion>
      ) : null}
      {hasCard ? (
        <Accordion
          flush
          title={open === "scorecard" ? "Hide scorecard" : "Full scorecard"}
          open={open === "scorecard"}
          onToggle={(next) => setOpen(next ? "scorecard" : "")}
        >
          {scorecard}
        </Accordion>
      ) : null}
    </View>
  );
}

const TILE_MIN = Platform.select({ ios: 52, android: 48, default: 48 })!;

const styles = StyleSheet.create({
  panel: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline },
  graphRule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline },
  boardStack: { gap: 0 },
  board: { flexDirection: "row", alignItems: "stretch", width: "100%", paddingHorizontal: space.gutter, paddingVertical: space.tight },
  boardExtras: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline },
  market: { flex: 1, minWidth: 0, gap: space.tight, paddingHorizontal: space.snug },
  marketWide: { flex: 1.2 },
  marketRule: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: color.hairline },
  marketLabel: { ...cap, color: color["muted-foreground"], textAlign: "center" },
  pair: { flexDirection: "row", gap: space.hair },
  price: {
    flex: 1,
    minHeight: TILE_MIN,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    borderRadius: radius.sm,
    paddingHorizontal: space.hair,
    paddingVertical: space.tight,
  },
  priceBack: { backgroundColor: tint.primary(0.12) },
  priceLay: { backgroundColor: tint.miss(0.12) },
  priceCap: { ...cap, color: color["muted-foreground"] },
  priceFig: { ...figure, fontSize: fs.metric },
  susp: {
    minHeight: TILE_MIN,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.sm,
    backgroundColor: tint.amber(0.12),
    paddingHorizontal: space.snug,
  },
  chart: { overflow: "hidden", paddingTop: space.snug },
  controls: { paddingHorizontal: space.gutter, paddingBottom: space.snug },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: space.snug, paddingHorizontal: space.gutter },
  cap: { ...cap, color: color["muted-foreground"] },
  time: { ...cap, color: color["muted-foreground"] },
  big: { ...dStrong, fontSize: fs.display, paddingHorizontal: space.gutter },
  plot: { marginTop: space.snug },
  stats: { flexDirection: "row", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline, paddingVertical: space.snug },
  stat: { flex: 1, gap: 2, paddingHorizontal: space.gutter },
  statRule: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: color.hairline },
  metric: { ...metric, ...d },
});
