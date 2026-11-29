import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { LightBulbIcon } from "@heroicons/react/24/outline";
import type { ReactNode } from "react";
import { TipCard, TipsterChip } from "@/components/app/tip-card";
import { SourceMark } from "@/components/app/source-mark";
import { EmptyState } from "@/components/app/empty-state";
import { useQ } from "@/components/app/forms";
import { PillGroup } from "@/components/app/pill-group";
import { track } from "@/lib/analytics";
import { TabTitle } from "@/lib/header-slot";
import { setTitle } from "@/lib/title";
import { loadTips } from "@/lib/tips-feed";
import { PageSkeleton } from "@/components/app/skeletons";

const STATUS_ITEMS: [string, string][] = [
  ["", "All"],
  ["open", "Open"],
  ["won", "Won"],
  ["lost", "Lost"],
  ["unparseable", "Text"],
];

function sourceLabel(mark: "telegram" | "twitter", label: string): ReactNode {
  return (
    <span className="inline-flex items-center gap-hair">
      <SourceMark source={mark} className="size-3.5" />
      {label}
    </span>
  );
}

const SOURCE_ITEMS: [string, ReactNode][] = [
  ["", "All sources"],
  ["telegram", sourceLabel("telegram", "Telegram")],
  ["twitter", sourceLabel("twitter", "X")],
];

/** Tips: tipster picks from Telegram / X, tracked against results. Stats framing only. */
export function TipsPage() {
  setTitle("Cricket tipster tips: tracked picks and records");
  const [q, setQ] = useQ();
  const tipster = q.t || "";
  const status = q.s || "";
  const source = q.src || "";
  const feed = useQuery({
    queryKey: ["tips", tipster, status, source],
    queryFn: () => loadTips({ tipster: tipster || undefined, status: status || undefined, source: source || undefined }),
    refetchInterval: 60_000,
  });

  useEffect(() => { track("tips_view"); }, []);

  const tips = feed.data?.tips || [];
  const tipsters = feed.data?.tipsters || [];
  const filteredTipsters = useMemo(() => tipsters, [tipsters]);

  return (
    <div className="flex flex-col gap-section">
      <TabTitle>Tips</TabTitle>
      <p className="text-callout text-muted-foreground">Tipster picks tracked against match results. Past data, not advice.</p>

      {filteredTipsters.length > 0 && (
        <section aria-label="Tipsters" className="flex gap-tight overflow-x-auto pb-hair">
          <TipsterChip
            a={{ tipster_key: "", tipster_name: "All", won: 0, lost: 0, push: 0, void: 0, settled: 0, pnl_u: 0 }}
            selected={!tipster}
            onSelect={() => { track("tips_filter", { tipster: "" }); setQ({ t: "" }); }}
          />
          {filteredTipsters.map((a) => (
            <TipsterChip
              key={a.tipster_key}
              a={a}
              selected={tipster === a.tipster_key}
              onSelect={() => { track("tips_filter", { tipster: a.tipster_key }); setQ({ t: a.tipster_key }); }}
            />
          ))}
        </section>
      )}

      <div className="flex flex-col gap-snug">
        <PillGroup layoutId="tips-status" label="Status" value={status} onChange={(v) => { track("tips_filter", { status: v }); setQ({ s: v }); }} items={STATUS_ITEMS} />
        <PillGroup layoutId="tips-source" label="Source" value={source} onChange={(v) => { track("tips_filter", { source: v }); setQ({ src: v }); }} items={SOURCE_ITEMS} />
      </div>

      {feed.isLoading ? <PageSkeleton /> : null}
      {feed.isError || feed.data?.error ? (
        <EmptyState icon={<LightBulbIcon />} title="Tips feed unavailable" body="The tipster feed could not be loaded. Try again shortly." />
      ) : null}
      {!feed.isLoading && !feed.data?.error && tips.length === 0 ? (
        <EmptyState icon={<LightBulbIcon />} title="No tips yet" body="Tipster picks appear here once channels are configured and the poller has run." />
      ) : null}
      {tips.length > 0 ? (
        <section aria-label="Tips feed" className="flex flex-col">
          {tips.map((tip) => (
            <TipCard key={tip.id} tip={tip} onOpen={() => track("tips_open", { id: tip.id, tipster: tip.tipster_key })} />
          ))}
        </section>
      ) : null}
    </div>
  );
}
