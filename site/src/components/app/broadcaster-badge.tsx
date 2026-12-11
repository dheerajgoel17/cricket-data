import { useState } from "react";
import { track } from "@/lib/analytics";
import { cn } from "@/lib/utils";

type Entry = { id: string; name: string; url: string; logo?: string }; // `logo` is a verified external URL from the resolver
/** Every logo sits on a white plate (brand artwork is drawn for light backgrounds). Rows stored before the resolver asked for the light-theme artwork are rewritten to it, which is the full wordmark rather than the square dark-theme icon. */
const lightArt = (u: string) => u.replace("/theme/dark/fallback/404/", "/theme/light/").replace("https://logoapi.sh/dark/", "https://logoapi.sh/");
const broken = new Set<string>(); // logo files that failed to load: every other badge for that channel goes straight to the name

/** Where to watch: the broadcaster's logo (a verified external URL, never a file in the repo) linking to its own page, else a neutral name chip (the `BookBadge` fallback). The name is always what a screen reader gets. Region filtering is the caller's (`broadcastersFor`). */
export function BroadcasterBadge({ b, className }: { b: Entry; className?: string }) {
  const src = b.logo ? lightArt(b.logo) : "";
  const [bad, setBad] = useState(""); // the src that failed to load; a logo that arrives later (the list loads after first paint) gets its own try
  const failed = !src || broken.has(src) || bad === src;
  return (
    <a
      href={b.url}
      target="_blank"
      rel="noopener noreferrer nofollow"
      aria-label={`Watch on ${b.name}`}
      onClick={() => track("preview_broadcaster_click", { broadcaster: b.id })}
      className={cn("inline-flex min-h-control max-w-full items-center rounded-md px-tight outline-none transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring", className)}
    >
      {failed ? (
        <span data-broadcaster={b.id} className="truncate rounded-full bg-hairline px-tight text-footnote font-label leading-snug text-foreground/80">{b.name}</span>
      ) : (
        <img data-broadcaster={b.id} src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => { broken.add(src); setBad(src); }} className="box-content h-5 w-auto max-w-24 rounded-sm bg-white px-1.5 py-1 object-contain" />
      )}
    </a>
  );
}
