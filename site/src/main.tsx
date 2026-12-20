import { lazy, StrictMode, Suspense, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import "./index.css";
import { App } from "./App";
import { DataProvider } from "@/lib/data";
import { AuthProvider } from "@/lib/auth";
import { prefetchFeeds } from "@/lib/queries";
import { DESIGN_SYSTEM_HOST, PRODUCT_ORIGIN } from "@/lib/design-host";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { RowsSkeleton } from "@/components/app/skeletons";
import { SignInSheet } from "@/components/app/sign-in-sheet";
import { reloadOnce } from "@/components/app/error-boundary";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/react";
import { reportError } from "@/lib/analytics";
import { loadBookManifest } from "@/lib/books";
import { isBlogHost } from "@/lib/blog-host";

const DesignSystem = lazy(() => import("@/pages/DesignSystem").then(({ DesignSystemPage }) => ({ default: DesignSystemPage })));
const designHost = DESIGN_SYSTEM_HOST;
const isDesignPage = location.hostname === designHost;
const isBlog = isBlogHost() || /^\/blog(?:\/|$)/.test(location.pathname);
if (isDesignPage) {
  document.documentElement.classList.replace("dark", "design-light");
  document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", "light");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#ffffff");
} else if (isBlog) {
  document.documentElement.classList.add("blog-dark");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#18181a");
} else if (/^\/design-system\/?$/.test(location.pathname)) {
  location.replace(`https://${designHost}/${location.search}${location.hash}`);
}

/** Stray OAuth hits on the design host must finish on the product AuthCallback. */
function DesignAuthHandoff() {
  useEffect(() => {
    location.replace(`${PRODUCT_ORIGIN}/auth/callback${location.search}${location.hash}`);
  }, []);
  return <p className="p-gutter text-callout text-muted-foreground">Continuing sign-in…</p>;
}

const client = new QueryClient({ defaultOptions: { queries: { staleTime: 5 * 60_000, refetchOnWindowFocus: false, retry: 1 } } });
// Design host needs feeds for GlobalSearch; product host prefetches by route as before.
if (!isBlog && (isDesignPage || !/^\/design-system\/?$/.test(location.pathname))) prefetchFeeds(client, isDesignPage ? "/" : location.pathname);
window.addEventListener("vite:preloadError", (e) => { e.preventDefault(); reportError("chunk"); reloadOnce(); });
window.addEventListener("error", (e) => reportError("script", e.error ?? e.message));
window.addEventListener("unhandledrejection", (e) => reportError("promise", e.reason)); // a script of an older deploy is gone: the new deploy has the page, so reload once

const designFallback = <div role="status" aria-label="Loading design system" className="min-h-svh p-gutter"><RowsSkeleton rows={8} /></div>;

void loadBookManifest(); // the books and their logos are published data (public/books/books.json): a new book needs no release

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isDesignPage ? (
      <QueryClientProvider client={client}>
        <MotionConfig reducedMotion="user">
          <TooltipProvider>
            <BrowserRouter>
              <AuthProvider>
                <DataProvider eagerHistory>
                  <Suspense fallback={designFallback}>
                    <Routes>
                      <Route path="/auth/callback" element={<DesignAuthHandoff />} />
                      <Route path="*" element={<DesignSystem />} />
                    </Routes>
                  </Suspense>
                </DataProvider>
                <SignInSheet />
              </AuthProvider>
            </BrowserRouter>
            <Toaster />
          </TooltipProvider>
        </MotionConfig>
      </QueryClientProvider>
    ) : <QueryClientProvider client={client}>
      <MotionConfig reducedMotion="user">
        <TooltipProvider>
          <BrowserRouter>
            <AuthProvider>
              <DataProvider bypass={isBlog}><App /></DataProvider>
              <SignInSheet />
            </AuthProvider>
          </BrowserRouter>
          <Toaster />
          {import.meta.env.VITE_SITE_HOST !== "cloudflare" && <Analytics />}
          {import.meta.env.VITE_SITE_HOST !== "cloudflare" && <SpeedInsights />}
        </TooltipProvider>
      </MotionConfig>
    </QueryClientProvider>}
  </StrictMode>,
);
