/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Fixture Preview: raw prep — match named squad / confirmed XI from the live card,
 * free news/search links for tournament squad + availability + match previews,
 * head-to-head numbers. No tipster analysis; no last-season XI as “availability”.
 */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowTopRightOnSquareIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { FORMATS } from "@cricket/engine/util.js";
import { teamKey } from "@cricket/engine/live.js";
import { headToHead, matchSquads } from "@cricket/engine/preview.js";
import { teamForm } from "@cricket/engine/form.js";
import { useData } from "@/lib/data";
import { shortDate } from "@/lib/format";
import { track } from "@/lib/analytics";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { TeamBadge } from "./badges";
import { FormChips } from "./recent-form";
import { RowsSkeleton } from "./skeletons";
import { EmptyNote, Muted } from "./page";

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
const KIND_TITLE: Record<string, string> = {
  squad: "Squad mentions",
  availability: "Availability mentions",
  preview: "Match preview links",
};

function Jump({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={() => { track("preview_jump", { to: label }); onClick(); }}
      className="inline-flex items-center gap-hair rounded-full bg-secondary px-snug py-tight text-callout font-medium text-foreground outline-none transition-opacity active:opacity-70 focus-visible:ring-2 focus-visible:ring-ring"
    >
      {label}<ChevronRightIcon className="size-3.5 opacity-60" aria-hidden />
    </button>
  );
}

const ROLE_LABEL: Record<string, string> = { bat: "Bat", bowl: "Bowl", ar: "AR" };

function SquadBlock({ side, live }: { side: { name: string; idx: number }; live?: any }) {
  const fromSource = live?.players?.length ? live : null;
  const confirmed = fromSource?.kind === "confirmed" ? fromSource.players : null;
  const named = !confirmed && fromSource?.kind === "named" ? fromSource.players : null;
  const rows = confirmed || named || [];
  const badge = confirmed
    ? { text: "Confirmed XI", className: "text-primary border-primary/30" }
    : named
      ? { text: "Named squad", className: "text-foreground border-hairline" }
      : { text: "Not listed yet", className: "text-muted-foreground" };
  return (
    <section className="flex min-w-0 flex-col gap-snug" aria-label={`${side.name} match sheet`}>
      <div className="flex min-w-0 items-center gap-snug">
        <TeamBadge name={side.name} size="sm" />
        <h3 className="min-w-0 flex-1 truncate text-callout font-medium">{side.name}</h3>
        <Badge variant="outline" className={cn("shrink-0 px-snug py-hair text-caption font-medium", badge.className)}>{badge.text}</Badge>
      </div>
      {!rows.length ? (
        <Muted className="text-callout">XI not announced yet — and no named match squad from the live source.</Muted>
      ) : (
        <ol className="divide-y divide-hairline rounded-xl bg-card ring-1 ring-inset ring-hairline">
          {rows.map((p: any, i: number) => (
            <li key={`${p.id || p.name}-${i}`} className="flex min-w-0 items-center gap-snug px-inset py-snug">
              <span className="w-5 shrink-0 text-footnote tabular-nums text-muted-foreground">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-body font-medium">{p.name || "–"}</span>
              {p.role && <span className="shrink-0 text-footnote text-muted-foreground">{ROLE_LABEL[p.role] || p.role}</span>}
            </li>
          ))}
        </ol>
      )}
      {named && (
        <p className="text-footnote text-muted-foreground">Announced match squad from the source — not the final XI until confirmed. Named squad does not dim props.</p>
      )}
    </section>
  );
}

function NewsStrip({ kind, items, offline }: { kind: string; items: any[]; offline?: boolean }) {
  const title = KIND_TITLE[kind] || kind;
  return (
    <section className="flex flex-col gap-snug" aria-label={title}>
      <h2 className="text-body font-semibold">{title}</h2>
      <p className="text-footnote text-muted-foreground">
        Press mentions with links — not verified availability. You do the read.
      </p>
      {offline ? (
        <EmptyNote title="News search is off">Set NEWS_SEARCH_URL and/or NEWS_RSS_URL (optional SEARCH_API_KEY) on the server.</EmptyNote>
      ) : !items.length ? (
        <EmptyNote title="No recent hits">Nothing matched these sides in the latest search window.</EmptyNote>
      ) : (
        <ul className="divide-y divide-hairline rounded-xl bg-card ring-1 ring-inset ring-hairline">
          {items.map((it) => (
            <li key={it.url}>
              <a
                href={it.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => track("preview_news_click", { kind, softTag: it.softTag || "" })}
                className="flex min-w-0 items-start gap-snug px-inset py-snug outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-callout font-medium text-foreground">{it.title}</div>
                  {it.published && <div className="text-footnote text-muted-foreground">{newsWhen(it.published)}</div>}
                </div>
                {it.softTag && SOFT[it.softTag] && (
                  <Badge variant="outline" className="shrink-0 px-snug py-hair text-caption font-medium text-amber border-amber/40">{SOFT[it.softTag]}</Badge>
                )}
                <ArrowTopRightOnSquareIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function H2H({ store, a, b, fmt }: { store: any; a: number; b: number; fmt: number }) {
  const games = useMemo(() => headToHead(store, a, b, fmt, 6), [store, a, b, fmt]);
  if (!games.length) return <EmptyNote title="No head-to-head">No decided meetings in this format in the data yet.</EmptyNote>;
  return (
    <ul className="divide-y divide-hairline rounded-xl bg-card ring-1 ring-inset ring-hairline" aria-label="Head to head">
      {[...games].reverse().map((g) => (
        <li key={g.m} className="flex items-center gap-snug px-inset py-snug">
          <span className={cn(
            "grid size-7 shrink-0 place-items-center rounded-md text-footnote font-bold",
            g.resultA === "W" ? "bg-[#2fa84f] text-white" : g.resultA === "L" ? "bg-[#e5484d] text-white" : "bg-[#8e8e93] text-white",
          )}>{g.resultA}</span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-callout font-medium">{shortDate(g.date)}{g.event != null && store.events[g.event] ? ` · ${store.events[g.event]}` : ""}</div>
            <div className="truncate text-footnote text-muted-foreground">{g.venue != null && store.venues[g.venue] ? store.venues[g.venue] : ""}</div>
          </div>
          <div className="shrink-0 text-right text-footnote tabular-nums text-muted-foreground">
            <div className="font-medium text-foreground">{g.aScore ?? "–"}</div>
            <div>{g.bScore ?? "–"}</div>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Body of the fixture Preview tab. */
export function MatchPreview({
  fx, teams, fmt, match, hasProps, hasFancy, hasGround, onTab,
}: {
  fx: any;
  teams: [string, number][];
  fmt: string;
  match: any;
  hasProps: boolean;
  hasFancy: boolean;
  hasGround: boolean;
  onTab: (t: string) => void;
}) {
  const { store } = useData();
  const fmtIdx = FORMATS.indexOf(fmt);
  const known = teams.filter(([, i]) => i >= 0) as [string, number][];
  const liveSquads = useMemo(() => (match?.squads?.length ? match.squads : matchSquads(match)), [match]);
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
    () => known.map(([name, i]) => ({ name, idx: i, games: teamForm(store, i, fmtIdx, 5) })),
    [store, known, fmtIdx],
  );
  const offline = news.data?.error === "news search is off";
  const byKind = news.data?.byKind || { squad: [], availability: [], preview: [] };

  return (
    <div className="flex min-w-0 flex-col gap-section" aria-label="Match preview">
      <p className="text-callout text-muted-foreground">
        Raw prep: match sheet from the live source, press links for tournament squad and availability, matchup numbers. Analysis is yours.
      </p>

      <div className="flex flex-wrap gap-tight">
        {hasProps && <Jump label="Props" onClick={() => onTab("props")} />}
        {hasFancy && <Jump label="Match Fancy" onClick={() => onTab("fancy")} />}
        {hasGround && <Jump label="Ground" onClick={() => onTab("ground")} />}
        <Jump label="Custom line" onClick={() => onTab("trends")} />
        <Jump label="Full form" onClick={() => onTab("form")} />
      </div>

      <section className="flex flex-col gap-stack">
        <h2 className="text-body font-semibold">Match sheet</h2>
        <p className="text-footnote text-muted-foreground">
          Named squad / playing XI only when the live source lists them for this fixture — not last season&apos;s XI counts.
        </p>
        <div className="flex flex-col gap-stack lg:grid lg:grid-cols-2 lg:gap-gutter">
          {known.map(([name, idx]) => {
            const k = teamKey(name);
            const liveHit = liveSquads.find((s: any) => s.key === k || teamKey(s.team) === k);
            return <SquadBlock key={idx} side={{ name, idx }} live={liveHit} />;
          })}
        </div>
      </section>

      {news.isLoading ? <RowsSkeleton /> : (
        <>
          <NewsStrip kind="availability" items={byKind.availability || []} offline={offline} />
          <NewsStrip kind="squad" items={byKind.squad || []} offline={offline} />
          <NewsStrip kind="preview" items={byKind.preview || []} offline={offline} />
        </>
      )}

      {known.length === 2 && (
        <section className="flex flex-col gap-snug">
          <h2 className="text-body font-semibold">Head to head <span className="font-normal text-muted-foreground">· {fmt}</span></h2>
          <p className="text-footnote text-muted-foreground">Numbers from our data, {known[0][0]}&apos;s view. Oldest meetings sit at the bottom.</p>
          <H2H store={store} a={known[0][1]} b={known[1][1]} fmt={fmtIdx} />
        </section>
      )}

      {forms.some((f) => f.games.length) && (
        <section className="flex flex-col gap-snug">
          <h2 className="text-body font-semibold">Recent form</h2>
          <p className="text-footnote text-muted-foreground">This format in our data — not availability.</p>
          <div className="flex flex-col gap-snug">
            {forms.filter((f) => f.games.length).map(({ name, idx, games }) => (
              <div key={idx} className="flex items-center gap-snug rounded-xl bg-card px-inset py-snug ring-1 ring-inset ring-hairline">
                <TeamBadge name={name} size="sm" />
                <span className="min-w-0 flex-1 truncate text-callout font-medium">{name}</span>
                <FormChips results={games.map((g: any) => g.result)} />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
