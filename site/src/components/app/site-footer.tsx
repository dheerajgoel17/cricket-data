import { Link, useLocation } from "react-router-dom";
import { Logo } from "@/components/app/logo";
import { FOOTER_NAV, type FooterColumn, type FooterLink } from "@/components/layout/nav";
import { cn } from "@/lib/utils";

const ABOUT = "Free cricket stats and data: hit rates, form, grounds and listed prices next to the history.";
const LINK = "flex min-h-control items-center rounded-sm text-callout text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:font-label aria-[current=page]:text-foreground md:min-h-0 md:py-hair";

/**
 * The foot of every page: the name and the contact address, columns of the pages the sidebar and the dock do not list, then what the site is.
 * The blog passes its own columns and line. `className` sets the inner width, to line up with the page above.
 */
export function SiteFooter({ columns = FOOTER_NAV, about = ABOUT, className }: { columns?: FooterColumn[]; about?: string; className?: string }) {
  const { pathname } = useLocation();
  const link = ({ label, to, full }: FooterLink) => {
    const current = to === pathname ? "page" as const : undefined;
    return full
      ? <a href={to} aria-current={current} className={LINK}>{label}</a>
      : <Link to={to} aria-current={current} className={LINK}>{label}</Link>;
  };
  return (
    <footer className="border-t border-hairline bg-card">
      <div className={cn("flex w-full flex-col gap-section px-gutter py-section", className)}>
        <div className="grid grid-cols-2 gap-x-stack gap-y-section md:grid-cols-[1.6fr_1fr_1fr_1fr]">
          <div className="col-span-2 flex flex-col items-start gap-snug md:col-span-1">
            <span><span className="sr-only">Fancy.cash</span><Logo className="h-8" /></span>
            <p className="max-w-xs text-callout text-muted-foreground">{about}</p>
            <a href="mailto:tech@fancy.cash" className={cn(LINK, "text-primary hover:text-primary hover:underline")}>tech@fancy.cash</a>
          </div>
          {columns.map(({ title, links }, i) => {
            // On a phone the columns pair up; one left over takes the full width as a row.
            const alone = columns.length % 2 === 1 && i === columns.length - 1;
            return (
              <nav key={title} aria-label={title} className={cn("flex min-w-0 flex-col gap-tight", alone && "col-span-2 md:col-span-1")}>
                <h2 className="label-cap text-footnote text-muted-foreground">{title}</h2>
                <ul className={cn("flex flex-col items-start md:gap-hair", alone && "flex-row flex-wrap gap-x-section md:flex-col")}>
                  {links.map((l) => <li key={l.to}>{link(l)}</li>)}
                </ul>
              </nav>
            );
          })}
        </div>
        <div className="flex flex-col gap-tight border-t border-hairline pt-stack text-footnote text-muted-foreground md:flex-row md:items-center md:justify-between md:gap-stack">
          <p>Fancy.cash takes no wagers. Some pages carry paid sponsor banners, marked “Sponsored”.</p>
          <p className="shrink-0">© {new Date().getFullYear()} Fancy.cash</p>
        </div>
      </div>
    </footer>
  );
}
