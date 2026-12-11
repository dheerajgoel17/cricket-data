import { track } from "@/lib/analytics";
import { cn } from "@/lib/utils";

type Entry = { id: string; name: string; url: string };

/** Where to watch: the broadcaster's name as a plain text link to its own page (no logo, no container: logos from third-party hosts broke too often). Region filtering is the caller's (`broadcastersFor`). */
export function BroadcasterBadge({ b, className }: { b: Entry; className?: string }) {
  return (
    <a
      href={b.url}
      target="_blank"
      rel="noopener noreferrer nofollow"
      aria-label={`Watch on ${b.name}`}
      onClick={() => track("preview_broadcaster_click", { broadcaster: b.id })}
      className={cn("min-h-control inline-flex items-center rounded-md text-callout font-label text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring", className)}
    >
      {b.name}
    </a>
  );
}
