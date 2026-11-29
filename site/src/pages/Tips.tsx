import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { LightBulbIcon } from "@heroicons/react/24/outline";
import { ActiveChip, Chip, FilterButton } from "@/components/app/chip";
import { FilterSheet } from "@/components/app/filter-sheet";
import { ScrollRow } from "@/components/app/scroll-row";
import { Panel, StatTile, StickyFilterBand } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { type TipRow, PnlCurve, TipCard, TipsterCard, pnlSeries, summarize, units } from "@/components/app/tip-card";
import { EmptyState } from "@/components/app/empty-state";
import { useQ } from "@/components/app/forms";
import { PillGroup } from "@/components/app/pill-group";
import { track } from "@/lib/analytics";
import { cn } from "@/lib/utils";
import { TabTitle } from "@/lib/header-slot";
import { setTitle } from "@/lib/title";
import { loadTips } from "@/lib/tips-feed";
import { RowsSkeleton } from "@/components/app/skeletons";

const STATUS_ITEMS: [string, string][] = [
  ["all", "All statuses"],
  ["open", "Open"],
  ["won", "Won"],
  ["lost", "Lost"],
  ["unparseable", "Text"],
];

const SOURCE_ITEMS: [string, string][] = [["", "All sources"], ["telegram", "Telegram"], ["twitter", "X"]];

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
  const tipster = q.t || "";
  const status = q.s || "";
  const source = q.src || "";
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draftSource, setDraftSource] = useState("");
  const feed = useQuery({
    queryKey: ["tips", tipster, status, source],
    queryFn: () => loadTips({ tipster: tipster || undefined, status: status || undefined, source: source || undefined }),
    placeholderData: (previous) => previous,
    refetchInterval: 60_000,
  });

  useEffect(() => { track("tips_view"); }, []);

  const tips = feed.data?.tips || [];
  const tipsters = feed.data?.tipsters || [];
  const loading = feed.isLoading || feed.isPlaceholderData;
  const failed = !loading && (feed.isError || !!feed.data?.error);
  const filtered = !!(tipster || status || source);
  const all = summarize(tipsters);
  const sum = tipster ? summarize(tipsters.filter((a) => a.tipster_key === tipster)) : all;
  const days = groupByDay(tips);
  const pnl = pnlSeries(tips);
  const clear = () => setQ({ t: "", s: "", src: "" });
  const changeSource = (value: string) => { track("tips_filter", { source: value }); setQ({ src: value }); };

  return (
    <div className="flex flex-col gap-stack">
      <TabTitle>Tips</TabTitle>
      {(tipsters.length > 0 || tipster) && (
        <>
          <section aria-label="Record" className="grid grid-cols-3 gap-snug">
            <StatTile k="Settled" v={<span className="text-title">{sum.settled}</span>} s={`${sum.won}–${sum.lost}`} />
            <StatTile k="Hit rate" v={<span className="text-title">{sum.hit != null ? `${Math.round(sum.hit * 100)}%` : "–"}</span>} s="of decided" />
            <StatTile k="Units" v={<span className={"text-title " + (sum.pnl > 0 ? "text-primary" : sum.pnl < 0 ? "text-miss" : "")}>{units(sum.pnl)}</span>} s="flat stakes" />
          </section>
          {pnl.length > 1 && (
            <Panel title={<span className="flex items-baseline justify-between">P&L<span className={cn("text-callout tabular-nums", pnl[pnl.length - 1] >= 0 ? "text-primary" : "text-miss")}>{units(pnl[pnl.length - 1])}<span className="ml-tight font-copy text-footnote text-muted-foreground">last {pnl.length} settled</span></span></span>}>
              <PnlCurve series={pnl} />
            </Panel>
          )}
          <ScrollRow className="-mx-gutter flex gap-snug px-gutter" aria-label="Tipsters">
            <TipsterCard
              a={{ tipster_key: "", tipster_name: "All tipsters", won: all.won, lost: all.lost, push: 0, void: 0, settled: all.settled, pnl_u: all.pnl }}
              selected={!tipster}
              onSelect={() => { track("tips_filter", { tipster: "" }); setQ({ t: "" }); }}
            />
            {tipsters.map((a) => (
              <TipsterCard key={a.tipster_key} a={a} selected={tipster === a.tipster_key}
                onSelect={() => { track("tips_filter", { tipster: a.tipster_key }); setQ({ t: a.tipster_key }); }} />
            ))}
          </ScrollRow>
        </>
      )}
      <StickyFilterBand>
        <div className="flex min-w-0 items-center gap-snug px-gutter py-snug">
          <PillGroup chips className="min-w-0 flex-1" layoutId="tips-status" label="Status" value={status || "all"}
            onChange={(v) => { const next = v === "all" ? "" : v; track("tips_filter", { status: next }); setQ({ s: next }); }} items={STATUS_ITEMS} />
          <FilterButton count={source ? 1 : 0} onClick={() => { setDraftSource(source); setFiltersOpen(true); }} />
        </div>
        {source && (
          <ScrollRow className="flex items-center gap-snug px-gutter pb-snug" aria-label="Active filters">
            <ActiveChip label="Source" value={source === "twitter" ? "X" : "Telegram"} onRemove={() => changeSource("")} />
          </ScrollRow>
        )}
      </StickyFilterBand>
      <FilterSheet open={filtersOpen} onOpenChange={setFiltersOpen} description="Filter tips by the source that published them."
        canClear={!!draftSource} onClear={() => setDraftSource("")} onApply={() => changeSource(draftSource)}>
        <section className="flex flex-col gap-snug" aria-label="Source">
          <h2 className="text-body font-label">Source</h2>
          <div className="flex flex-wrap gap-snug">
            {SOURCE_ITEMS.map(([id, label]) => <Chip key={id} on={draftSource === id} onClick={() => setDraftSource(id)}>{label}</Chip>)}
          </div>
        </section>
      </FilterSheet>
      {loading ? <RowsSkeleton /> : null}
      {failed && (
        <EmptyState icon={<LightBulbIcon />} title="Could not load tips"
          action={<Button variant="secondary" size="sm" onClick={() => void feed.refetch()}>Try again</Button>} />
      )}
      {!loading && !failed && tips.length === 0 && (
        <EmptyState icon={<LightBulbIcon />} title={filtered ? "No tips match these filters" : "No tips yet"}
          action={filtered ? <Button variant="secondary" size="sm" onClick={clear}>Clear filters</Button> : undefined} />
      )}
      {!loading && !failed && tips.length > 0 ? (
        <section aria-label="Tips feed" className="flex flex-col gap-stack">
          {days.map(([day, rows]) => (
            <div key={day} className="flex flex-col gap-snug">
              <h2 className="label-cap text-footnote font-emphasis text-muted-foreground">{day}</h2>
              <div className="grid gap-snug md:grid-cols-2">
                {rows.map((tip) => <TipCard key={tip.id} tip={tip} onOpen={() => track("tips_open", { id: tip.id, tipster: tip.tipster_key })} />)}
              </div>
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );
}
