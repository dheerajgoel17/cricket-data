/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { liveBlurb, liveForFixture, liveOnHome, scoreLabel, sessionBadge, teamScore } from "@cricket/engine/live.js";
import { TeamAvatar } from "@/components/app/badges";
import { StatusLabel } from "@/components/app/status-label";
import { Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarRail, useSidebar } from "@/components/ui/sidebar";
import { fixtureState, useFixtures } from "@/hooks/useEngine";
import { useRail } from "@/hooks/useRail";
import { useNow } from "@/lib/clock";
import { dayKey, dayLabel, fixtureStart, localTime } from "@/lib/format";
import { fixtureScore, homeTeam, type RailConfig } from "@/lib/priority";
import { liveQuery } from "@/lib/queries";
import { TAB_ICON } from "./IosTabBar";
import { MAIN_NAV } from "./nav";

const navBtn = "h-11 gap-3 rounded-xl px-3 text-body font-label text-muted-foreground hover:bg-surface-hover hover:text-foreground data-[active=true]:bg-(--surface-raised) data-[active=true]:font-emphasis data-[active=true]:text-foreground [&>ion-icon]:shrink-0 [&>ion-icon]:text-[20px] data-[active=true]:[&>ion-icon]:text-primary group-data-[collapsible=icon]:[&>ion-icon]:text-[16px]";

/** Matches listed at most, and how far ahead an upcoming one may start. */
export const SIDE_MATCHES = 6, SIDE_AHEAD_MS = 48 * 3600e3;

/** The sidebar's matches: those in play first (the same live evidence as Home), then the biggest ones of the next two days in starting order. */
export function sideMatches(fx: any[], liveDoc: any, home: string | null, rail: RailConfig, now = Date.now()) {
  const rows = fx.filter((f) => f.id).map((f) => { const match = liveForFixture(liveDoc, f) as any; return { f, match, state: fixtureState(f, match?.status, now), score: fixtureScore(f, home, rail) }; });
  const best = (a: any, b: any) => b.score - a.score;
  const live = rows.filter((r) => r.state === "live" && (!r.match || liveOnHome(r.match))).sort(best).slice(0, SIDE_MATCHES);
  const next = rows.filter((r) => { const t = Date.parse(r.f.start) - now; return r.state === "upcoming" && t > 0 && t < SIDE_AHEAD_MS; }).sort(best).slice(0, SIDE_MATCHES - live.length);
  return [...live, ...next.sort((a, b) => Date.parse(a.f.start) - Date.parse(b.f.start))];
}

function Matches() {
  const { pathname } = useLocation();
  const fixtures = useFixtures();
  const { rail } = useRail();
  // Once a minute, not the 15 s (or 3 s) of the pages that show scores: where one of those is open, its fresher answer lands here too.
  const live = useQuery({ ...liveQuery, refetchInterval: 60_000, staleTime: 60_000 });
  const now = useNow(60_000);
  const rows = useMemo(() => sideMatches(fixtures.data || [], live.data, homeTeam(), rail, now), [fixtures.data, live.data, rail, now]);
  if (!rows.length) return null;
  return (
    <SidebarGroup className="px-3 pt-0">
      <SidebarGroupLabel className="label-cap justify-between px-3 text-footnote text-muted-foreground">
        Matches
        <Link to="/" className="rounded-sm normal-case tracking-normal outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">See all</Link>
      </SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu className="gap-0.5">
          {rows.map(({ f, match, state }) => {
            const on = state === "live", session = on ? sessionBadge(liveBlurb(match) || match?.session) : "", when = fixtureStart(f), day = dayLabel(dayKey(f));
            return (
              <SidebarMenuItem key={f.id}>
                <SidebarMenuButton asChild isActive={pathname.startsWith(`/fixture/${f.id}`)} className="h-auto gap-snug rounded-xl px-3 py-2 hover:bg-surface-hover data-[active=true]:bg-(--surface-raised)">
                  <NavLink to={`/fixture/${f.id}`}>
                    <div className="grid min-w-0 flex-1 gap-1">
                      {[f.a, f.b].map((t: string) => (
                        <div key={t} className="flex min-w-0 items-center gap-2" title={t}>
                          <TeamAvatar name={t} size="xs" />
                          <span className="min-w-0 flex-1 truncate text-callout font-label">{t}</span>
                          {on && teamScore(match, t)?.display ? <span className="shrink-0 font-condensed text-callout font-emphasis tabular-nums">{scoreLabel(teamScore(match, t))}</span> : null}
                        </div>
                      ))}
                    </div>
                    <div className="grid w-14 shrink-0 justify-items-end text-right text-caption text-muted-foreground">
                      {session ? <StatusLabel tone="session">{session}</StatusLabel> : on ? <StatusLabel tone="live" /> : <>{f.start.length > 10 ? <span className="tabular-nums text-foreground">{localTime(when)}</span> : null}<span>{day}</span></>}
                    </div>
                  </NavLink>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

/** shadcn Sidebar under the header: the five sections with the phone dock's icons (filled when current), then matches in play and coming up. Collapses to an icon rail (Ctrl/Cmd+B or the header trigger), without the matches. Phones and tablets use the tab bar instead. */
export function AppSidebar() {
  const { pathname } = useLocation();
  const { state, isMobile } = useSidebar();
  return (
    <Sidebar collapsible="icon" aria-label="Main" className="top-header h-[calc(100svh-var(--header-h))] border-0 [&_[data-sidebar=sidebar]]:bg-transparent">
      <SidebarContent className="gap-stack [scrollbar-width:none]">
        <SidebarGroup className="px-3 pt-3 group-data-[collapsible=icon]:px-2">
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">
              {MAIN_NAV.map(({ to, label, match }) => {
                const on = match(pathname), [outline, filled] = TAB_ICON[to]!;
                return (
                  <SidebarMenuItem key={to}>
                    <SidebarMenuButton asChild isActive={on} tooltip={label} className={navBtn}>
                      <NavLink to={to}><ion-icon icon={on ? filled : outline} aria-hidden="true" /><span>{label}</span></NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        {state === "expanded" && !isMobile && <Matches />}
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}
