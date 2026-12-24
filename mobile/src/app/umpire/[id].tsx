/* eslint-disable @typescript-eslint/no-explicit-any */
import { useRefresh } from "@/ui/refresh";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { FORMATS } from "@cricket/engine/util.js";
import { reviewBreakdown, umpireSummary } from "@cricket/engine/umpires.js";
import { num, pc } from "@site/lib/format";
import { useStore } from "@/lib/use-store";
import { ChoiceChip, ChoiceRow } from "@/ui/chips";
import { DataTable, Metric } from "@/ui/data-table";
import { EmptyState } from "@/ui/empty-state";
import { useScreenInsets } from "@/ui/insets";
import { Appear, Working } from "@/ui/motion";
import { PageHeader } from "@/ui/page-header";
import { PageAtmosphere } from "@/ui/page-atmosphere";
import { Text } from "@/ui/text";
import { color, rhythm, space, type } from "@/ui/tokens";

/** Umpire page twin of `/umpire/:id`: format chips, on-field rates, DRS table with honest empties. */
export default function UmpirePage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const idx = Number(Array.isArray(id) ? id[0] : id);
  const inset = useScreenInsets(false);
  const refresh = useRefresh();
  const stats = useStore();
  const store: any = stats.data?.store;
  const U = store?.index?.umpires;
  const name = U?.nm?.[idx];
  const indexed = !!store && Number.isInteger(idx) && idx >= 0 && !!name;
  const fmtOpts = useMemo(() => {
    if (!indexed) return [] as number[];
    const fm = U.fm[idx] || 0;
    return FORMATS.map((_, i) => i).filter((i) => (fm >> i) & 1);
  }, [indexed, U, idx]);
  const [fmt, setFmt] = useState<number | null>(null);
  const [rows, setRows] = useState<{ stand: any[]; rev: any[] } | null>(null);

  useEffect(() => {
    if (!indexed) return;
    setFmt((cur) => (cur != null && fmtOpts.includes(cur) ? cur : (fmtOpts[0] ?? null)));
  }, [indexed, fmtOpts]);

  useEffect(() => {
    if (!indexed || !store) return;
    let alive = true;
    store.ready.then(() => store.umpireRows(idx)).then((r: any) => { if (alive) setRows(r); });
    return () => { alive = false; };
  }, [indexed, idx, store]);

  if (!store) {
    return (
      <PageAtmosphere style={{ paddingTop: inset.top }}>
        <PageHeader title="Umpire" />
        <Working label="Loading…" fill />
      </PageAtmosphere>
    );
  }
  if (!store.index.um) {
    return (
      <PageAtmosphere style={{ paddingTop: inset.top }}>
        <PageHeader title="Umpire" />
        <EmptyState title="Umpire stats not in this build" body="Rebuild site data to include Base officials." />
      </PageAtmosphere>
    );
  }
  if (!indexed) {
    return (
      <PageAtmosphere style={{ paddingTop: inset.top }}>
        <PageHeader title="Umpire" />
        <EmptyState title="Umpire not found" body="This umpire index is not in the directory." />
      </PageAtmosphere>
    );
  }

  const summary = rows ? umpireSummary(rows, fmt) : null;
  const reviews = summary ? reviewBreakdown(summary) : [];

  return (
    <PageAtmosphere style={{ paddingTop: inset.top, flex: 1 }}>
      <PageHeader title={name} />
      <ScrollView refreshControl={refresh} contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: inset.bottom + space.stack, gap: rhythm.between }}>
        {fmtOpts.length > 1 ? (
          <ChoiceRow>
            {fmtOpts.map((i) => (
              <ChoiceChip key={i} label={FORMATS[i]} on={fmt === i} onPress={() => setFmt(i)} />
            ))}
          </ChoiceRow>
        ) : fmtOpts.length === 1 ? (
          <Text style={{ ...type.callout, color: color["muted-foreground"] }}>{FORMATS[fmtOpts[0]]}</Text>
        ) : null}
        {!rows ? (
          <Working label="Loading stands…" />
        ) : !summary || (summary.matches === 0 && summary.reviews_n === 0) ? (
          <EmptyState title="No Base officials for this filter" body="Provisional matches stay empty — never a fake 0%." />
        ) : (
          <Appear key={String(fmt)} style={{ gap: rhythm.between }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: space.stack }}>
              <Metric cols={2} k="Matches" sub="on-field">{num(summary.matches)}</Metric>
              <Metric cols={2} k="LBW share" sub={summary.wickets ? `${summary.lbw}/${summary.wickets}` : undefined}>
                {summary.lbwShare == null ? "–" : pc(summary.lbwShare)}
              </Metric>
              <Metric cols={2} k="Wides/100">{summary.widesPer100 == null ? "–" : num(summary.widesPer100)}</Metric>
              <Metric cols={2} k="NB/1000">{summary.noballsPer1000 == null ? "–" : num(summary.noballsPer1000)}</Metric>
            </View>
            {summary.reviews_n === 0 ? (
              <EmptyState title="No DRS sample in this format" body="Reviews only appear in T20, ODI and Test Base files." />
            ) : (
              <View style={{ gap: space.snug }}>
                <Text style={{ ...type.footnote, color: color["muted-foreground"] }}>
                  {summary.reviews_n} review{summary.reviews_n === 1 ? "" : "s"} · umpire&apos;s call known on {summary.umpires_call_known}
                </Text>
                <DataTable
                  columns={["Decision", "Count", "Share"]}
                  rows={reviews.map((r) => [r.label, String(r.n), r.rate == null ? "–" : pc(r.rate)])}
                />
              </View>
            )}
          </Appear>
        )}
      </ScrollView>
    </PageAtmosphere>
  );
}
