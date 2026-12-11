/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Fixture Preview (Crex-style prep): venue/meta, team form + last games, source H2H,
 * tabbed squads with faces, press cards with thumbnails. No tipster analysis.
 */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowTopRightOnSquareIcon } from "@heroicons/react/24/outline";
import { FORMATS } from "@cricket/engine/util.js";
import { namesMatch, teamKey } from "@cricket/engine/live.js";
import { matchSquads } from "@cricket/engine/preview.js";
import { teamForm } from "@cricket/engine/form.js";
import { useData } from "@/lib/data";
import { shortDate } from "@/lib/format";
import { track } from "@/lib/analytics";
import { Badge } from "@/components/ui/badge";
import { TeamBadge, PlayerFace } from "./badges";
import { FormChips, FormGames } from "./recent-form";
import { PillGroup } from "./pill-group";
import { RowsSkeleton } from "./skeletons";
import { EmptyState } from "./empty-state";
import { Muted } from "./page";

function newsWhen(raw: string) {
  const iso = /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : "";
  if (iso) return shortDate(iso);
  const t = Date.parse(raw);
  if (!Number.isFinite(t)) return raw;
  return shortDate(new Date(t).toISOString().slice(0, 10));
}

const SOFT: Record<string, string> = {
  out: "Out",
  injured: "Injured",
  doubtful: "Doubtful",
  rested: "Rested",
  returns: "Returns",
  named: "Named",
};
const KIND_LABEL: Record<string, string> = {
  availability: "Availability",
  squad: "Squad",
  preview: "Preview",
};
const ROLE_LABEL: Record<string, string> = {
  bat: "Batter",
  bowl: "Bowler",
  ar: "All Rounder",
  wk: "WK",
};

function findPlayerIdx(store: any, name: string): number | null {
  if (!name || !store?.P?.nm) return null;
  const n = store.P.nm.length;
  for (let i = 0; i < n; i++) {
    const label = typeof store.playerName === "function" ? store.playerName(i) : store.P.nm[i];
    if (namesMatch(label, name) || namesMatch(store.P.nm[i], name)) return i;
  }
  return null;
}

function SheetH2h({ rows, aName, bName }: { rows: any[]; aName: string; bName: string }) {
  const a = rows.find((r) => r.key === teamKey(aName) || teamKey(r.team) === teamKey(aName));
  const b = rows.find((r) => r.key === teamKey(bName) || teamKey(r.team) === teamKey(bName));
  if (!a && !b) return null;
  const aw = a?.wins ?? 0, bw = b?.wins ?? 0;
  return (
    <div className="flex items-center justify-center gap-stack rounded-xl bg-card px-inset py-stack ring-1 ring-inset ring-hairline" aria-label="Head to head">
      <div className="flex min-w-0 flex-1 flex-col items-end gap-tight text-right">
        <TeamBadge name={aName} size="sm" />
        <span className="truncate text-callout font-medium">{aName}</span>
      </div>
      <div className="shrink-0 text-center">
        <div className="font-condensed text-title tabular-nums text-foreground">{aw} – {bw}</div>
        <div className="text-footnote text-muted-foreground">Last meetings</div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-tight">
        <TeamBadge name={bName} size="sm" />
        <span className="truncate text-callout font-medium">{bName}</span>
      </div>
    </div>
  );
}

function SquadList({ live, store }: { live?: any; store: any }) {
  const fromSource = live?.players?.length ? live : null;
  const confirmed = fromSource?.kind === "confirmed" ? fromSource.players : null;
  const named = !confirmed && fromSource?.kind === "named" ? fromSource.players : null;
  const rows = confirmed || named || [];
  if (!rows.length) {
    return <Muted className="text-callout">XI not announced yet — and no named match squad from the live source.</Muted>;
  }
  return (
    <>
      <ol className="divide-y divide-hairline rounded-xl bg-card ring-1 ring-inset ring-hairline">
        {rows.map((p: any, i: number) => {
          const idx = findPlayerIdx(store, p.name);
          return (
            <li key={`${p.id || p.name}-${i}`} className="flex min-w-0 items-center gap-snug px-inset py-snug">
              <span className="w-5 shrink-0 text-footnote tabular-nums text-muted-foreground">{i + 1}</span>
              <PlayerFace idx={idx} size="sm" />
              <span className="min-w-0 flex-1 truncate text-body font-medium">{p.name || "–"}</span>
              {p.role && <span className="shrink-0 text-footnote text-muted-foreground">{ROLE_LABEL[p.role] || p.role}</span>}
            </li>
          );
        })}
      </ol>
      {named && (
        <p className="text-footnote text-muted-foreground">Announced match squad — not the final XI until confirmed. Does not dim props.</p>
      )}
    </>
  );
}

/** Body of the fixture Preview tab. */
export function MatchPreview({
  fx, teams, fmt, match,
}: {
  fx: any;
  teams: [string, number][];
  fmt: string;
  match: any;
}) {
  const { store } = useData();
  const fmtIdx = FORMATS.indexOf(fmt);
  const known = teams.filter(([, i]) => i >= 0) as [string, number][];
  const liveSquads = useMemo(() => (match?.squads?.length ? match.squads : matchSquads(match)), [match]);
  const sheetForm = match?.sheetForm || [];
  const sheetH2h = match?.sheetH2h || [];
  const [squadSide, setSquadSide] = useState(() => known[0]?.[0] || "");
  const [pressKind, setPressKind] = useState("all");

  const news = useQuery({
    queryKey: ["fx-match-news", fx?.a, fx?.b, fx?.series],
    enabled: !!(fx?.a || fx?.b),
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const q = new URLSearchParams({ a: fx.a || "", b: fx.b || "" });
      if (fx.series) q.set("series", fx.series);
      const r = await fetch(`/api/match-news?${q}`);
      if (!r.ok) throw new Error(`news ${r.status}`);
      return r.json();
    },
  });

  const forms = useMemo(
    () => known.map(([name, i]) => {
      const sheet = sheetForm.find((s: any) => s.key === teamKey(name) || teamKey(s.team) === teamKey(name));
      const games = teamForm(store, i, fmtIdx, 5);
      return {
        name,
        idx: i,
        results: sheet?.results?.length ? sheet.results : games.map((g: any) => g.result),
        games,
      };
    }),
    [store, known, fmtIdx, sheetForm],
  );

  const offline = news.data?.error === "news search is off";
  const byKind = news.data?.byKind || { squad: [], availability: [], preview: [] };
  const allItems = news.data?.items || [];
  const kindTabs = useMemo(() => {
    const tabs: [string, string][] = [["all", "All"]];
    for (const k of ["availability", "squad", "preview"] as const) {
      if ((byKind[k] || []).length) tabs.push([k, KIND_LABEL[k]]);
    }
    return tabs;
  }, [byKind]);
  const pressItems = useMemo(() => {
    const src = pressKind === "all" ? allItems : (byKind[pressKind] || []);
    return src.slice(0, 8);
  }, [allItems, byKind, pressKind]);

  const activeSquadName = known.some(([n]) => n === squadSide) ? squadSide : (known[0]?.[0] || "");
  const activeSquad = liveSquads.find((s: any) => s.key === teamKey(activeSquadName) || teamKey(s.team) === teamKey(activeSquadName));
  const squadKind = activeSquad?.kind;
  const squadCount = activeSquad?.players?.length || 0;
  const squadBadge = squadKind === "confirmed"
    ? "Confirmed XI"
    : squadCount ? `Squad · ${squadCount}` : "Not listed yet";

  const metaBits = [
    fx?.venue,
    match?.broadcast,
    match?.weather?.summary && match?.weather?.temp
      ? `${match.weather.temp} · ${match.weather.summary}`
      : match?.weather?.summary || match?.weather?.temp || "",
  ].filter(Boolean);

  return (
    <div className="flex min-w-0 flex-col gap-section" aria-label="Match preview">
      {!!metaBits.length && (
        <p className="text-footnote text-muted-foreground">{metaBits.join(" · ")}</p>
      )}

      {forms.some((f) => f.results.length || f.games.length) && (
        <section className="flex flex-col gap-snug">
          <h2 className="text-body font-semibold">Team form</h2>
          <div className="flex flex-col gap-stack lg:grid lg:grid-cols-2 lg:gap-gutter">
            {forms.map(({ name, idx, results, games }) => (
              <div key={idx} className="min-w-0">
                <div className="flex items-center gap-snug rounded-xl bg-card px-inset py-snug ring-1 ring-inset ring-hairline">
                  <TeamBadge name={name} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-callout font-medium">{name}</span>
                  {results.length ? <FormChips results={results} /> : <span className="text-callout text-muted-foreground">No {fmt} results</span>}
                </div>
                {!!games.length && (
                  <FormGames games={games} store={store} className="mt-snug overflow-hidden rounded-xl bg-card ring-1 ring-inset ring-hairline" />
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {known.length === 2 && !!sheetH2h.length && (
        <section className="flex flex-col gap-snug">
          <h2 className="text-body font-semibold">Head to head</h2>
          <SheetH2h rows={sheetH2h} aName={known[0][0]} bName={known[1][0]} />
        </section>
      )}

      {known.length > 0 && (
        <section className="flex flex-col gap-snug">
          <div className="flex min-w-0 items-center gap-snug">
            <h2 className="min-w-0 flex-1 text-body font-semibold">Squads</h2>
            <Badge variant="outline" className="shrink-0 px-snug py-hair text-caption font-medium">{squadBadge}</Badge>
          </div>
          {known.length > 1 && (
            <PillGroup
              chips
              layoutId="fx-preview-squad"
              label="Squad side"
              value={activeSquadName}
              onChange={setSquadSide}
              items={known.map(([name]) => [name, name] as [string, string])}
            />
          )}
          <SquadList live={activeSquad} store={store} />
        </section>
      )}

      <section className="flex flex-col gap-snug" aria-label="Press">
        <h2 className="text-body font-semibold">Press</h2>
        <p className="text-footnote text-muted-foreground">Headlines and soft tags — not verified availability.</p>
        {news.isLoading ? <RowsSkeleton /> : offline ? (
          <EmptyState compact title="News search is off" body="Set NEWS_SEARCH_URL and/or NEWS_RSS_URL on the server." />
        ) : !allItems.length ? (
          <EmptyState compact title="No recent hits" body="Nothing matched these sides in the latest search window." />
        ) : (
          <>
            {kindTabs.length > 1 && (
              <PillGroup
                chips
                layoutId="fx-preview-press"
                label="Press kind"
                value={kindTabs.some(([k]) => k === pressKind) ? pressKind : "all"}
                onChange={setPressKind}
                items={kindTabs}
              />
            )}
            <ul className="flex flex-col gap-snug">
              {pressItems.map((it: any) => (
                <li key={it.url}>
                  <a
                    href={it.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => track("preview_news_click", { kind: it.kind || "", softTag: it.softTag || "" })}
                    className="flex min-w-0 items-stretch gap-snug overflow-hidden rounded-xl bg-card ring-1 ring-inset ring-hairline outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {it.image ? (
                      <img
                        src={it.image}
                        alt=""
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="h-20 w-24 shrink-0 object-cover bg-muted"
                        onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
                      />
                    ) : null}
                    <div className="flex min-w-0 flex-1 items-start gap-snug px-inset py-snug">
                      <div className="min-w-0 flex-1">
                        <div className="text-callout font-medium text-foreground">{it.title}</div>
                        {it.published && <div className="text-footnote text-muted-foreground">{newsWhen(it.published)}</div>}
                      </div>
                      {it.softTag && SOFT[it.softTag] && (
                        <Badge variant="outline" className="shrink-0 px-snug py-hair text-caption font-medium text-amber border-amber/40">{SOFT[it.softTag]}</Badge>
                      )}
                      <ArrowTopRightOnSquareIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                    </div>
                  </a>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
