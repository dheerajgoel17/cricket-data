import { PageSkeleton } from "@/components/app/skeletons";
import { Suspense, useEffect, useLayoutEffect, useRef } from "react";
import { Outlet, useLocation, useNavigationType } from "react-router-dom";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Header } from "./Header";
import { SponsorFoot, SponsorRail, SponsorStrip } from "@/components/app/sponsor-banner";
import { LineTicker } from "@/components/app/line-ticker";
import { IosTabBar } from "./IosTabBar";
import { SiteFooter } from "@/components/app/site-footer";
import { AppSidebar } from "./AppSidebar";
import { useMetaSync } from "@/lib/title";
import { pageTheme } from "@/lib/page-tint";
import { HeaderSlotProvider, usePageWashColor, useScrolled } from "@/lib/header-slot";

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
  const footer = !/^\/(admin|auth)\//.test(pathname);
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
    <SidebarProvider className="relative min-h-screen flex-col pb-[calc(var(--phone-dock-h,calc(var(--tabbar-h)+var(--tabbar-pad)+env(safe-area-inset-bottom)))+var(--phone-ad-h,0px))] lg:pb-0">
      <a href="#main" className="sr-only z-[70] focus:not-sr-only focus:fixed focus:left-gutter focus:top-snug focus:rounded-lg focus:bg-card focus:p-snug">Skip to content</a>
      <PageWashLayer />
      <div className="sticky top-0 z-50">
        <Header />
      </div>
      <div className="flex flex-1">
        <AppSidebar />
        {/* The footer sits beside <main>, not in it, so it is the page's own footer landmark; main fills the first screen, so the footer never jumps while a page loads. */}
        <div className="flex min-w-0 flex-1 flex-col">
        <SidebarInset id="main" tabIndex={-1} className="min-h-[calc(100svh-var(--header-h))] min-w-0 overflow-x-clip bg-transparent">
          {/* No key={pathname}: remounting the outlet on every route flashed PageSkeleton / rail skeletons even when feeds were cached (Player → Fixture / Home). Scroll restore stays on pathname below. */}
          <div className="group/page flex flex-1">
            <div className="flex min-w-0 flex-1 flex-col">
              <LineTicker />
              <div ref={content} className="relative z-10 mx-auto w-full min-w-0 flex-1 max-w-(--content-max) px-gutter pb-section pt-stack has-[[data-flush]]:pt-0">
                <Suspense fallback={<PageSkeleton />}><Outlet /><SponsorFoot /></Suspense>
              </div>
            </div>
            <SponsorRail />
          </div>
        </SidebarInset>
        {footer && <SiteFooter />}
        </div>
      </div>
      <SponsorStrip />
      <IosTabBar />
    </SidebarProvider>
    </HeaderSlotProvider>
  );
}
