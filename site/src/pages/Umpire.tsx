/* eslint-disable @typescript-eslint/no-explicit-any */
import { ChipRow, FilterBar } from "@/components/app/filter-bar";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { FORMATS } from "@cricket/engine/util.js";
import { reviewBreakdown, umpireSummary } from "@cricket/engine/umpires.js";
import { useData } from "@/lib/data";
import { num, pc } from "@/lib/format";
import { setTitle } from "@/lib/title";
import { Crumbs, DataTable, Muted, PageTitle, StatGridCards, StatTile } from "@/components/app/page";
import { EmptyState } from "@/components/app/empty-state";
import { PillGroup } from "@/components/app/pill-group";
import { useQ } from "@/components/app/forms";
import { ListSkeleton } from "@/components/app/skeletons";

/** Umpire research: format filter, on-field rates, DRS table with honest empties when no sample. */
export function UmpirePage() {
  const { id } = useParams();
  const idx = Number(id);
  const { store } = useData();
  const [q, setQ] = useQ();
  const U = store.index.umpires;
  const name = U?.nm?.[idx];
  const indexed = Number.isInteger(idx) && idx >= 0 && !!name;
  const fmtOpts = useMemo(() => {
    if (!indexed) return [] as number[];
    const fm = U.fm[idx] || 0;
    return FORMATS.map((_, i) => i).filter((i) => (fm >> i) & 1);
  }, [indexed, U, idx]);
  const fmt = q.fmt !== undefined && q.fmt !== "" && Number.isFinite(Number(q.fmt)) ? Number(q.fmt) : (fmtOpts[0] ?? null);
  const [rows, setRows] = useState<{ stand: any[]; rev: any[] } | null>(null);

  useEffect(() => {
    if (!indexed) return;
    setTitle(`${name} umpire stats`);
    let alive = true;
    store.ready.then(() => store.umpireRows(idx)).then((r: { stand: any[]; rev: any[] }) => { if (alive) setRows(r); });
    return () => { alive = false; };
  }, [indexed, idx, name, store]);

  if (!store.index.um) {
    return <EmptyState title="Umpire stats not in this build" body="Rebuild the site data to include Base officials and reviews." />;
  }
  if (!indexed) {
    return <EmptyState title="Umpire not found" body="This umpire index is not in the directory." />;
  }

  const summary = rows ? umpireSummary(rows, fmt) : null;
  const reviews = summary ? reviewBreakdown(summary) : [];
  const fmtItems: [string, string][] = fmtOpts.map((i) => [String(i), FORMATS[i]]);

  return (
    <div className="flex flex-col gap-stack">
      <Crumbs items={[["Home", "/"], ["Umpires", "/umpires"], [name]]} />
      <PageTitle sub={summary ? `${summary.matches} on-field match${summary.matches === 1 ? "" : "es"}` : "Loading…"}>
        {name}
      </PageTitle>
      {fmtItems.length > 1 ? (
        <FilterBar><ChipRow><PillGroup chips layoutId="ump-fmt" label="Format" value={fmt == null ? "" : String(fmt)} onChange={(k) => setQ({ fmt: k })} items={fmtItems} /></ChipRow></FilterBar>
      ) : fmtItems.length === 1 ? (
        <Muted>{FORMATS[fmtOpts[0]]}</Muted>
      ) : null}
      {!rows ? <ListSkeleton rows={4} /> : !summary || summary.matches === 0 && summary.reviews_n === 0 ? (
        <EmptyState compact title="No Base officials for this filter" body="Provisional matches and formats without a named umpire stay empty — never a fake 0%." />
      ) : (
        <>
          <StatGridCards>
            <StatTile k="Matches" v={num(summary.matches)} s="on-field" />
            <StatTile k="LBW share" v={summary.lbwShare == null ? "–" : pc(summary.lbwShare)} s={summary.wickets ? `${summary.lbw} of ${summary.wickets} wkts` : "no wickets"} />
            <StatTile k="Wides / 100" v={summary.widesPer100 == null ? "–" : num(summary.widesPer100)} s={summary.balls ? `${summary.wides} in ${summary.balls} balls` : "no balls"} />
            <StatTile k="Noballs / 1000" v={summary.noballsPer1000 == null ? "–" : num(summary.noballsPer1000)} s={summary.balls ? `${summary.noballs} in ${summary.balls} balls` : "no balls"} />
          </StatGridCards>
          {summary.reviews_n === 0 ? (
            <EmptyState
              compact
              title="No DRS sample in this format"
              body="Reviews only appear in T20, ODI and Test Base files. Formats without reviews hide rates instead of showing 0%."
            />
          ) : (
            <div className="flex flex-col gap-snug">
              <Muted>{summary.reviews_n} review{summary.reviews_n === 1 ? "" : "s"} attributed to this umpire · umpire&apos;s call known on {summary.umpires_call_known}</Muted>
              <DataTable
                columns={["Decision", "Count", "Share"]}
                rows={reviews.map((r) => [r.label, String(r.n), r.rate == null ? "–" : pc(r.rate)])}
              />
              {summary.umpiresCallRate != null ? (
                <StatTile k="Umpire's call" v={pc(summary.umpiresCallRate)} s={`${summary.umpires_call} of ${summary.umpires_call_known} known`} />
              ) : null}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Compact summary strip for the design-system catalogue (same StatTiles as the product page). */
export function UmpireSummaryStrip({ summary }: { summary: ReturnType<typeof umpireSummary> }) {
  return (
    <StatGridCards>
      <StatTile k="Matches" v={num(summary.matches)} s="on-field" />
      <StatTile k="LBW share" v={summary.lbwShare == null ? "–" : pc(summary.lbwShare)} s="of bowler wickets" />
      <StatTile k="Wides / 100" v={summary.widesPer100 == null ? "–" : num(summary.widesPer100)} s="legal balls" />
      <StatTile k="Reviews" v={summary.reviews_n ? String(summary.reviews_n) : "–"} s={summary.reviews_n ? "DRS sample" : "no sample"} />
    </StatGridCards>
  );
}
