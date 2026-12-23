import { useId, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { BRAND } from "@/lib/brand";
import { ChevronLeftIcon, MagnifyingGlassIcon, UserCircleIcon } from "@heroicons/react/24/outline";
import { useAuth } from "@/lib/auth";
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { SearchDialog, SearchField, useSearchDialog } from "./GlobalSearch";
import { isDesignHost } from "@/lib/design-host";
import { isTopLevel, sectionTitle } from "./nav";
import { usePageWashColor, useHeaderSlot, useScrolled } from "@/lib/header-slot";
import { cn } from "@/lib/utils";

/** The Fancy.cash mark: a rounded dark tile with a green F whose top arm ends in a ball. Inline SVG, so it is crisp at any size and needs no file. */
export function BrandMark({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#3cf0a6" /><stop offset="1" stopColor="#1fb877" /></linearGradient></defs>
      <rect width="64" height="64" rx="15" fill="var(--primary-foreground)" />
      <g fill={`url(#${id})`}><rect x="17" y="14" width="10" height="37" rx="5" /><rect x="17" y="14" width="25" height="10" rx="5" /><rect x="17" y="29.5" width="18" height="10" rx="5" /><circle cx="48.5" cy="19" r="6" /></g>
    </svg>
  );
}

/** Wordmark: the mark and "Fancy.cash" in a heavy weight, the dot in the accent colour. */
export function Brand() {
  return (
    <Link to="/" aria-label={`${BRAND} home`} className="group flex shrink-0 items-center gap-snug rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <BrandMark className="size-9 transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:-rotate-6 group-active:scale-[0.97]" />
      <span className="text-title font-emphasis leading-none tracking-tight text-foreground">Fancy.cash</span>
    </Link>
  );
}

function AccountControl() {
  const { user, openSignIn, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  if (!user) {
    const motion = "transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]";
    return (
      <div className="flex items-center gap-tight">
        <button type="button" aria-label="Sign in" onClick={openSignIn}
          className={cn("grid size-control place-items-center rounded-full bg-muted text-foreground hover:bg-surface-hover lg:w-auto lg:bg-transparent lg:px-3 lg:hover:bg-muted", motion)}>
          <UserCircleIcon className="size-5 lg:hidden" />
          <span className="hidden text-callout font-label lg:inline">Sign in</span>
        </button>
        {/* the same window as Sign in: it makes an account or opens one */}
        <button type="button" onClick={openSignIn}
          className={cn("hidden h-control items-center rounded-full bg-action px-inset text-callout font-emphasis text-action-foreground hover:bg-action/90 lg:inline-flex", motion)}>Sign up</button>
      </div>
    );
  }
  const label = user.email || "Account";
  return (
    <div className="relative">
      <button type="button" aria-label={`Account, ${label}`} aria-expanded={open} onClick={() => setOpen((v) => !v)}
        className="grid size-control place-items-center rounded-full bg-muted text-foreground transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-surface-hover active:scale-[0.97]">
        <UserCircleIcon className="size-5 text-primary" />
      </button>
      {open && (
        <div className="absolute right-0 top-[calc(100%+var(--spacing-tight))] z-50 min-w-48 overflow-hidden rounded-2xl overlay-surface py-tight shadow-xl" role="menu">
          <p className="truncate px-inset py-tight text-footnote text-muted-foreground" title={label}>{label}</p>
          <button type="button" role="menuitem" className="block w-full px-inset py-snug text-left text-callout hover:bg-muted" onClick={() => { setOpen(false); void signOut(); }}>Sign out</button>
        </div>
      )}
    </div>
  );
}

/**
 * Top bar. From `lg` it is the same on every page: the logo and the menu button in the sidebar's own column (its edge line runs up through the bar), the section's name at the
 * content's left edge, then on the right the page's own button if it has one, search and the account (the last two never move). On phones a page that brings its own actions takes the bar over.
 */
export function Header() {
  const search = useSearchDialog();
  const { pathname } = useLocation();
  const nav = useNavigate();
  const { state } = useSidebar();
  const down = !isTopLevel(pathname); // one level down (a player, a team, a match): a back button on phones, where there is no sidebar
  const back = () => (history.state?.idx > 0 ? nav(-1) : nav("/"));
  const wash = usePageWashColor(), scrolled = useScrolled();
  const slot = useHeaderSlot(), own = !!slot?.active; // a page that brings its own actions gets the slot; from lg the brand stays (phone still swaps title into the bar)
  // Top-level tabs (Fancy / Props) that own the bar keep search + account — only drill-ins (fixture, player) replace the whole phone chrome.
  const keepTools = !own || isTopLevel(pathname);
  return (
    <header className={cn("sticky top-0 z-50 h-header text-foreground lg:shadow-[0_1px_0_var(--hairline)] transition-[background-color,box-shadow] duration-200", wash ? (scrolled ? "chrome-bar shadow-[0_0.5px_0_var(--hairline)]" : "bg-transparent") : slot?.flush ? "bg-card lg:bg-background" : scrolled ? "chrome-bar shadow-[0_0.5px_0_var(--hairline)]" : "bg-background")} style={{ paddingTop: "env(safe-area-inset-top)", height: "calc(var(--header-h) + env(safe-area-inset-top))" }}>
      <div className="mx-auto flex h-full items-center gap-snug px-gutter">
        {down && <button type="button" aria-label="Back" onClick={back} className="-ml-2 grid size-(--touch) shrink-0 place-items-center rounded-full text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-muted lg:hidden"><ChevronLeftIcon className="size-6" /></button>}
        <div className={cn("shrink-0 items-center gap-snug lg:-ml-gutter lg:flex lg:h-full lg:justify-between lg:pl-5 lg:pr-3", state === "expanded" && "lg:w-64 lg:border-r lg:border-hairline", own ? "hidden" : "flex")}>
          <Brand />
          <SidebarTrigger className="hidden text-muted-foreground hover:bg-muted hover:text-foreground lg:inline-flex" aria-label="Toggle sidebar" />
        </div>
        <p aria-hidden className={cn("hidden min-w-0 flex-1 truncate text-title font-emphasis tracking-tight lg:block", state === "expanded" && "lg:pl-[calc(var(--gutter)-var(--spacing-snug))]")}>{isDesignHost() ? "" : sectionTitle(pathname)}</p>
        <SearchField onOpen={search.show} className={cn("mx-auto hidden min-w-0 max-w-[32rem] flex-1 ring-hairline transition-colors hover:text-foreground lg:order-1 lg:mx-0 lg:flex lg:w-72 lg:flex-none lg:ring-1 xl:w-88", !own && "md:flex")} />
        {/* When a page owns the bar, actions land here. On phones they replace the brand; from lg this slot holds one trailing action. */}
        <div ref={slot?.setEl} className={cn("min-w-0 items-center justify-end gap-snug lg:flex-none", own ? "flex flex-1" : "hidden")} />
        <div className={cn("ml-auto shrink-0 items-center gap-snug lg:order-2 lg:ml-0 lg:flex", keepTools ? "flex" : "hidden")}>
          <button type="button" aria-label="Search" onClick={search.show} className="grid size-control place-items-center rounded-full bg-muted md:hidden"><MagnifyingGlassIcon className="size-4" /></button>
          {own ? <SearchField onOpen={search.show} className="hidden w-56 md:flex lg:hidden" /> : null}
          <AccountControl />
        </div>
      </div>
      <SearchDialog open={search.open} onOpenChange={search.setOpen} onCloseAutoFocus={search.restoreFocus} />
    </header>
  );
}
