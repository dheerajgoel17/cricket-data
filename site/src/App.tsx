import { lazy, Suspense, useEffect, useState } from "react";
import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import { isBlogHost } from "@/lib/blog-host";
import { Shell } from "@/components/layout/Shell";
import { syncAds } from "@/lib/ads";
import { AppSkeleton, BlogPageSkeleton, PageSkeleton } from "@/components/app/skeletons";
import { ErrorBoundary } from "@/components/app/error-boundary";
import { HomePage } from "@/pages/Home";
import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import { StoreView, useData } from "@/lib/data";
import { initGa, track, trackPage } from "@/lib/ga";
import { setTitle } from "@/lib/title";
import { LiveHotPoller } from "@/lib/live-polling";

function NotFoundPage() {
  setTitle("Page not found");
  return (
    <EmptyState
      titleAs="h1"
      art="search"
      title="Page not found"
      body="This address may have changed."
      action={<Button asChild variant="secondary" className="h-control rounded-full"><Link to="/">Back to fixtures</Link></Button>}
    />
  );
}

const Player = lazy(() => import("@/pages/Player").then((m) => ({ default: m.PlayerPage })));

const page = <T extends Record<string, unknown>>(mod: () => Promise<T>, name: keyof T) => lazy(() => mod().then((m) => ({ default: m[name] as React.ComponentType })));
const FixturePage = page(() => import("@/pages/Fixtures"), "FixturePage");
const TrendsPage = page(() => import("@/pages/Fixtures"), "TrendsPage");
const LeaguesPage = page(() => import("@/pages/Leagues"), "LeaguesPage");
const TipsPage = page(() => import("@/pages/Tips"), "TipsPage");
const CompetitionsPage = page(() => import("@/pages/Markets"), "CompetitionsPage"), LeaguePage = page(() => import("@/pages/Markets"), "LeaguePage");
const PropsPage = page(() => import("@/pages/Lists"), "PropsPage"), FancyPage = page(() => import("@/pages/Lists"), "FancyPage"), PairPage = page(() => import("@/pages/Tools"), "PairPage");
const OddsPage = page(() => import("@/pages/Simple"), "OddsPage"), GlossaryPage = page(() => import("@/pages/Simple"), "GlossaryPage");
const AboutPage = page(() => import("@/pages/Simple"), "AboutPage"), PlayersPage = page(() => import("@/pages/Simple"), "PlayersPage"), TeamsPage = page(() => import("@/pages/Simple"), "TeamsPage");
const UmpiresPage = page(() => import("@/pages/Simple"), "UmpiresPage");
const AuthCallbackPage = page(() => import("@/pages/AuthCallback"), "AuthCallbackPage");
const PrivacyPage = page(() => import("@/pages/Legal"), "PrivacyPage"), TermsPage = page(() => import("@/pages/Legal"), "TermsPage"), DisclaimerPage = page(() => import("@/pages/Legal"), "DisclaimerPage"), ContactPage = page(() => import("@/pages/Legal"), "ContactPage");
const TeamPage = lazy(() => import("@/pages/Team").then((m) => ({ default: m.TeamPage })));
const VenuePage = lazy(() => import("@/components/app/fixture-ground").then((m) => ({ default: m.VenueGroundPage })));
const Umpire = lazy(() => import("@/pages/Umpire").then((m) => ({ default: m.UmpirePage })));
const AdminAdsPage = page(() => import("@/pages/AdminAds"), "AdminAdsPage");
const AdminCardPage = page(() => import("@/pages/AdminCard"), "AdminCardPage");
const AdminSourcesPage = page(() => import("@/pages/AdminSources"), "AdminSourcesPage");
const BlogIndexPage = page(() => import("@/pages/Blog"), "BlogIndexPage");
const BlogPostPage = page(() => import("@/pages/Blog"), "BlogPostPage");

/** Old links used hash routes (#/player/12?stat=runs): send them to the same path. */
function LegacyHash() {
  const nav = useNavigate();
  const { hash } = useLocation();
  useEffect(() => { if (hash.startsWith("#/")) nav(hash.slice(1), { replace: true }); }, [hash, nav]);
  return null;
}

function Analytics() {
  const { pathname, search } = useLocation();
  useEffect(() => { initGa(); }, []);
  useEffect(() => { trackPage(pathname + search); }, [pathname, search]);
  useEffect(() => { syncAds(pathname); }, [pathname]);
  useEffect(() => {
    if (pathname.startsWith("/player/")) track("player_view", { page_path: pathname });
    if (pathname.startsWith("/umpire/")) track("umpire_view", { page_path: pathname });
  }, [pathname]);
  return null;
}

/** Every page except home and the player page reads the whole match table. Home paints the rail from the fixture file while that download finishes. */
function HistoryGate() {
  const { matchesReady, loadHistory } = useData();
  const [error, setError] = useState(false);
  useEffect(() => {
    let current = true;
    if (matchesReady === false) void loadHistory().catch(() => { if (current) setError(true); });
    return () => { current = false; };
  }, [matchesReady, loadHistory]);
  if (error && !matchesReady) return <EmptyState title="Could not load match history" body="Reload to try again." />;
  if (matchesReady === false) return <PageSkeleton />;
  return <Outlet />;
}

/** The player page reads only each innings' side, so it opens on the first part of the match table; the figures are fetched when another page needs them. */
function PlayerGate() {
  const { store, matchesReady } = useData();
  const [view, setView] = useState<typeof store | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let current = true;
    if (matchesReady === false) void (store.slim?.() ?? store.ready).then((v: typeof store) => { if (current) setView(v); }, () => { if (current) setError(true); });
    return () => { current = false; };
  }, [store, matchesReady]);
  const whole = matchesReady !== false;
  if (error && !whole) return <EmptyState title="Could not load match history" body="Reload to try again." />;
  if (!whole && !view) return <PageSkeleton />;
  return <StoreView store={whole ? store : view}><Outlet /></StoreView>;
}

function BlogRedirect() {
  const { slug } = useParams();
  return <Navigate to={`/${slug}`} replace />;
}

export function App() {
  if (isBlogHost()) {
    return (
      <>
        <Analytics />
        <ErrorBoundary><Suspense fallback={<BlogPageSkeleton />}>
          <Routes>
            <Route index element={<BlogIndexPage />} />
            <Route path="blog" element={<Navigate to="/" replace />} />
            <Route path="blog/:slug" element={<BlogRedirect />} />
            <Route path=":slug" element={<Suspense fallback={<BlogPageSkeleton article />}><BlogPostPage /></Suspense>} />
          </Routes>
        </Suspense></ErrorBoundary>
      </>
    );
  }
  return (
    <>
      <LegacyHash />
      <LiveHotPoller />
      <Analytics />
      <ErrorBoundary><Suspense fallback={<AppSkeleton />}>
        <Routes>
          <Route path="blog" element={<Suspense fallback={<BlogPageSkeleton />}><BlogIndexPage /></Suspense>} />
          <Route path="blog/:slug" element={<Suspense fallback={<BlogPageSkeleton article />}><BlogPostPage /></Suspense>} />
          <Route element={<Shell />}>
            <Route index element={<HomePage />} />
            <Route path="tips" element={<TipsPage />} />
            <Route element={<PlayerGate />}><Route path="player/:id" element={<Player />} /></Route>
            <Route element={<HistoryGate />}>
            <Route path="fixtures" element={<Navigate to="/" replace />} />
            <Route path="fixture/*" element={<FixturePage />} />
            <Route path="trends" element={<TrendsPage />} />
            <Route path="leagues" element={<LeaguesPage />} /><Route path="stats" element={<Navigate to="/leagues" replace />} />
            <Route path="competitions" element={<CompetitionsPage />} />
            <Route path="league/:id" element={<LeaguePage />} />
            <Route path="tools" element={<Navigate to="/" replace />} /><Route path="features" element={<Navigate to="/" replace />} />
            <Route path="odds" element={<OddsPage />} />
            <Route path="glossary" element={<GlossaryPage />} />
            <Route path="saved" element={<Navigate to="/" replace />} />
            <Route path="admin/ads" element={<AdminAdsPage />} />
            <Route path="admin/card" element={<AdminCardPage />} />
            <Route path="admin/sources" element={<AdminSourcesPage />} />
            <Route path="auth/callback" element={<AuthCallbackPage />} />
            <Route path="players" element={<PlayersPage />} />
            <Route path="umpires" element={<UmpiresPage />} />
            <Route path="umpire/:id" element={<Umpire />} />
            <Route path="teams" element={<TeamsPage />} />
            <Route path="team/:id" element={<TeamPage />} />
            <Route path="venue/:id/preview" element={<Navigate to=".." relative="path" replace />} />
            <Route path="venue/:id" element={<VenuePage />} />
            <Route path="pair" element={<PairPage />} />
            <Route path="props" element={<PropsPage />} /><Route path="fancy" element={<FancyPage />} />
            <Route path="ask" element={<Navigate to="/" replace />} />
            <Route path="about" element={<AboutPage />} />
            <Route path="contact" element={<ContactPage />} />
            <Route path="privacy-policy" element={<PrivacyPage />} />
            <Route path="privacy" element={<Navigate to="/privacy-policy" replace />} />
            <Route path="terms-of-use" element={<TermsPage />} />
            <Route path="terms" element={<Navigate to="/terms-of-use" replace />} />
            <Route path="docs" element={<DisclaimerPage />} />
            <Route path="disclaimer" element={<Navigate to="/docs" replace />} />
            <Route path="responsible" element={<Navigate to="/docs" replace />} />
            <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Route>
        </Routes>
      </Suspense></ErrorBoundary>
    </>
  );
}
