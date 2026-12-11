/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Fixture Preview (Crex-style prep): venue/meta, team form + last games, source H2H,
 * tabbed squads with faces, press cards with thumbnails. No tipster analysis.
 */
import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowTopRightOnSquareIcon, CalendarDaysIcon, CloudIcon, SunIcon, TvIcon } from "@heroicons/react/24/outline";
import { FORMATS } from "@cricket/engine/util.js";
import { namesMatch, teamKey } from "@cricket/engine/live.js";
import { matchSquads } from "@cricket/engine/preview.js";
import { teamForm } from "@cricket/engine/form.js";
import { useData } from "@/lib/data";
import { shortDate } from "@/lib/format";
import { Link } from "react-router-dom";
import { track } from "@/lib/analytics";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { TeamBadge, PlayerFace } from "./badges";
import { FormChips, FormGames } from "./recent-form";
import { formatKickoff, formatTemp, formatWind } from "@cricket/engine/units.js";
import { useLogoColor } from "@/lib/useLogoColor";
import { teamLogos } from "@/lib/assets";
import { colorDistance } from "@cricket/engine/logo-color.js";
import { teamColor, teamColors } from "@/lib/team-colors";
import { broadcastersFor } from "@cricket/engine/broadcasters.js";
import { useCountry } from "@/lib/useCountry";
import { useBroadcasterLogos } from "@/lib/useBroadcasterLogos";
import { BroadcasterBadge } from "./broadcaster-badge";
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
  // each side takes its crest colour (read from the logo), else its known club colour
  const { photos } = useData();
  const la = useLogoColor(teamLogos(photos, aName)[0] ?? undefined), lb = useLogoColor(teamLogos(photos, bName)[0] ?? undefined);
  const base = teamColor(aName) === teamColor(bName) ? teamColors(aName, bName) : [teamColor(aName), teamColor(bName)];
  let colours = [la || base[0], lb || base[1]];
  if (colorDistance(colours[0], colours[1]) < 70) colours = base; // two near-identical crest colours: fall back to the known club colours so the split still reads
  const aw = a?.wins ?? 0, bw = b?.wins ?? 0, tot = aw + bw;
  return (
    <div className="flex flex-col gap-snug" aria-label="Head to head">
      <div className="flex items-center gap-snug">
        <TeamBadge name={aName} size="sm" />
        <span className="min-w-0 flex-1 truncate text-callout font-label">{aName}</span>
        <span className="num-cond text-metric tabular-nums">{aw}</span>
        <span className="text-footnote text-muted-foreground">–</span>
        <span className="num-cond text-metric tabular-nums">{bw}</span>
        <span className="min-w-0 flex-1 truncate text-right text-callout font-label">{bName}</span>
        <TeamBadge name={bName} size="sm" />
      </div>
      {tot > 0 && (
        <div className="flex h-1.5 gap-hair overflow-hidden rounded-full bg-muted" role="img" aria-label={`${aName} ${aw} wins, ${bName} ${bw} wins`}>
          <span style={{ width: `${(aw / tot) * 100}%`, backgroundColor: colours[0] }} />
          <span style={{ width: `${(bw / tot) * 100}%`, backgroundColor: colours[1] }} />
        </div>
      )}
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
      <ol className="-mx-gutter lg:mx-0">
        {rows.map((p: any, i: number) => {
          const idx = findPlayerIdx(store, p.name);
          return (
            <li key={`${p.id || p.name}-${i}`} className="relative after:absolute after:bottom-0 after:left-[calc(var(--gutter)+3.5rem)] after:right-0 after:h-px after:bg-hairline last:after:hidden">
              {idx != null ? (
              <Item asChild size="sm" className="rounded-none border-0 px-gutter py-snug transition-colors active:bg-card lg:px-0">
                <Link to={`/player/${idx}`} aria-label={`${p.name} player page`}>
                <ItemMedia><PlayerFace idx={idx} size="md" /></ItemMedia>
                <ItemContent className="min-w-0 gap-hair">
                  <ItemTitle className="max-w-full"><span className="truncate">{p.name || "–"}</span></ItemTitle>
                  {p.role ? <ItemDescription className="truncate text-footnote">{ROLE_LABEL[p.role] || p.role}</ItemDescription> : null}
                </ItemContent>
                </Link>
              </Item>
              ) : (
              <Item size="sm" className="rounded-none border-0 px-gutter py-snug lg:px-0">
                <ItemMedia><PlayerFace idx={idx} size="md" /></ItemMedia>
                <ItemContent className="min-w-0 gap-hair">
                  <ItemTitle className="max-w-full"><span className="truncate">{p.name || "–"}</span></ItemTitle>
                  {p.role ? <ItemDescription className="truncate text-footnote">{ROLE_LABEL[p.role] || p.role}</ItemDescription> : null}
                </ItemContent>
              </Item>
              )}
            </li>
          );
        })}
      </ol>
      {named && <Muted className="text-footnote">Announced match squad, not the final XI until confirmed. Does not dim props.</Muted>}
    </>
  );
}

function Section({ title, aside, children, label }: { title: string; aside?: ReactNode; children: ReactNode; label?: string }) {
  return (
    <section className="flex min-w-0 flex-col gap-snug" aria-label={label || title}>
      <div className="flex min-w-0 items-center gap-snug">
        <h2 className="label-cap min-w-0 flex-1 text-footnote text-muted-foreground">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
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

  const country = useCountry();
  const logoRows = useBroadcasterLogos();
  const channels: any[] = useMemo(() => {
    const logo = new Map(logoRows.map((r) => [r.id, r.logo_url]));
    const extra = logoRows.map((r) => ({ id: r.id, name: r.name, aliases: [], regions: r.regions || [], url: r.site_url || "" }));
    return broadcastersFor(match?.broadcast, country, extra).map((b: any) => ({ ...b, logo: logo.get(b.id), url: b.url || logoRows.find((r) => r.id === b.id)?.site_url || "" })).filter((b: any) => /^https:\/\//.test(b.url));
  }, [match?.broadcast, country, logoRows]);
  const w = match?.weather;
  const temp = w?.temp ? formatTemp(w.temp, country) : "";
  const WeatherIcon = /rain|shower|storm|drizzle/i.test(w?.summary || "") ? CloudIcon : /cloud|overcast|fog|mist/i.test(w?.summary || "") ? CloudIcon : SunIcon;
  const weatherTip = [w?.summary, w?.wind ? `${formatWind(w.wind, country)} wind` : "", w?.rain ? `${w.rain} rain` : ""].filter(Boolean).join(" · ");
  const when = useMemo(() => formatKickoff(fx?.start), [fx?.start]);

  return (
    <div className="flex min-w-0 flex-col gap-section" aria-label="Match preview">
      {(!!when || !!channels.length || !!temp) && (
        <div className="-mx-gutter flex flex-col divide-y divide-hairline border-y border-hairline text-callout lg:mx-0" aria-label="Match info">
          {when && (
            <div className="flex items-center gap-snug px-gutter py-snug lg:px-0">
              <CalendarDaysIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1">{when}</span>
              {temp && (
                <span className="inline-flex shrink-0 items-center gap-hair text-callout tabular-nums text-muted-foreground" title={weatherTip} aria-label={`Weather ${temp}${weatherTip ? `, ${weatherTip}` : ""}`}>
                  <WeatherIcon className="size-4" aria-hidden />{temp}
                </span>
              )}
            </div>
          )}
          {!!channels.length && (
            <div className="flex min-w-0 flex-wrap items-center gap-x-gutter gap-y-hair px-gutter py-snug lg:px-0">
              <TvIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              {channels.map((c) => <BroadcasterBadge key={c.id} b={c} />)}
            </div>
          )}
        </div>
      )}

      {forms.some((f) => f.results.length || f.games.length) && (
        <Section title="Team form">
          <Accordion type="multiple" className="-mx-gutter border-y border-hairline lg:mx-0">
            {forms.map(({ name, idx, results, games }) => (
              <AccordionItem key={idx} value={String(idx)} className="border-hairline">
                <AccordionTrigger disabled={!games.length} className="min-h-row gap-snug rounded-none px-gutter py-snug hover:no-underline focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring lg:px-0 [&>svg]:motion-reduce:transition-none">
                  <span className="flex min-w-0 flex-1 items-center gap-snug">
                    <TeamBadge name={name} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-callout font-label">{name}</span>
                    {results.length ? <FormChips compact results={results} /> : <span className="text-callout text-muted-foreground">No {fmt} results</span>}
                  </span>
                </AccordionTrigger>
                <AccordionContent className="pb-0">
                  <FormGames games={games} store={store} />
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </Section>
      )}

      {known.length === 2 && !!sheetH2h.length && (
        <Section title="Head to head">
          <SheetH2h rows={sheetH2h} aName={known[0][0]} bName={known[1][0]} />
        </Section>
      )}

      {known.length > 0 && (
        <Section title="Squads" aside={<Badge variant="outline" className="shrink-0 text-caption">{squadBadge}</Badge>}>
          {known.length > 1 && (
            <PillGroup chips layoutId="fx-preview-squad" label="Squad side" value={activeSquadName} onChange={setSquadSide} items={known.map(([name]) => [name, name] as [string, string])} />
          )}
          <SquadList live={activeSquad} store={store} />
        </Section>
      )}

      <Section title="Press">
        <Muted className="text-footnote">Headlines and soft tags, not verified availability.</Muted>
        {news.isLoading ? <RowsSkeleton /> : offline ? (
          <EmptyState compact title="News search is off" body="Set NEWS_SEARCH_URL and/or NEWS_RSS_URL on the server." />
        ) : !allItems.length ? (
          <EmptyState compact title="No recent hits" body="Nothing matched these sides in the latest search window." />
        ) : (
          <>
            {kindTabs.length > 1 && (
              <PillGroup chips layoutId="fx-preview-press" label="Press kind" value={kindTabs.some(([k]) => k === pressKind) ? pressKind : "all"} onChange={setPressKind} items={kindTabs} />
            )}
            <ul className="-mx-gutter lg:mx-0">
              {pressItems.map((it: any) => (
                <li key={it.url} className="relative after:absolute after:bottom-0 after:left-gutter after:right-0 after:h-px after:bg-hairline last:after:hidden lg:after:left-0">
                  <Item asChild size="sm" className="rounded-none border-0 px-gutter py-snug transition-colors active:bg-card lg:px-0">
                    <a href={it.url} target="_blank" rel="noopener noreferrer" onClick={() => track("preview_news_click", { kind: it.kind || "", softTag: it.softTag || "" })}>
                      <ItemContent className="min-w-0 gap-hair">
                        <ItemTitle className="line-clamp-2 max-w-full">{it.title}</ItemTitle>
                        <ItemDescription className="flex items-center gap-tight text-footnote">
                          {it.published && <span>{newsWhen(it.published)}</span>}
                          {it.softTag && SOFT[it.softTag] && <Badge variant="outline" className="text-caption text-amber border-amber/40">{SOFT[it.softTag]}</Badge>}
                        </ItemDescription>
                      </ItemContent>
                      {it.image ? (
                        <ItemMedia variant="image" className="size-14 shrink-0 rounded-md">
                          <img src={it.image} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-full object-cover" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
                        </ItemMedia>
                      ) : <ArrowTopRightOnSquareIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
                    </a>
                  </Item>
                </li>
              ))}
            </ul>
          </>
        )}
      </Section>
    </div>
  );
}
