import { PageSkeleton } from "@/components/app/skeletons";
import { cn } from "@/lib/utils";
import { Suspense, useEffect, useLayoutEffect, useRef } from "react";
import { NavLink, Outlet, useLocation, useNavigationType } from "react-router-dom";
import { Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarRail } from "@/components/ui/sidebar";
import { AndroidAppBanner } from "@/components/app/android-app-banner";
import { Header } from "./Header";
import { IosTabBar } from "./IosTabBar";
import { MAIN_NAV } from "./nav";
import { useMetaSync } from "@/lib/title";
import { pageTheme } from "@/lib/page-tint";
import { HeaderSlotProvider, usePageWashColor, useScrolled } from "@/lib/header-slot";

const navBtn = "h-control rounded-lg text-callout font-label hover:bg-white/5 data-[active=true]:bg-white/5 data-[active=true]:font-label [&[data-active=true]>svg]:text-primary [&>svg]:size-[18px]";

/** shadcn Sidebar under the header: full labels at xl, collapses to an icon rail (Ctrl/Cmd+B or the header trigger). Phones and tablets use the tab bar instead. */
function AppSidebar() {
  const { pathname } = useLocation();
  const clear = !!usePageWashColor(); // on a tinted page the rail shows the tint
  return (
    <Sidebar collapsible="icon" aria-label="Main" className={cn("top-header h-[calc(100svh-var(--header-h))] border-0 [&_[data-sidebar=sidebar]]:transition-colors [&_[data-sidebar=sidebar]]:duration-200", clear ? "[&_[data-sidebar=sidebar]]:bg-transparent" : "[&_[data-sidebar=sidebar]]:bg-sidebar/60 [&_[data-sidebar=sidebar]]:backdrop-blur-2xl [&_[data-sidebar=sidebar]]:backdrop-saturate-[1.8]")}>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel className="text-footnote font-emphasis text-muted-foreground">Play</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {MAIN_NAV.map(({ to, label, icon: Icon, match }) => (
                <SidebarMenuItem key={to}>
                  <SidebarMenuButton asChild isActive={match(pathname)} tooltip={label} className={navBtn}>
                    <NavLink to={to}><Icon /><span>{label}</span></NavLink>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}

/** Page chrome: header, left rail (>= lg), bottom tab bar (phones and tablets), stable outlet (no pathname remount). */
/** The page-level tint (player, team): one gradient from the very top, behind the header and the sticky chips, so the colour flows through them (they go solid once the page scrolls). Scrolls away with the page. */
function PageWashLayer() {
  const hex = usePageWashColor();
  // The whole page takes the entity's colour (Apple Music album pages): the canvas, secondary ink, card and control surfaces and the primary action are all re-derived from it (lib/page-tint.ts), so the header, sticky bands, sidebar and dock follow with no per-component rule.
  const theme = hex ? pageTheme(hex) : null;
  useEffect(() => {
    if (!theme) return;
    const root = document.documentElement;
    for (const [k, v] of Object.entries(theme)) root.style.setProperty(k, v);
    root.classList.add("page-tinted");
    return () => { for (const k of Object.keys(theme)) root.style.removeProperty(k); root.classList.remove("page-tinted"); };
  }, [theme && JSON.stringify(theme)]); // eslint-disable-line react-hooks/exhaustive-deps
  return null; // the canvas itself is the colour: no gradient on top (it double-tinted the page)
}

export function Shell() {
  const { pathname, key } = useLocation();
  const action = useNavigationType();
  const positions = useRef(new Map<string, number>());
  const currentKey = useRef(key);
  const content = useRef<HTMLDivElement>(null);
  useMetaSync(pathname);
  useLayoutEffect(() => {
    const previous = history.scrollRestoration;
    history.scrollRestoration = "manual";
    return () => { history.scrollRestoration = previous; };
  }, []);
  useLayoutEffect(() => {
    const top = action === "POP" ? positions.current.get(key) ?? 0 : 0;
    const observer = new ResizeObserver(restore);
    function restore() {
      window.scrollTo({ top, behavior: "instant" });
      if (window.scrollY >= top) observer.disconnect();
    }
    if (top && content.current) observer.observe(content.current);
    restore();
    const save = () => positions.current.set(currentKey.current, window.scrollY);
    const stop = () => observer.disconnect();
    window.addEventListener("scroll", save, { passive: true });
    window.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("touchstart", stop, { passive: true });
    window.addEventListener("keydown", stop);
    return () => {
      stop();
      window.removeEventListener("scroll", save);
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchstart", stop);
      window.removeEventListener("keydown", stop);
    };
  }, [pathname]); // Query-only changes keep the current scroll.
  const first = useRef(true);
  useEffect(() => {
    // iOS push (new page slides in from the right) and pop (back: from the left, shorter). Same element, no remount, so cached feeds never flash a skeleton.
    if (first.current) { first.current = false; return; }
    const el = content.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !el.animate) return;
    const from = action === "POP" ? -16 : 28;
    el.animate([{ opacity: 0, transform: `translateX(${from}px)` }, { opacity: 1, transform: "translateX(0)" }], { duration: 320, easing: "cubic-bezier(0.32, 0.72, 0, 1)" });
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (currentKey.current !== key && !positions.current.has(key)) {
      positions.current.set(key, window.scrollY);
    }
    currentKey.current = key;
  }, [key]);
  return (
    <HeaderSlotProvider>
    <SidebarProvider className="relative min-h-screen flex-col pb-[calc(var(--phone-dock-h,calc(var(--tabbar-h)+var(--tabbar-pad)+env(safe-area-inset-bottom)))+var(--space-stack))] lg:pb-0">
      <a href="#main" className="sr-only z-[70] focus:not-sr-only focus:fixed focus:left-gutter focus:top-snug focus:rounded-lg focus:bg-card focus:p-snug">Skip to content</a>
      <PageWashLayer />
      <div className="sticky top-0 z-50">
        <AndroidAppBanner />
        <Header />
      </div>
      <div className="flex flex-1">
        <AppSidebar />
        <SidebarInset id="main" tabIndex={-1} className="min-w-0 overflow-x-clip bg-transparent">
          {/* No key={pathname}: remounting the outlet on every route flashed PageSkeleton / rail skeletons even when feeds were cached (Player → Fixture / Home). Scroll restore stays on pathname below. */}
          <div ref={content} className="relative z-10 mx-auto w-full min-w-0 max-w-(--content-max) px-gutter pb-section pt-stack has-[[data-flush]]:pt-0">
            <Suspense fallback={<PageSkeleton />}><Outlet /></Suspense>
          </div>
        </SidebarInset>
      </div>
      <IosTabBar />
    </SidebarProvider>
    </HeaderSlotProvider>
  );
}
