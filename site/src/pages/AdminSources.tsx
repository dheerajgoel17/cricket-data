import { ListSkeleton } from "@/components/app/skeletons";
import { useQuery } from "@tanstack/react-query";
import { loadSourceStatus } from "@/lib/feeds";
import { agoLabel, sourceRows, type SourceState } from "@/lib/sources-status";
import { setTitle } from "@/lib/title";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/app/empty-state";

const STATE: Record<SourceState, { label: string; variant: "hit" | "miss" | "pending" }> = {
  ok: { label: "Working", variant: "hit" },
  error: { label: "Failing", variant: "miss" },
  skipped: { label: "Off", variant: "pending" },
};

/** Internal source status: every book the hourly odds job reads, failing ones first, with the error and since when it last priced. Read from the job's own output file; noindex (under /admin/). */
export function AdminSourcesPage() {
  setTitle("Source status");
  const q = useQuery({ queryKey: ["source-status"], queryFn: loadSourceStatus, refetchInterval: 60_000, staleTime: 30_000 });
  const rows = sourceRows(q.data?.sources);
  const failing = rows.filter((r) => r.state === "error").length;

  return (
    <div className="flex flex-col gap-section">
      <header>
        <h1 className="text-display font-emphasis tracking-tight">Source status</h1>
        <p className="text-footnote text-muted-foreground">
          The books the hourly odds job reads, from its last run{q.data?.generated_at_utc ? ` (${agoLabel(q.data.generated_at_utc)})` : ""}. In-play readers are not listed here.
        </p>
      </header>
      {q.isLoading && <ListSkeleton rows={3} />}
      {!q.isLoading && !rows.length && <EmptyState title="No status yet" body="The odds job's last run could not be read." />}
      {rows.length > 0 && (
        <>
          <p className="text-callout">{failing ? `${failing} of ${rows.length} failing` : `All ${rows.length} working`}</p>
          <ul className="flex flex-col divide-y divide-hairline rounded-2xl bg-surface ring-1 ring-hairline">
            {rows.map((r) => (
              <li key={r.key} className="flex flex-col gap-tight px-inset py-snug">
                <div className="flex items-center justify-between gap-snug">
                  <span className="min-w-0 truncate font-label">{r.label}</span>
                  <Badge variant={STATE[r.state].variant}>{STATE[r.state].label}</Badge>
                </div>
                <p className="text-footnote text-muted-foreground">
                  {[r.label !== r.key && r.key, r.rows != null && `${r.rows} prices`, r.events != null && `${r.events} matches`, r.lastOk && `last priced ${agoLabel(r.lastOk)}`].filter(Boolean).join(" · ")}
                </p>
                {r.detail && <p className="break-words text-footnote text-muted-foreground">{r.detail}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
