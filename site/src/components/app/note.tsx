import type { ReactNode } from "react";
import { InformationCircleIcon } from "@heroicons/react/24/outline";
import { cn } from "@/lib/utils";

/** A reading note on a card: an info mark, a short title and one sentence, or dotted points when there are several. For "how these numbers are worked out", not for warnings. */
export function Note({ title, items, className }: { title: string; items: ReactNode[]; className?: string }) {
  return (
    <aside role="note" aria-label={title} className={cn("flex flex-col gap-snug rounded-2xl bg-card p-snug ring-1 ring-hairline", className)}>
      <p className="flex items-center gap-snug text-callout font-emphasis text-foreground">
        <InformationCircleIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        {title}
      </p>
      <ul className={cn("grid gap-tight text-footnote leading-snug text-muted-foreground", items.length > 1 && "list-disc pl-inset marker:text-muted-foreground/60")}>
        {items.map((t, i) => <li key={i}>{t}</li>)}
      </ul>
    </aside>
  );
}
