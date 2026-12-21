import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { BlogDataTable, BlogKeyPoints, BlogTipCallout } from "@/components/app/blog-editorial";
import { loadReport, type Report, type ReportPick } from "@/lib/tip-report-feed";
import { productHref } from "@/lib/blog-host";

const u = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(2)}u`;
const pct = (n: number | null) => (n == null ? "–" : `${(n * 100).toFixed(1)}%`);
const rec = (s: { won: number; lost: number; push: number }) => `${s.won}-${s.lost}${s.push ? `-${s.push}` : ""}`;
const when = (at: number) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const RESULT: Record<string, string> = { won: "Won", lost: "Lost", push: "Push" };
type ReportNewsItem = { title: string; url: string; snippet?: string; published?: string | null };

const newsFixture = (report?: Report) => {
  for (const pick of [...(report?.openPicks || []), ...(report?.picks || [])]) {
    const sides = /^(.+?)\s+v(?:s|\.)?\s+(.+)$/.exec(pick.match || "");
    if (sides && sides[1].trim().length >= 5 && sides[2].trim().length >= 5) return { a: sides[1].trim(), b: sides[2].trim() };
  }
  return null;
};

/** One relevant fixture at most; dated source links are shown only when they fall near this report window. */
export function useReportNews(report?: Report) {
  const fixture = newsFixture(report);
  return useQuery({
    queryKey: ["blog-report-news", fixture?.a, fixture?.b, report?.key],
    enabled: !!report && !!fixture && Date.parse(report.to) >= Date.now() - 7 * 86_400_000,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const q = new URLSearchParams({ a: fixture!.a, b: fixture!.b, series: "Cricket" });
      const response = await fetch(`/api/match-news?${q}`);
      if (!response.ok) return [] as ReportNewsItem[];
      const body = await response.json() as { items?: ReportNewsItem[] };
      const from = Date.parse(report!.from) - 2 * 86_400_000;
      const to = Date.parse(report!.to) + 86_400_000;
      return (body.items || []).filter((item) => {
        const at = Date.parse(item.published || "");
        const words = `${item.title} ${item.snippet || ""}`.toLowerCase();
        return at >= from && at < to && [fixture!.a, fixture!.b].every((side) => words.includes(side.toLowerCase()));
      }).slice(0, 2);
    },
  });
}

/** The report for a window, refreshed every minute while the window is still running. */
export function useReport(kind: "week" | "month", key: string, live: boolean) {
  return useQuery({ queryKey: ["tip-report", kind, key], queryFn: () => loadReport(kind, key), refetchInterval: live ? 60_000 : false, staleTime: live ? 30_000 : 600_000 });
}

/** Shaped like the article's text and calls before its record table. */
export function ReportSkeleton() {
  return (
    <div data-skeleton="report" role="status" aria-label="Loading report" className="journal-prose journal-report-skeleton flex flex-col gap-stack">
      <Card aria-hidden className="journal-key-points gap-snug rounded-sm shadow-none">
        <Skeleton className="h-3 w-24" />
        {[0, 1, 2].map((n) => <Skeleton key={n} className="h-4 w-full" />)}
      </Card>
      <Skeleton aria-hidden className="h-6 w-1/2" />
      <div aria-hidden className="grid gap-tight"><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-11/12" /><Skeleton className="h-4 w-3/4" /></div>
      <Card aria-hidden className="journal-report-call gap-snug rounded-sm shadow-none"><Skeleton className="h-3 w-1/3" /><Skeleton className="h-5 w-3/4" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-2/3" /></Card>
      <div aria-hidden className="fj-table-wrap journal-skeleton-table">
        <div className="journal-skeleton-row journal-skeleton-head"><Skeleton className="h-3 w-28" /><Skeleton className="h-3 w-12" /><Skeleton className="h-3 w-12" /></div>
        {[0, 1, 2, 3].map((n) => <div key={n} className="journal-skeleton-row"><Skeleton className="h-3.5 w-28" /><Skeleton className="h-3.5 w-12" /><Skeleton className="h-3.5 w-12" /></div>)}
      </div>
    </div>
  );
}

const picksTable = (picks: ReportPick[]) => (
  <BlogDataTable head={["Posted", "Tipster", "Pick", "Price", "Result", "Units"]} right={[3, 5]}
    rows={picks.map((p) => [when(p.at), p.tipster, `${p.title}${p.match ? ` (${p.match})` : ""}`, p.odds ? p.odds.toFixed(2) : "–", RESULT[p.status] || p.status, p.units == null ? "–" : u(p.units)])} />
);

/** The article leads with the calls and their context; the complete counted record follows as an appendix. */
export function ReportBody({ report, news = [] }: { report: Report; news?: ReportNewsItem[] }) {
  const unit = report.kind === "week" ? "week" : "month";
  const empty = !report.totals.settled;
  const month = report.kind === "month";
  const hot = report.tipsters.filter((s) => ["hot", "turn"].includes(s.form.tone));
  const cold = report.tipsters.filter((s) => s.form.tone === "cold");
  const names = (list: typeof hot) => list.map((s) => `${s.name} (${s.form.label.toLowerCase()})`).join("; ");
  const featured = [report.picks[0], report.biggestHits[0], report.biggestMisses[0]]
    .filter((p): p is ReportPick => !!p)
    .filter((p, i, list) => list.findIndex((item) => item.id === p.id) === i)
    .sort((a, b) => b.at - a.at);
  const periods = report.timeline.filter((r) => !r.future && r.picks);
  const bestPeriod = [...periods].sort((a, b) => b.units - a.units)[0];
  const busiestMarket = report.markets[0];
  const matchGroups = report.openPicks.reduce((groups, pick) => {
    if (pick.match) groups.set(pick.match, [...(groups.get(pick.match) || []), pick]);
    return groups;
  }, new Map<string, ReportPick[]>());
  const focusMatch = [...matchGroups].sort((a, b) => b[1].length - a[1].length)[0];
  return (
    <div className="journal-prose">
      {report.keyPoints.length ? <BlogKeyPoints items={report.keyPoints} /> : null}
      <h2>The {unit} in context</h2>
      <p>{empty && report.openPicks.length ? `The first calls of ${report.label} are on the board, but none has a final result yet. This article follows those published selections as the matches unfold.` : report.paragraphs[0]}</p>
      {report.paragraphs[1] ? <p>{report.paragraphs[1]}</p> : null}
      {focusMatch ? <p>{focusMatch[1].length > 1 ? `Several calls centre on ${focusMatch[0]}: ${focusMatch[1].slice(0, 2).map((pick) => pick.title).join(" and ")}. Both remain open until a result is recorded.` : `One of the current calls is on ${focusMatch[0]}: ${focusMatch[1][0].title}. It remains open while the result is pending.`}</p> : null}
      {report.openPicks.length ? <section aria-labelledby="report-open-heading">
        <h2 id="report-open-heading">Tips still on the board</h2>
        <p>{report.openPicks.length === 1 ? "One published tip" : `${report.openPicks.length} published tips`} from this {unit} still await a result. These are the tipsters' calls, not a new recommendation from Fancy.cash.</p>
        {report.openPicks.slice(0, 4).map((pick) => <BlogTipCallout key={pick.id}
          meta={`Open · ${pick.tipster}${pick.match ? ` · ${pick.match}` : ""}`}
          title={pick.title}
          detail={`Posted ${when(pick.at)}${pick.odds ? ` at a listed decimal price of ${pick.odds.toFixed(2)}` : ""}. The outcome has not been graded.`}
          note={pick.note} />)}
        {report.openPicks.length > 4 ? <p>The latest four are shown here. <a href={productHref("/tips")}>See the full tipster feed</a>.</p> : null}
      </section> : null}
      {news.length ? <section aria-labelledby="report-news-heading">
        <h2 id="report-news-heading">Related coverage</h2>
        <p>These reports were published around this article's fixtures. They add background; the tip record is counted separately from the scorecards.</p>
        {news.map((item) => <p key={item.url}><a href={item.url} target="_blank" rel="noopener noreferrer">{item.title}</a>{item.snippet ? ` — ${item.snippet}` : ""}</p>)}
      </section> : null}
      {empty ? null : (
        <>
          <section aria-labelledby="report-calls-heading">
            <h2 id="report-calls-heading">The calls behind the record</h2>
            <p>The headline figures combine different players, matches and markets. These settled calls show how the record took shape; a listed price is the one captured with the original tip.</p>
            {featured.map((pick) => <BlogTipCallout key={pick.id}
              meta={`${RESULT[pick.status] || pick.status} · ${pick.tipster}${pick.match ? ` · ${pick.match}` : ""}`}
              title={pick.title}
              detail={`Posted ${when(pick.at)}${pick.odds ? ` at ${pick.odds.toFixed(2)}` : ""}. The settled return was ${pick.units == null ? "unavailable" : u(pick.units)} in flat units.`}
              note={pick.note} />)}
          </section>
          <section aria-labelledby="report-form-heading">
            <h2 id="report-form-heading">The tipsters' form</h2>
            <p>{hot.length ? `Finding a rhythm: ${names(hot)}.` : `Nobody closed the ${unit} on three straight wins.`} {cold.length ? `On a difficult run: ${names(cold)}.` : `Nobody closed the ${unit} on three straight losses.`}</p>
            {report.tipsters.slice(0, 3).map((s) => <p key={s.key}><strong>{s.name}.</strong> {s.story}{s.best ? ` One of the stronger calls was ${s.best.title}${s.best.match ? ` in ${s.best.match}` : ""}.` : ""}</p>)}
            {report.tipsters.length > 3 ? <p>The complete ranking, including every tracked tipster, is in the record book below.</p> : null}
          </section>
          <section aria-labelledby="report-timeline-heading">
            <h2 id="report-timeline-heading">How the {unit} moved</h2>
            <p>{bestPeriod ? `${bestPeriod.label} produced the strongest ${month ? "stretch" : "day"} at ${u(bestPeriod.units)} from ${bestPeriod.picks} settled ${bestPeriod.picks === 1 ? "tip" : "tips"}. ` : ""}{busiestMarket ? `The busiest market was ${busiestMarket.label}, with ${busiestMarket.settled} settled ${busiestMarket.settled === 1 ? "call" : "calls"}.` : ""}</p>
            <BlogDataTable head={[month ? "Week" : "Day", "Settled tips", "Units"]} right={[1, 2]} rows={report.timeline.filter((r) => !r.future).map((r) => [r.label, r.picks, r.picks ? u(r.units) : "–"])} />
          </section>
          <section aria-labelledby="report-record-heading">
            <h2 id="report-record-heading">The record book</h2>
            <p>The ranking counts settled tips only. Open calls above enter the record when graded; pushes do not count as wins or losses.</p>
            <BlogDataTable head={["#", "Tipster", "W-L", "Strike", "Units", ...(month ? ["Green weeks"] : []), "Form"]} right={[2, 3, 4, ...(month ? [5] : [])]}
              rows={report.tipsters.map((s) => [s.rank, s.name, rec(s), pct(s.strike), u(s.units), ...(month ? [s.activeWeeks ? `${s.profitableWeeks} of ${s.activeWeeks}` : "–"] : []), s.form.label])} />
            <details className="journal-report-appendix">
              <summary>Markets, prices and every settled tip</summary>
              <div><h3>Markets</h3><BlogDataTable head={["Market", "Tips", "W-L", "Strike", "Units"]} right={[1, 2, 3, 4]} rows={report.markets.map((r) => [r.label, r.settled, rec(r), pct(r.strike), u(r.units)])} /></div>
              <div><h3>Listed prices</h3><BlogDataTable head={["Price", "Tips", "W-L", "Strike", "Units"]} right={[1, 2, 3, 4]} rows={report.oddsBands.map((r) => [r.label, r.settled, rec(r), pct(r.strike), u(r.units)])} /></div>
              <div><h3>Every settled tip</h3>{picksTable(report.picks)}</div>
            </details>
          </section>
        </>
      )}
      <p className="text-footnote text-muted-foreground">Units are flat paper units: one unit on a back, the liability on a lay. Picks belong to the {unit} they were posted in and are graded from the finished scorecard, never from the tipster's own claim. Pushes and voids are neither a win nor a loss. A past record is no promise of the next one.</p>
    </div>
  );
}
