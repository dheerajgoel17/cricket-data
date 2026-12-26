import { Link } from "react-router-dom";
import { LEGAL_NAV } from "@/components/layout/nav";

/** The privacy, terms, docs, contact and rules links: on those pages, and under the home page so a visitor can find them. `current` is the page shown. */
export function LegalNav({ current = "" }: { current?: string }) {
  const links: [string, string][] = [...LEGAL_NAV, ["Rules & data", "/about"]];
  return (
    <nav aria-label="Legal pages" className="flex flex-wrap gap-snug">
      {links.map(([label, to]) => (
        to === current
          ? <span key={to} className="text-callout font-label text-foreground">{label}</span>
          : <Link key={to} to={to} className="text-callout text-primary underline underline-offset-2">{label}</Link>
      ))}
    </nav>
  );
}
