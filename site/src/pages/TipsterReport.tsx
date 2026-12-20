import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { BlogDataTable, BlogKeyPoints } from "@/components/app/blog-editorial";
import { loadReport, type Report, type ReportPick } from "@/lib/tip-report-feed";

const u = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(2)}u`;
const pct = (n: number | null) => (n == null ? "–" : `${(n * 100).toFixed(1)}%`);
const rec = (s: { won: number; lost: number; push: number }) => `${s.won}-${s.lost}${s.push ? `-${s.push}` : ""}`;
const when = (at: number) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const RESULT: Record<string, string> = { won: "Won", lost: "Lost", push: "Push" };

/** The report for a window, refreshed every minute while the window is still running. */
export function useReport(kind: "week" | "month", key: string, live: boolean) {
  return useQuery({ queryKey: ["tip-report", kind, key], queryFn: () => loadReport(kind, key), refetchInterval: live ? 60_000 : false, staleTime: live ? 30_000 : 600_000 });
}

/** Shaped like the article (key points, a paragraph, a table), so nothing jumps when the figures arrive. */
export function ReportSkeleton() {
  return (
    <div data-skeleton="report" role="status" aria-label="Loading report" className="journal-report-skeleton flex flex-col gap-stack">
      <Card aria-hidden className="journal-key-points gap-snug rounded-sm shadow-none">
        <Skeleton className="h-3 w-24" />
        {[0, 1, 2].map((n) => <Skeleton key={n} className="h-4 w-full" />)}
      </Card>
      <div aria-hidden className="grid gap-tight"><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-11/12" /><Skeleton className="h-4 w-3/4" /></div>
      <div aria-hidden className="fj-table-wrap journal-skeleton-table">
        <div className="journal-skeleton-row journal-skeleton-head"><Skeleton className="h-3 w-28" /><Skeleton className="h-3 w-12" /><Skeleton className="h-3 w-12" /></div>
        {[0, 1, 2, 3].map((n) => <div key={n} className="journal-skeleton-row"><Skeleton className="h-3.5 w-28" /><Skeleton className="h-3.5 w-12" /><Skeleton className="h-3.5 w-12" /></div>)}
      </div>
    </div>
  );
}

const picksTable = (picks: ReportPick[], who: boolean) => (
  <BlogDataTable head={["Posted", ...(who ? ["Tipster"] : []), "Pick", "Price", "Result", "Units"]} right={[who ? 3 : 2, who ? 5 : 4]}
    rows={picks.map((p) => [when(p.at), ...(who ? [p.tipster] : []), `${p.title}${p.match ? ` (${p.match})` : ""}`, p.odds ? p.odds.toFixed(2) : "–", RESULT[p.status] || p.status, u(p.units)])} />
);

/** The article, written as plain blog text and tables. Every figure was counted from settled tips by the engine; the sentences only report them. */
export function ReportBody({ report }: { report: Report }) {
  const unit = report.kind === "week" ? "week" : "month";
  const empty = !report.totals.settled;
  const month = report.kind === "month";
  const hot = report.tipsters.filter((s) => ["hot", "turn"].includes(s.form.tone));
  const cold = report.tipsters.filter((s) => s.form.tone === "cold");
  const names = (list: typeof hot) => list.map((s) => `${s.name} (${s.form.label.toLowerCase()})`).join("; ");
  return (
    <div className="journal-prose">
      {report.keyPoints.length ? (
        <BlogKeyPoints items={report.keyPoints} />
      ) : null}
      {report.paragraphs.map((p, i) => <p key={i}>{p}</p>)}
      {empty ? null : (
        <>
          <h2>Leaderboard</h2>
          <BlogDataTable head={["#", "Tipster", "W-L", "Strike", "Units", ...(month ? ["Green weeks"] : []), "Form"]} right={[2, 3, 4, ...(month ? [5] : [])]}
            rows={report.tipsters.map((s) => [s.rank, s.name, rec(s), pct(s.strike), u(s.units), ...(month ? [s.activeWeeks ? `${s.profitableWeeks} of ${s.activeWeeks}` : "–"] : []), s.form.label])} />
          <h2>{month ? "Week by week" : "Day by day"}</h2>
          <BlogDataTable head={[month ? "Week" : "Day", "Settled picks", "Units"]} right={[1, 2]} rows={report.timeline.filter((r) => !r.future).map((r) => [r.label, r.picks, r.picks ? u(r.units) : "–"])} />
          <h2>Who is in form</h2>
          <p>{hot.length ? `In form: ${names(hot)}.` : `Nobody finished the ${unit} on a run of three wins.`} {cold.length ? `Struggling: ${names(cold)}.` : `Nobody finished the ${unit} on a run of three losses.`}</p>
          {report.biggestHits[0] ? <p>The best pick of the {unit} was {report.biggestHits[0].tipster}'s {report.biggestHits[0].title}{report.biggestHits[0].match ? ` in ${report.biggestHits[0].match}` : ""}{report.biggestHits[0].odds ? ` at ${report.biggestHits[0].odds.toFixed(2)}` : ""}, worth {u(report.biggestHits[0].units)}.</p> : null}
          <h2>Tipster by tipster</h2>
          {report.tipsters.map((s) => {
            const mine = report.picks.filter((p) => p.tipsterKey === s.key);
            const weeks = report.weekly?.find((w) => w.key === s.key)?.weeks;
            return (
              <section key={s.key} id={`tipster-${s.key}`} className="scroll-mt-24">
                <h3>{s.rank}. {s.name}: {s.form.label.toLowerCase()}</h3>
                <p>{s.story} Return on units staked: {pct(s.roi)}.{weeks ? ` Week by week: ${weeks.map((w, i) => `${report.weekLabels?.[i]} ${w.picks ? u(w.units) : "no picks"}`).join(", ")}.` : ""}{s.best ? ` Best pick: ${s.best.title}${s.best.odds ? ` at ${s.best.odds.toFixed(2)}` : ""} (${u(s.best.units)}).` : ""}{s.worst ? ` Worst: ${s.worst.title} (${u(s.worst.units)}).` : ""}</p>
                {picksTable(mine, false)}
              </section>
            );
          })}
          <h2>Markets and prices</h2>
          <BlogDataTable head={["Market", "Picks", "W-L", "Strike", "Units"]} right={[1, 2, 3, 4]} rows={report.markets.map((r) => [r.label, r.settled, rec(r), pct(r.strike), u(r.units)])} />
          <BlogDataTable head={["Listed price", "Picks", "W-L", "Strike", "Units"]} right={[1, 2, 3, 4]} rows={report.oddsBands.map((r) => [r.label, r.settled, rec(r), pct(r.strike), u(r.units)])} />
          {report.biggestMisses.length ? <><h2>Biggest misses</h2>{picksTable(report.biggestMisses, true)}</> : null}
          <h2>Every settled pick</h2>
          {picksTable(month ? report.picks.slice(0, 60) : report.picks, true)}
          {month && report.picks.length > 60 ? <p>Showing the latest 60 of {report.picks.length}. Each tipster's section above lists all of theirs.</p> : null}
        </>
      )}
      <p className="text-footnote text-muted-foreground">Units are flat paper units: one unit on a back, the liability on a lay. Picks belong to the {unit} they were posted in and are graded from the finished scorecard, never from the tipster's own claim. Pushes and voids are neither a win nor a loss. A past record is no promise of the next one.</p>
    </div>
  );
}
