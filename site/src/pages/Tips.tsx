import { Fragment, useEffect, useRef, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { RowEndLink } from "@/components/app/chip";
import { StickyFilterBand } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { tipsterNote } from "@cricket/engine/tipster-note.js";
import { Note } from "@/components/app/note";
import { type TipRow, type TipsterAgg, TipCard, TipsHero, TipsterLabel, pnlSeries, summarize, units } from "@/components/app/tip-card";
import { EmptyState } from "@/components/app/empty-state";
import { SponsorFeed, useFeedAds } from "@/components/app/sponsor-banner";
import { feedSpots } from "@/lib/sponsor";
import { useQ } from "@/components/app/forms";
import { PillGroup } from "@/components/app/pill-group";
import { track } from "@/lib/analytics";
import { TabTitle } from "@/lib/header-slot";
import { setTitle } from "@/lib/title";
import { loadTips, monthChips, monthRange, cumulative } from "@/lib/tips-feed";
import { RowsSkeleton } from "@/components/app/skeletons";

const STATUS_ITEMS: [string, string][] = [
  ["all", "All statuses"],
  ["open", "Open"],
  ["won", "Won"],
  ["lost", "Lost"],
  ["unparseable", "Text"],
];

/** Tips grouped under Today / Yesterday / date headings, newest first (the feed already is). */
function groupByDay(tips: TipRow[]): [string, TipRow[]][] {
  const out: [string, TipRow[]][] = [];
  const key = (d: Date) => d.toLocaleDateString("en-CA");
  const today = key(new Date()), yesterday = key(new Date(Date.now() - 864e5));
  for (const t of tips) {
    const d = new Date(t.posted_at);
    const k = Number.isNaN(d.getTime()) ? "" : key(d);
    const label = !k ? "Earlier" : k === today ? "Today" : k === yesterday ? "Yesterday" : d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
    const last = out[out.length - 1];
    if (last && last[0] === label) last[1].push(t); else out.push([label, [t]]);
  }
  return out;
}

/** Tips: tipster picks from Telegram / X, tracked against results. Stats framing only. */
export function TipsPage() {
  setTitle("Cricket tipster tips: tracked picks and records");
  const [q, setQ] = useQ();
  const ads = useFeedAds();
  const tipster = q.t || "";
  const status = q.s || "";
  const period = /^\d{4}-\d{2}$/.test(q.p || "") ? q.p : "";
  const range = monthRange(period);
  const feed = useQuery({
    queryKey: ["tips", tipster, status, period],
    queryFn: () => loadTips({ tipster: tipster || undefined, status: status || undefined, from: range?.from, to: range?.to }),
    placeholderData: (previous) => previous,
    refetchInterval: 60_000,
  });

  useEffect(() => { track("tips_view"); }, []);

  const tips = feed.data?.tips || [];
  const tipsters = feed.data?.tipsters || [];
  // The head of the page (tipster chips, month chips, record card) stays put while a filter loads or matches nothing: it remembers every tipster and the first month seen, and only its figures follow the filter.
  const seen = useRef<{ tipsters: Map<string, TipsterAgg>; first: string }>({ tipsters: new Map(), first: "" });
  for (const a of tipsters) seen.current.tipsters.set(a.tipster_key, a);
  if (feed.data?.first) seen.current.first = feed.data.first;
  const chipTipsters = [...seen.current.tipsters.values()];
  const loading = feed.isLoading || feed.isPlaceholderData;
  const failed = !loading && (feed.isError || !!feed.data?.error);
  const filtered = !!(tipster || status || period);
  const all = summarize(tipsters);
  const sum = tipster ? summarize(tipsters.filter((a) => a.tipster_key === tipster)) : all;
  const note = tipster ? tipsterNote(tipster) : null;
  const days = groupByDay(tips);
  const inOrder = days.flatMap(([, rows]) => rows);
  const adAfter = new Map(ads ? feedSpots(inOrder.length, 3, 8).map((at, i) => [inOrder[at]!.id, i + 1]) : []);
  const order = new Map(tips.slice(0, 8).map((x, i) => [x.id, i])); // the first screenful of cards rises in; the rest appear at once
  // The curve comes with the feed (the tipster and month, not the status shown); an older feed without it falls back to the tips on the page.
  const pnl = feed.data?.curve ? cumulative(feed.data.curve) : pnlSeries(tips);
  const clear = () => setQ({ t: "", s: "", p: "" });

  return (
    <div className="flex flex-col gap-stack">
      <TabTitle>Tips</TabTitle>
      {(chipTipsters.length > 0 || tipster) && (
        <>
          <div className="-mx-gutter flex min-w-0 items-center gap-snug px-gutter">
            <PillGroup className="min-w-0 flex-1" layoutId="tips-tipster" label="Tipster" value={tipster || "all"}
              onChange={(v) => { const next = v === "all" ? "" : v; track("tips_filter", { tipster: next }); setQ({ t: next }); }}
              items={[["all", "All tipsters"], ...chipTipsters.map((a): [string, ReactNode] => [a.tipster_key, <TipsterLabel key={a.tipster_key} a={a} />])]} />
            <RowEndLink to="/blog" label="Weekly and monthly tipster reports">Reports</RowEndLink>
          </div>
          <TipsHero name={tipster ? seen.current.tipsters.get(tipster)?.tipster_name || tipster : "All tipsters"} sum={sum} series={pnl}
            periods={monthChips(seen.current.first)} period={period}
            onPeriod={(v) => { const next = v === "all" ? "" : v; track("tips_filter", { period: next }); setQ({ p: next }); }} />
          {note ? <Note title={note.title} items={note.items} /> : null}
        </>
      )}
      <StickyFilterBand>
        <div className="flex min-w-0 items-center px-gutter py-snug">
          <PillGroup chips className="min-w-0 flex-1" layoutId="tips-status" label="Status" value={status || "all"}
            onChange={(v) => { const next = v === "all" ? "" : v; track("tips_filter", { status: next }); setQ({ s: next }); }} items={STATUS_ITEMS} />
        </div>
      </StickyFilterBand>
      {loading ? <RowsSkeleton /> : null}
      {failed && (
        <EmptyState title="Could not load tips"
          action={<Button variant="secondary" size="sm" onClick={() => void feed.refetch()}>Try again</Button>} />
      )}
      {!loading && !failed && tips.length === 0 && (
        <EmptyState title={filtered ? "No tips match these filters" : "No tips yet"}
          action={filtered ? <Button variant="secondary" size="sm" onClick={clear}>Clear filters</Button> : undefined} />
      )}
      {!loading && !failed && tips.length > 0 ? (
        <section aria-label="Tips feed" className="flex flex-col gap-stack">
          {days.map(([day, rows]) => (
            <div key={day} className="flex flex-col gap-snug">
              <h2 className="label-cap text-footnote font-emphasis text-muted-foreground">{day}</h2>
              <div className="grid grid-cols-[minmax(0,1fr)] gap-snug md:grid-cols-2">
                {rows.map((tip) => (
                  <Fragment key={tip.id}>
                    <TipCard tip={tip} index={order.get(tip.id)} onOpen={() => track("tips_open", { id: tip.id, tipster: tip.tipster_key })} />
                    {adAfter.has(tip.id) ? <SponsorFeed slot={`tips_feed_${adAfter.get(tip.id)}`} /> : null}
                  </Fragment>
                ))}
              </div>
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );
}
