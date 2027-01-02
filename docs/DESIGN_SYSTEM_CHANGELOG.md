# Design system changelog

Append-only history of shared UI components, tokens, and catalogue stages. Newest first.
Agents and humans: add an entry in the same PR as the change (see `.cursor/rules/design-system-centralization.mdc`).

## 2027-01-02 — web: player page charts on one scroll, with motion

- **Paths:** `site/src/components/app/motion-bits.tsx`, `player-charts.tsx`, `compare-bars.tsx` (`StackedColumns`), `phase-heat.tsx`, `matchup-splits.tsx`, `chart.tsx`, `viz.tsx`, `site/src/pages/Player.tsx`, `site/src/index.css` (`bar-rise`).
- **Added:** `Grow`, `Ring`, `Panel`, `useSeen`; `SplitBars`, `LiftChart`, `GameLog`; `StackedColumns`. **Changed:** the player page has no section tabs; phase record is rings, matchups are split bars, head to head is a bar list with dismissal dots, splits and the game log are bar charts; `ChartBars` bars rise on first draw, the how-out donut sweeps in, `CompareBars` bars grow. `StackedBars` stays for the team page.
- **Callers:** Player page; design-system "Player charts" preview. App unchanged.

## 2027-01-02 — web: player page rebuilt around the chart

- **Paths:** `site/src/pages/Player.tsx`, `site/src/components/app/player-panels.tsx`.
- **Added:** `StatCell`, `HitRing`, `PriceList`. The player page no longer uses the hit-rate meter blocks, the line ladder table or the match card above the chart (the opponent and live standing are a strip cell; `NextMatch` stays for a selection with no games). History tables sit behind one disclosure row.
- **Callers:** Player page; design-system "Player panels" preview. App unchanged.

## 2027-01-01 — web and app: player links go by permanent id

- **Paths:** `site/src/pages/Player.tsx`, `mobile/src/app/player/[idx].tsx`, `mobile/src/app/saved.tsx`, `engine/player-ref.js`, `@cricket/storage`.
- **Changed:** every player link and saved key names the player by id. An old number-only link shows "This is an old player link" with the number's current holder by name and a button; the app's Saved lines screen lists older saved items by stat and line, without a name, with "Remove old items". Both use the existing `EmptyState` and `Button`; no new variant.
- **Callers:** every player link (web and app), the player page, Saved lines.

## 2026-12-31 — web and app: head to head starts with the next opponent

- **Paths:** `site/src/components/app/matchup-splits.tsx`, `mobile/src/ui/matchup-splits.tsx`, `engine/preview.js` (`opponentSquad`).
- **Changed:** when the next match's sheet names the opposition, the player page's Head to head section opens with the records against those players only, titled `In the <team> squad` (or `XI` once it is confirmed), above the unchanged full tables; if none of them is on record it says so. Same `PairTable` with an optional `sheet` title, no new variant or token.
- **Callers:** Player page (web and app); design-system "Matchup splits" preview.

## 2026-12-31 — web and app: matchup splits say how much they cover

- **Paths:** `site/src/components/app/matchup-splits.tsx`, `mobile/src/ui/matchup-splits.tsx`.
- **Changed:** the caption under each pace / spin and left / right table now ends `Ball-by-ball for X of Y <format> innings.`, the wording head to head and the phase record use. Scraped matches with ball-by-ball that matches their scorecard are now counted in these two tables. Copy and data only: no component, variant or token change.

## 2026-12-30 — web and app: player phase record

- **Path:** `phase-heat.tsx` (web and app: new `PlayerPhaseRecord`; web `PhaseRecordTable`), `engine/phase-splits.js` (`phaseRecordRows`, `phaseRecordGrid`, `phaseRecordColumns`, `phaseRanges`), `store.phaseRecords`.
- **Changed:** the player page shows career powerplay, middle and death figures, batting and bowling, a column per phase, with dot and boundary shares, innings per phase and ball-by-ball coverage; composed from the existing `DataTable` and `Section`, no new variant or token.
- **Callers:** Player page (web and app); design-system "Phase record" preview.

## 2026-12-30 — web and app: player head to head, and the matchup "Average" row

- **Path:** `matchup-splits.tsx` (web and app: new `PlayerHeadToHead`), `engine/matchups.js` (`rate`, `headToHeadRows`, `ballCoverage`), `store.headToHead`.
- **Changed:** the player page lists records against named bowlers and batters, with how many innings the ball-by-ball covers; composed from the existing `DataTable`, `Button` and `Section`, no new variant or token. The Matchups row "Avg" held runs per ball; it is now "Average", runs per dismissal (empty while never out).
- **Callers:** Player page (web and app); the design-system matchup preview.

## 2026-12-30 — app: data credit and licence

- The app's Leagues tab ends with an About group (`Section` + `ListRow`, no new variant) opening the info sheet's new `data` topic; the info sheet can now carry one outside link (`Info.link`). The site already said this on its terms page.

## 2026-12-30 — web and app: chase win chance stated roughly

- The chase chart's figure reads `about N% chase`, to the nearest 5 (`roughPct`, `engine/chase-state.js`), and its empty state names a chase rain cut after it began. Copy only: no component, variant or token change.

## 2026-12-30 — web and app: Match Fancy stops before its own match

- A finished match's Match Fancy rows, market page, ground note and share card are scored on the matches before it; they counted the match itself (`historyCut`, `engine/fancy-edge.js`; same rule as the player rows). No component or token change.

## 2026-12-30 — web and app: hit rate on scan rows, props table by width

- `ScanEdge` is replaced by `ScanFigure` (web `mini-bars.tsx`, app `ui/scan-figure.tsx`): the hit rate on the row's side, with the model edge under it, or `of N` where there are too few games for an edge. A rate from under 5 games is never coloured (`rateBand` / `figureNote` in `engine/props-view.js`; web `lib/rate-tone.ts`), in the rows, the research table, the next-match tiles and the player page.
- The web props table is dense from 54rem of row width (container query), not from `lg`, so names no longer truncate on small desktop windows.
- Teams without a crest or flag show their initials on a disc (web `Monogram` in `badges.tsx`, app `TeamBadge`).
- Player page below `lg`: the chart sits above the stat tiles. The bar chart keys bars from the newest game and eases their height on a window change (off with reduced motion).
- Tips record card (web, matching the app): the curve starts where the latest 100 tips did and the caption says what they made. Match Fancy cards no longer preview a void line while another market is open (`previewFancy`).
- Search (web) is the whole screen below `sm`; its close button no longer covers the placeholder (`CommandDialog`). Recently viewed comes before Go to, web and app.
- Rows write "Perf pts" for Player performance on the web as the app does (`rowStatLabel` moved to `engine/props-view.js`). A line with no history (a saved in-play quote on a finished match) leaves the figure and chart blank instead of an empty axis.
- A hit rate from under 5 games is written as the count ("1/1", "3/4"), not a percent, on rows, tables, player and match cards, web and app (`rateText`, `engine/props-view.js`); the repeated "of N" goes. Row order is unchanged.
- Every priced player row shows the record going into its match (L5, L10, season, H2H, ground and chart), web and app: a finished match no longer counts itself on Pre-match rows (`entriesBefore`, `engine/hot-rows.js`), and its In-play rows, blank before, now have that record (`quoteHistory`). The web scores a row through `historyOf` instead of its own copy. No component or token change.
- Web form chart: a bar is capped in width, as in the app, so a player with one or two games no longer draws a block across the whole panel.

## 2026-12-27 — web: one site footer on every page

- `SiteFooter` (new, `components/app/site-footer.tsx`, columns `FOOTER_NAV` in `layout/nav.ts`) replaces `LegalNav` (removed) and the blog's own footer. It sits under every product page except admin and the sign-in return, not only Home, About and the legal pages; the blog passes its own columns. It also links the player, team, competition, umpire and trend directories. The legal pages' closing line moved into it. Referenced: brand-beside-columns footers in Marked's Explore (Navneet, Kartik Bansal). No new token; web only.

## 2026-12-26 — web and app: tip card as a timeline

- `TipCard` (`components/app/tip-card.tsx`, `mobile/src/ui/tip-card.tsx`): the Type / Stake / Odds / Result line (and the app's perforated tear) is replaced by result tiles for an open tip and a history timeline; web cards fill their grid row. Figures come from `tipPayoffs` / `tipSteps` (`engine/tip-label.js`). No new token; catalogue sample added.

## 2026-12-26 — web: ticker and search are named by what they show

- `LineTape` entries and `SearchField` drop their rewording `aria-label`, so the accessible name starts with the visible text (WCAG 2.5.3). The ticker adds match and direction as screen-reader text. No visual change, no new variant.

## 2026-12-26 — web: match page sections as grouped cards

- `GroupCard` and `FactRows` (`components/app/page.tsx`): the `DirectoryList` card shape, shared. Preview and Scorecard are `Section` + `GroupCard`.
- `MatchWeather` (new) replaces the single temperature line. `ScorecardAccordion` and the two expanders under the scoreboard are removed: **Scorecard** and **Odds graph** are section tabs.
- `FormGames` rows open the match page, or their details in place.

## 2026-12-26 — app: full type size on 360 dp Android

- `lib/fit.ts`: type now shrinks only below 360 dp (was 390), so a common Android phone no longer draws 8% small in half points; scaled sizes are whole points. `Badge` and tip-card initials use the semibold family instead of a forced weight. No new variant.

## 2026-12-25 — web: the graph loader on desktop Home

- `BrandLoader` (web twin of the app's) shows on desktop while Home is prepared: in place of the pre-rendered phone layout, which drew without the sidebar and then jumped, and in place of the props rows skeleton. Phones are unchanged.

## 2026-12-25 — web and app: one `Logo` with four variants and a drawn wordmark

- `Logo` (web `components/app/logo.tsx`, app `ui/brand.tsx`) replaces `BrandMark` and the typed "Fancy.cash": `full`, `mark`, `wordmark`, `stacked`. The name is our own round-ended lettering with ".cash" in the accent, so no font is involved. One drawing in `engine/logo.js`, also used by the share cards (`CARD_V` 20), the pre-rendered start page, header, blog, footer, sign-in and app splash.

## 2026-12-25 — web and app: the brand mark is rising stumps

- `BrandMark` (web, app, canvas cards), the app splash, favicons, app icons and `og.png`: the F with a ball is replaced by three rising stumps with a bail flying off the tallest, on the dark tile. `CARD_V` 19. No new variant.

## 2026-12-25 — app: match alerts sheet, toast lower where there is no dock

- `MatchBell` opens the shared `PickerSheet` with `ListRow` switches to pick a match's events. The switch moves from the notifications screen into `ui/toggle.tsx` (`Toggle`); no new variant.
- `ToastProvider` clears the dock and the live pill only on screens that draw them.

## 2026-12-25 — web and app: paused in-play lines fold away

- `PausedFold` (new, web and app): "Show N paused lines" under the open rows, the existing secondary button. No new variant.
- `InPlayBadge` shows the age of a price for 2 minutes before **Suspended**; a held price is dimmed.

## 2026-12-24 — app: a bell on the match page

- `MatchBell` (the existing `RoundButton`, beside Share) follows one match: told when it starts and how it ends. No new variant.

## 2026-12-24 — app: list rows that open nothing wrap their sub line to two

- `ListRow` without `onPress` (settings switches) no longer cuts its description. No new variant.

## 2026-12-24 — app: swipe to save no longer takes a scrolling touch

- A row claims the touch only after 36 pt of leftward drag, never for a rightward one.

## 2026-12-24 — app: match page tabs stay put; solid header on Android

- The match page's section tabs pin under the header once scrolled past; picking one starts that section at its top.
- Android draws no blur at all now (header solid like the tab bar). A full-width row lights up after 90 ms, so a swipe starting on it does not flash it. No new component or variant.

## 2026-12-24 — app: Tips units curve ends on the record figure

- When the record is longer than the curve's tips, the curve starts where the record stood before them, and the line under the figure says how much they added or lost. App only.

## 2026-12-24 — app: red is back for missed lines

- `miss` is the shared red again (bars, mini-charts, pills, negative edges); grey stays for did-not-play.

## 2026-12-24 — app: update prompts and "Check for updates"
- **Path:** `mobile/src/ui/update.tsx`, `ui/account-sheet.tsx`, `ui/sign-in-sheet.tsx`, `app/_layout.tsx`.
- An optional new build is offered in the shared `Sheet`; a build below the published minimum is covered by an `EmptyState` with a download button; a downloaded over-the-air update says so in a toast.
- Both account sheets end with a `ListRow` showing the version and "Check for updates". No new component or variant; app only.

## 2026-12-24 — app: notification settings

- New screen `app/notifications.tsx` and the once-only offer sheet `ui/notifications-host.tsx`, both from existing pieces (`Section`, `ListRow`, `Sheet`, `PickerSheet`, `Wheel`, `EmptyState`, `Button`) and the platform `Switch` in a row's right slot.
- Entry points: a Notifications button in the account sheet and a bell on Saved lines. App only; no new component or variant.

## 2026-12-24 — app: solid tab bar and live pill on Android

- The dock and the live pill are solid on Android (scroll frames met the 16 ms target only without the blur under them); iOS keeps the blur. No new component or variant.

## 2026-12-24 — app: tables on cards

- The shared boxed table (`TABLE_BLEED`: player, league, umpire, ground, toss, tips) is a card with no outline or row rules.
- Matchup and phase-runs heat tables are inset cards with shorter cells; the fancy line ladder drops its row rules.
- App only; no new component or variant.

## 2026-12-24 — app: match page scorecard, movement and Match Fancy

- Scorecard lists are cards with no row rules; not-out batters tinted; runs and wickets one size up; section heads as caps.
- Movement charts say how far the figure has moved; axis numbers sit above their rails; 'lines moved' chips are neutral with an amber arrow.
- Fancy rows: the edge sits in a pill, filled only when positive.
- App only; no new component or variant.

## 2026-12-24 — app: colour direction A
- **Path:** `mobile/src/ui/tokens.ts`, `app/_layout.tsx`.
- Fonts unchanged (Satoshi, Barlow Condensed); near-black surfaces, one green, grey misses; red kept for live and wickets; the chart's line is white.
- The app now differs from the website, which keeps the shared tokens.

## 2026-12-24 — app: the graph loader replaces skeletons
- **Path:** `mobile/src/ui/brand-loader.tsx`, `motion.tsx` (`Working`), `lazy-tab.tsx`; `skeletons.tsx` and `skeleton-routes.ts` removed.
- One loader (moving chart bars) for every page, list and pending score. The website keeps its own skeletons.

## 2026-12-24 — app design pass: frost, loaders, states, page tint
* Frosted dock, live pill and scrolled headers (`expo-blur`), solid fallbacks; edges fade into the page colour. The web stays opaque.
* `BrandLoader` for spoken waits; skeletons shimmer once per group; team overview uses the card-shaped skeleton.
* Empty and error states: art and a staggered entrance; `Unpriced` offers the priced stats.
* Player and team pages take a curated side colour across the whole page (no hero gradient).
* Player page: chart and prices first; next match, how out and the no-odds notice follow. Splits are one bar per group.
* Player header: compact identity row, then one card (line as the headline; hit rate, average, fair price). Phase runs is one green by depth; sheets take the page colour; the full scorecard folds with the accordion.

## Format

```
### YYYY-MM-DD — Component or token name
- **Path:** `site/src/...`
- **Change:** what landed (API, visual, token, catalogue)
- **Callers:** where it applies / what to re-check
- **PR:** #N (optional)
```

---

### 2026-12-24 — App: web parity pass (line moves, Preview and Ground tabs, team and ground pages, empty states)
- **Path:** `mobile/src/ui/{line-move,line-tape,match-preview,insight-cards,match-markets,team-overview,empty-state,ground-page,refresh}.tsx`, `site/packages/engine/lines.js` (`moveLabel`, `distinctMoves` moved from the web component).
- **Change:** the app gains the moved-line mark and tape, the match Preview and Ground tabs, the card-based team and ground pages (`InsightCard`, `SplitBar`, `RangeRow`, `FactRows`, `PhaseBars`, `RateRows`, `RankRows`, `LineBars`), the ghost-art `EmptyState` (`art` prop), native pull-to-refresh on subpages (`useRefresh`) and a short fade when a section's content changes. The match page drops the Custom line tab, as the site has.
- **Callers:** app Home, Props, Fancy, Tips-adjacent empty states, fixture, team, ground, venue, league, umpire, competitions, player.

### 2026-12-24 — Phone sponsor strip becomes a pill of the dock

- **Path:** `site/src/components/app/sponsor-banner.css`, `sponsor-banner.tsx` (`SponsorStrip`, `SponsorStripBar`), `site/src/index.css` (the dock's variables now also reach `.phone-strip`).
- **Change:** the edge-to-edge strip did not fit a floating bar. It is now a pill with the dock's width, corners, surface and shadow, above the open dock; when the dock folds to its button on scroll, the pill drops into the room beside it. No new variant.
- **Callers:** Shell (every page with the strip), blog, catalogue. Re-check at 320, 375 and 768, open and folded.

### 2026-12-23 — Blog article top, report list and scroll cues
- **Path:** `site/src/components/app/{blog-editorial.tsx,skeletons.tsx}`, `site/src/pages/{Blog.tsx,DesignSystem.tsx}`, `site/src/index.css`.
- **Change:** the article drops the author card (the byline already names the author), puts the standfirst above a narrower 16:9 cover, and its skeleton matches. New `BlogReportList` (title and date rows) replaces the thumbnail teasers for finished reports. The blog nav and prose tables fade at the right edge while there is more to scroll.
- **Callers:** `/blog`, all blog articles, the design catalogue.

### 2026-12-23 — Blog lead story keeps its own height
- **Path:** `site/src/index.css`.
- **Change:** the lead cover is no longer stretched to the story list's height (it was cropped to an unreadable blow-up once the list grew). It shows whole at 16:9 with category, title, summary and byline under it, and stays in view while the list scrolls.
- **Callers:** `/blog` "Latest stories". CSS only; no component API, variant or token change.

### 2026-12-23 — Sponsor ads through the blog

- **Path:** `site/src/components/app/sponsor-banner.tsx` (`SponsorStorySide`, `SponsorStory` `look`), `blog-editorial.tsx`, `pages/Blog.tsx`, `pages/TipsterReport.tsx`, `lib/blog.ts` (`splitStory`).
- **Change:** the blog has the phone strip (at the very bottom: it has no tab bar), the tall card beside a story from 1280 px, one card in the middle of a story or report, and one before the older reports.
- **Callers:** blog index, stories, tipster reports. Re-check at 375, 1024 and 1440.

### 2026-12-23 — FilterBar and ChipRow, one filter row

- **Path:** new `site/src/components/app/filter-bar.tsx`; `pill-group.tsx`, `pill-tabs.tsx`.
- **Change:** a page's chip row is `FilterBar` > `ChipRow`; the gutter, gaps, sticky band, button at the right and applied filters are set there. `PillGroup chips` is the control height (was 32 px beside a 36 px button). `PillTabs` is the segmented control, no longer an underline, and takes the page's filters in `filters`; `scrollable` is gone (it always scrolls). The team squad's role filter is a segmented switch beside its heading. `filter-bar.test.tsx` fails on a hand-built row.
- **Callers:** Props, Match Fancy, Player, Tips, Leagues, Grid / Custom line, Odd / Even, Umpire, Team, Ground, the shared market explorer, league page tabs. The fixture page's tab bar keeps `StickyFilterBand` (it holds the pinned score strip).

### 2026-12-23 — Team and ground pages, one layout

- **Path:** `site/src/pages/Team.tsx` (was the team half of `Markets.tsx`), `components/app/fixture-ground.tsx`, new `components/app/insight-cards.tsx`, `match-markets.tsx`, `ground-mark.tsx`.
- **Change:** both pages are a coloured hero, section tabs, one format row, then cards that each answer one question. `InsightCard` (title, one figure, the picture behind it) holds `RateRows` (separate rates), `SplitBar` (two shares of a whole), `RangeRow` (usual range and average), `PhaseBars`, `RankRows` (ranking with a bar against the leader) and `FactRows`. `MatchMarkets` is the market explorer both pages share, in place of the team page's raw tables; past 40 matches its bars show the last 40. `GroundMark` is our own drawing of a ground, `GROUND_ACCENT` its turf colour. `Squad` rows end with runs or wickets. `GroundPhaseHeat` is gone (`PhaseBars` over the same `groundPhaseHeat` rows).
- **Callers:** `/team/:id`, `/venue/:id`, `/fixture/:id/ground`, and the Ground tab of a match (same cards, no hero or tabs).

### 2026-12-23 — Sponsor cards inside phone pages

- **Path:** `site/src/components/app/sponsor-banner.tsx` (`SponsorFeed`, `useFeedAds`, `SponsorMatchCard` `chart`), `site/src/lib/sponsor.ts` (`feedSpots`, `stripPath`), `site/src/lib/sponsor-copy.ts` (`holdCopy`), `hot-props.tsx`, `hot-home.tsx`, `tournament-stats.tsx`, `Lists.tsx`, `Tips.tsx`, `Fixtures.tsx`, `Player.tsx`, `Markets.tsx`, `DesignSystem.tsx`, `docs/SITE.md`
- **Change:** phones and tablets had one swiped-to card and the strip. The compact card now also sits inside the Home, Player props, Fancy and Tips lists (three at most each), and a taller one with the example trading screen on match, player, league, team and ground pages. Every other sub page has one too: inside the directories (`DirectoryList`), at the foot of a match's sub pages, umpires and tools (`SponsorFoot`), and in the blog (`SponsorStory`). The strip and side column cover all of them. Messages now name real coming matches and competitions (`lib/sponsor-fixtures.ts`). At the maintainer's request.
- **Callers:** from `lg` only the messages, the side column's extra pages and the blog change. Re-check at 375, 820 and 1440.

### 2026-12-23 — No link or filter button alone on a row

- **Change:** a page's one extra link or its `FilterButton` sits at the right end of the pill row, never on a row of its own. New `RowEndLink` (`components/app/chip.tsx`): a link with `FilterButton`'s look and place. Tips ("Reports", was a green text link above the pills) and Leagues ("See all", was a loose link above them) use it. Match Fancy's filter joins the team chips when there is no line-phase control, Toss's sits in the header of "Tosses by team", and a team's or ground's Markets filter in the format row or the section header.
- **Shape:** buttons with the chip radius (`FilterButton`, `RowEndLink`) are true pills like the ones beside them; the squircle rule had squared them off.
- **Callers:** Tips, Leagues, Match Fancy, Toss, Markets, and every `FilterButton`. Re-check at 375 and 1440.

### 2026-12-23 — Tape of moved lines under the header

- **Path:** `site/src/components/app/line-ticker.tsx`, `site/src/components/app/line-moves.tsx` (`moveLabel`), `site/src/components/layout/Shell.tsx`, `site/packages/engine/lines.js` (`tickerMoves`), `site/packages/engine/market-series.js` (`oddsMove`, `briefSeries`), `site/src/index.css`, `site/src/pages/DesignSystem.tsx`, `docs/SITE.md`
- **Change:** adds `LineTape`, a 36 px moving strip of real pre-match line moves (market, old line, new line, change), price moves at the same line ("over 24.5 @ 1.67 → 1.83") and live match odds (a red dot, "India to win @ 2.01 → 1.71"), at the maintainer's request. Green for up and red for down, as on a price tape; the "was 16.5" marks on rows stay amber.
- **Callers:** Shell, on Fixtures, Player props and Fancy. Re-check at 375, 820 and 1440, and with reduced motion.

### 2026-12-23 — Fancy's date row sits where Player props' does

- **Path:** `site/src/pages/Lists.tsx`
- **Change:** Fancy's `DateStrip` and its skeleton take `flush`, so on phones and tablets the days start at the same height under the title on both tabs (they were one stack gap lower on Fancy).
- **Callers:** Fancy only. Re-check at 375 and 820.

### 2026-12-23 — Sponsor messages that change

- **Path:** `site/src/lib/sponsor-copy.ts`, `site/src/components/app/sponsor-banner.tsx`, `site/src/pages/DesignSystem.tsx`, `docs/SITE.md`
- **Change:** the four sponsor creatives take their words from a pool of 11 messages: a new one on every page, one about the page first, never the same on two ads at once. The creatives accept a fixed `copy` for the catalogue, which shows every message. The welcome credit now says it is paid back as fee rebates. The cards are the sponsor's orange on some pages and near-black on others (`orangeAt` in `lib/sponsor.ts`; the kit's white logo on both); the phone strip and the side column stay near-black. `SponsorTowerCard` fills the window's height, with an example trading screen (`sponsor-market.tsx`: price line, Yes / No, order book) that moves for 28 seconds and rests; reduced motion keeps it still.
- **Callers:** Home, the phone strip, the side column and the static banner. Re-check the longest lines at 375.

### 2026-12-23 — Sidebar, top bar, date row and empty states

- **Path:** `site/src/components/layout/{AppSidebar,Shell,Header,IosTabBar,GlobalSearch}.tsx`, `site/src/components/app/{date-strip,hot-props,fixture-card,viz,skeletons,empty-state,hot-home}.tsx`, `mobile/src/ui/charts.tsx`, `site/src/components/layout/nav.ts`, `site/src/lib/header-slot.tsx`, `docs/SITE.md`
- **Change:** the sidebar moves to its own file: taller rows, the phone dock's icons (filled and green on the current section, one icon set for both), a clear highlight, no "Play" label, and a Matches list below. The top bar has one desktop layout on every page: the logo in the sidebar's column, the section name at the content edge, a compact search and a Sign in button on the right, framed by hairlines. Match pages no longer lose the search and account or change the bar's colour. Signed out, the bar has Sign in and Sign up; both open the one sign-in window.
- **Phone header:** `TabTitle` sits on the bar's own row, beside search and account, instead of on a second row under an empty bar.
- **Date row (`DateStrip`):** from `lg` it is the segmented track of the other tabs, weekday and date on one line, as wide as its days. Phones keep the seven-day row.
- **Props rows:** the match chips and the prop chips start on the same edge as the days and the table (`StickyFilterBand` already bleeds, so a row inside it must not bleed again). `MatchChip` crests sit side by side, so initials are never covered.
- **`DismissalMix`:** the ring names every colour beside it with its count and share (web), and its count (app); no two kinds share a green.
- **`EmptyState` (web):** centred, no box: a ghost of what belongs there (`art`: rows, match, chart, search) replaces `icon`, then a title, one line and one button that leads somewhere (See pre-match, the next day with lines, Clear filters). `compact` is the words alone in a dashed slot. The app's keeps its icon look for now.
- **Callers:** every page from `lg`. Re-check Home, a match, a player and a team at 1024 and 1440, open and collapsed; Player props, Fancy, Tips and Leagues at 375.

### 2026-12-23 — Sponsor side column on desktop inside pages

- **Path:** `site/src/components/app/sponsor-banner.tsx`, `site/src/lib/sponsor.ts`, `site/src/components/layout/Shell.tsx`, `site/src/components/app/{page,hot-props}.tsx`, `site/src/pages/DesignSystem.tsx`, `docs/SITE.md`
- **Change:** adds `SponsorTowerCard` (animated, tall and narrow) and `SponsorRail`, a 16rem sticky column right of the page from 1400 px, drawn only where the sponsor is shown. `SponsorBanner` now shows from `lg` to 1400 px, so a page never carries both. In the dense props table the prices and the hit rates no longer wrap from 1400 px. `CardGrid` shows two cards a row beside the column until 1700 px, where three fit again.
- **Callers:** Shell on every path in `railPath`. Re-check `/props`, a match and a player at 1024, 1366, 1400 and 1440.

### 2026-12-23 — SponsorBanner follows the sponsor's brand kit

- **Path:** `site/src/components/app/tiprun-logo.tsx`, `sponsor-banner.tsx`, `sponsor-banner.css`
- **Change:** the supplied white logo and icon replace the typed wordmark; the logo no longer moves (the offer lines and the button still do); minimum sizes and the kit's colours on a flat ground.
- **Callers:** all three sponsor creatives. Re-check at 390 and 1280.

### 2026-12-23 — SponsorBanner

- **Path:** `site/src/components/app/sponsor-banner.tsx`, `sponsor-banner.css`, `site/src/lib/sponsor.ts`, `site/src/lib/useCountry.ts` (`useGeo`), `site/src/components/app/fixture-card.tsx` (`FixtureRail` `second`), `site/src/components/layout/Shell.tsx`, `site/src/pages/DesignSystem.tsx`
- **Change:** a labelled direct sponsor as a static banner, an animated match-size card and an animated phone strip, in the sponsor's own colours and typefaces, scoped to its CSS file. Hidden, with no layout, where the sponsor does not accept sign-ups or the place is unknown.
- **Callers:** Home rail (card), phone strip on the tabs, match and player pages, static banner on `/props`, `/fancy` and the fixture Fancy tab from `lg`. Re-check at 390 and 1280.

### 2026-12-21 — Fuller graded report articles

- **Path:** `site/packages/engine/tip-report.js`, `site/src/pages/TipsterReport.tsx`, `site/src/lib/tip-report-feed.ts`, `docs/JOURNAL.md`, `docs/DESIGN_SYSTEM.md`
- **Change:** report articles now draw selected calls from more tipsters, describe the busiest markets and include every tipster's form. Pick detail distinguishes a recorded result from a linked position close, and the period prose follows the corrected grade totals. The existing editorial components, tokens and catalogue remain the shared presentation.
- **Callers:** live and past weekly and monthly report articles; check periods with both result and position grades.

### 2026-12-21 — Report articles with attributed tip context

- **Path:** `site/src/components/app/blog-editorial.tsx`, `site/src/pages/TipsterReport.tsx`, `site/src/pages/Blog.tsx`, `site/src/index.css`, `site/src/pages/DesignSystem.tsx`, `site/packages/engine/tip-report.js`, `site/api/tips.js`
- **Change:** weekly and monthly articles now lead with prose and selected open and settled calls. `BlogTipCallout` uses shared Card and product colors for the pick, result and a cleaned public post note; private transcripts remain hidden. Recent, relevant match news links appear only when available. The complete market, price and pick tables move to a native details appendix. The design catalogue previews the shared callout.
- **Callers:** live and archived week and month report articles on both hosts. Check a report with open tips, settled tips and no tips.

### 2026-12-21 — Web surfaces: no glass, one solid recipe

- **Path:** `site/src/index.css`, `site/packages/tokens/tokens.json` (removes `material` / `material-border`), `site/src/components/ui/{dialog,sheet,popover,dropdown-menu,select,sonner}.tsx`, `site/src/components/layout/{Header,Shell}.tsx`, `site/src/components/app/page.tsx`, `site/src/pages/blog.css`, `site/src/pages/DesignSystem.tsx`, `site/src/lib/design-tokens.test.ts`, `docs/DESIGN_SYSTEM.md`, `docs/SITE.md`, `docs/IOS_AUDIT.md`
- **Change:** audited every web backdrop-filter surface and removed glass from the web. Menus, dialogs, sheets, popovers, toasts and the account menu share the opaque `overlay-surface` (popover tone + inset hairline); the scrolled `Header` and `StickyFilterBand` share the solid `chrome-bar` (`--background`); the phone dock is solid `--card`; the desktop sidebar shows the page canvas; the Journal header is solid ink. Removed the `material` / `material-border` tokens and `.material` utility. The design-token test now fails if web source uses `backdrop-filter`, `backdrop-blur` or `backdrop-saturate` again.
- **Callers:** every dialog / sheet / popover / dropdown / select / toast, the phone dock, header and sticky bands, sidebar, `/blog` header, `/design-system` iOS controls stage. Re-check at 390 and 1280, including a tinted player page.

### 2026-12-21 — AndroidAppBanner removed

- **Path:** deleted `site/src/components/app/android-app-banner.tsx`, `site/src/lib/android-app.ts`, `site/src/lib/android-app.test.ts`; `site/src/components/layout/Shell.tsx`, `site/src/pages/DesignSystem.tsx`, `site/src/lib/design-tokens.test.ts`, `site/src/components/design-system/inventory.generated.json`, `.github/workflows/site.yml`, `docs/SITE.md`, `docs/OPERATIONS.md`
- **Change:** removed the Android web install banner (Download / dismiss strip above the header) and its eligibility and download helpers. `ANDROID_APP_URL` / `VITE_ANDROID_APP_URL` is no longer read. Asset Links + `related_applications` stay for Android App Links.
- **Callers:** none — product shell and the `/design-system` catalogue no longer mount it.

---

### 2026-12-20 — Blog color alignment with product

- **Path:** `site/src/index.css`, `site/src/main.tsx`, `site/scripts/seo.mjs`, `site/src/pages/DesignSystem.tsx`, `docs/JOURNAL.md`
- **Change:** the editorial layout now inherits the shared product dark tokens for canvas, cards, green accent and browser theme. The separate yellow and charcoal blog palette and `blog-dark` class are removed; the catalogue preview reads the values from `tokens.json`.
- **Callers:** `/blog`, all blog articles and tipster reports on both hosts.

### 2026-12-20 — Blog reading components

- **Path:** `site/src/components/app/blog-editorial.tsx`, `site/src/components/app/skeletons.tsx`, `site/src/pages/TipsterReport.tsx`, `site/src/pages/Blog.tsx`, `site/src/App.tsx`, `site/src/index.css`, `site/src/pages/DesignSystem.tsx`
- **Change:** category links, key points and report tables are shared blog components; report tables use the shadcn Table primitive and match Markdown tables. The blog has its own static route and report skeletons, replacing the stats Shell loading flash. Article text, headings and table rows use one dark editorial style.
- **Callers:** listing categories, all blog articles and live or archived tipster reports. Catalogue preview under Data.

### 2026-12-20 — Dark cricket blog publication

- **Path:** `site/src/components/app/blog-editorial.tsx`, `site/src/pages/Blog.tsx`, `site/src/index.css`, `site/src/main.tsx`, `site/scripts/seo.mjs`, `site/src/pages/DesignSystem.tsx`
- **Change:** the blog adopts the supplied dark cricket publication's yellow masthead, charcoal canvas, category tabs, image-led feature with overlaid headline, compact side headlines and article order (headline, metadata, full-width cover, author, summary, body). It keeps Fancy.cash branding and green covers, with no sidebar or ads. Blog colors are isolated under `blog-dark`.
- **Callers:** `/blog`, cricket articles and tipster reports on both hosts. Check 390px and desktop widths.

### 2026-12-20 — Blog light reading canvas

- **Path:** `site/src/index.css`, `site/src/main.tsx`, `site/scripts/seo.mjs`
- **Change:** the blog uses the shared light semantic roles, with a soft page background, white cards and a deep green accent. Blog HTML and browser chrome declare the light theme on direct visits; the product retains its dark theme.
- **Callers:** `/blog`, blog articles and tipster reports on the product and blog hosts. Check contrast and cover balance at phone and desktop widths.

### 2026-12-20 — Cricket blog lead and report feed compatibility

- **Path:** `site/src/pages/Blog.tsx`, `site/src/components/app/blog-editorial.tsx`, `site/src/lib/tip-report-feed.ts`, `site/src/index.css`, `site/content/blog/`, `site/public/blog/covers/`
- **Change:** the index now leads with cricket analysis stories and places tipster reports in a smaller section; the left sidebar and the tipster-first eyebrow are removed. New cricket covers keep the existing dark green cricket-ball treatment and bold headline type. The article uses a centered wide desktop canvas with the headline beside the cover and full-width tables. The report client reads bounded slices from an older tips feed when the dedicated record response is absent, and refuses partial totals.
- **Callers:** `/blog`, cricket story routes and weekly/monthly tipster report routes. Review at phone and desktop widths.

### 2026-12-20 — Blog editorial hierarchy

- **Path:** `site/src/components/app/blog-editorial.tsx`, `site/src/pages/Blog.tsx`, `site/src/index.css`, `site/src/pages/DesignSystem.tsx`, `docs/JOURNAL.md`
- **Change:** the existing blog routes use a dark reading canvas, a desktop section rail, a large weekly lead report beside compact monthly and previous-week headlines, editorial archive rows, and a narrow article column with related reading. `BlogLayout`, `BlogArticleFrame`, `BlogCover` and `BlogSectionHeading` centralize the frame; listing and rail cards use shadcn `Card`, and actions use shadcn `Button`. The catalogue previews the shared heading and cover. Visible branding says Blog throughout.
- **Callers:** `/blog` and `/blog/<slug>` on the product host, plus root and story routes on the blog host. Review at phone and desktop widths.

### 2026-12-20 — Dynamic fixture and scorecard titles carry the live score
- **Path:** `site/src/lib/title.ts`, `site/pages/Fixtures.tsx`, `site/packages/engine/live.js`
- **Change:** `fixturePageTitle` / `fixtureScoreTitle` lead the browser title with both sides' totals as soon as a side has batted (a Test keeps both innings), say "live score" while the match is live, and update as the live query refreshes. The standalone scorecard page's `PageTitle` sub-line now shows the same score beside the session/result. `fixtureSideScore` is shared with the fixture scoreboard so the two readings never disagree. No component or token changes.
- **Callers:** `/fixture/:id` (all tabs), `/fixture/:id/scorecard`, and the fixture page's `MatchScoreboard` scores. Re-check a live chase and a finished archived match.
- **PR:** (dynamic score page title)

### 2026-12-19 — Fancy.cash Journal: brand alignment

- **Path:** `site/src/pages/Blog.tsx`, `site/src/pages/blog.css`, `site/src/lib/blog.ts`, `site/content/blog/*.md`, `site/public/blog/covers/*.svg`, `docs/JOURNAL.md`
- **Change:** corrects the Journal's first cream-and-vermilion editorial pass to the Fancy.cash identity: the real `BrandMark`, Fancy.cash wordmark + green Journal label, `--background`/`--card`/`--primary`/`--muted-foreground` tokens, Satoshi reading copy and Barlow Condensed display type. Pill category filters, rounded surface cards, a green CTA, green table headers and a dark footer replace the warm-paper styling and all five covers; the old identity colours are gone. Adds an optional `keyPoints` field rendered as the top Key points summary, following the supplied match-tips reference. Layout, `/blog` routing, static HTML and data-bypass references are unchanged.
- **Callers:** `/blog`, `/blog/<slug>`, the About-page Journal link and the Journal previews in `docs/readme/journal*.jpg`. Re-check at 1440 and 390.
- **PR:** #789

### 2026-12-19 — Fancy Journal editorial sub-brand

- **Path:** `site/src/pages/Blog.tsx`, `site/src/pages/blog.css`, `site/src/lib/blog.ts`, `site/packages/engine/blog.js`, `site/src/App.tsx`, `site/src/main.tsx`, `site/src/lib/data.tsx`, `site/scripts/seo.mjs`, `docs/JOURNAL.md`
- **Change:** a separate publication surface at `/blog` and `/blog/<slug>`. It deliberately does not use the dark stats Shell: warm paper (`#f3eedf`), ink `#111813`, vermilion `#df3f20`, deep green `#173f31`, Barlow Condensed display against Georgia reading copy, a Fancy Journal masthead, oversized cover story and numbered story cards. Scoped `.fj` CSS plus `html.fj-on` (removed on leave); no existing design tokens changed. The direct `/blog` route bypasses the stats data provider so the blog loads without downloading match data. Supports Markdown images/figures, tables, lists, quotes, code and links; one cover story and category filters.
- **Callers:** `/blog`, `/blog/:slug` only; the About page links to it. Static HTML/metadata, Article JSON-LD and sitemap URLs are generated for it. Authoring and launch notes: [docs/JOURNAL.md](JOURNAL.md).
- **PR:** #788

### 2026-12-17 — Live-state contrast: selected match chips and scoreboard ink
- **Path:** `site/src/components/app/{fixture-card,status-label,match-scoreboard,live-board}.tsx`
- **Change:** the selected home match chip sits on the white action ink (`bg-action`), so its LIVE/session status label also switches to `text-action-foreground` instead of red/amber on green. The on-air pulse now uses `bg-current`, so it follows that ink automatically. The scoreboard's pale secondary ink moves from `text-white/70`–`/75` to `/85` (4.86:1 worst case after the 55% team-colour mix; Australia gold was 4.18 at /75), and live-batter links get a 24px-tall touch area. These states only appear when the schedule has a live match, so they were not in the pre-match audit data.
- **Callers:** Home Props fixture chips, Fixture Props/Match Fancy match chips, MatchScoreboard's team halves and LiveBoard's batter links. Post-deploy axe scan at 390/1280.

### 2026-12-17 — Web breakpoint/contrast audit: overlay layer, touch fields, heat ink, segmented phase
- **Path:** `site/src/index.css` (`overlay-layer`, coarse-pointer field size), `site/src/components/ui/{dialog,sheet,popover,dropdown-menu,select,tooltip}.tsx`, `site/packages/tokens/tokens.json` (`miss`), `site/src/lib/heat.ts`, `site/src/components/app/{home-phase-bar,pill-group,scroll-row,tournament-stats,empty-state,fixture-card,fixture-ground,heat-grid,matchup-splits,viz,chart}.tsx`, `site/packages/engine/phase-splits.js`, `site/src/pages/{Player,Lists,Simple,Legal}.tsx`, `site/src/App.tsx`
- **Change:** portaled dialogs, sheets, popovers, menus, selects and tooltips share the `overlay-layer` utility at z 70, above the dock (60) and header (50); Google sign-in and global search no longer sit under the phone tab bar. `(pointer: coarse)` fields are 16px so iOS does not zoom on focus. `miss` moves from `#ff0000` to `#ff6b6b`, and heat values use `text-foreground` on their coloured fills (the /45 and /20 red/green washes failed AA on the plain and tinted canvases); template chips (heat, player game log, lost scores) no longer stack extra opacity on muted text. `HomePhaseBar` uses `PillGroup sub` (a radio group) instead of tabs with dangling `aria-controls`; counts inherit the active segment ink. The `PillGroup chips` mask is removed (it faded the last chip at every width, even when the row did not overflow), the `ScrollRow` regions are keyboard-focusable, the season-by-season bars are 24px targets in a keyboard-scrollable group, phase-heat rows carry the date so the last eight innings are distinct, glossary selects and route-level empties (404, Fixture gone) get accessible names/headings, and legal inline links have underlines.
- **Callers:** every dialog/search/sign-in/popover, all touch-width forms and filters, Player, Team, Venue, Fixture Ground, Home phase switcher, Leagues season chart, player phase heat, every scrollable filter strip, glossary, docs, 404. Screens tested at 320–1920px.

### 2026-12-16 — Put back the stats widgets the Dec 15 merges dropped
- **Path:** `site/src/pages/{Player,DesignSystem}.tsx`, `mobile/src/app/player/[idx].tsx`, `mobile/src/ui/ground-page.tsx`
- **Change:** no new components or looks. Web Player shows `DismissalMix` under the hit-rate figures and `PlayerPhaseHeat` above Matchups again; the app player page shows `HitRateCurve` under the bars, `DismissalMix` under the figures and `PlayerPhaseHeat` again; the app ground page shows the p10–p90 rows, the "No ground stats yet" empty state and `GroundPhaseHeat` again, beside `FixtureWinProb`. Catalogue stages for Manhattan + Worm, HeatGrid, DismissalMix, Umpire summary strip, HitRateCurve and WinProbPlot are back, with links in the Data section. Tests now check each page still renders its widget.
- **Callers:** web + app Player, app Ground, `/design-system` Data section.

### 2026-12-16 — SourceMark sheet glyph
- **Path:** `site/src/components/app/source-mark.tsx`, `mobile/src/ui/source-mark.tsx`
- **Change:** `source === "sheet"` renders a grid mark (EdgeGod and later spreadsheet tipsters); X and Telegram unchanged.
- **Callers:** Tips tip cards / tipster face (web + app)
- **PR:** (edgegod sheet tipster)

### 2026-12-15 — Matchup splits (pace/spin · LHB/RHB)
- **Path:** `site/src/components/app/matchup-splits.tsx`, `mobile/src/ui/matchup-splits.tsx`, `site/packages/engine/matchups.js`, `site/src/lib/heat.ts` (`relativeHeat` / `heatGridRows`)
- **Change:** Player-page Matchups section: compact heat table (rateClass cells) for batter vs pace/spin and bowler vs LHB/RHB from shard companions `mw` / `bw`. Coverage note: style/hand from player profiles, not ball-tracking. Design-host demo stage. Coexists with phase-heat `ph` and bowler `kd` on the same shards.
- **Callers:** web + app Player pages; DesignSystem data stage
- **PR:** (matchup-splits branch)

### 2026-12-15 — Restore builder columns after feature-merge conflicts
- **Path:** `src/cricket_site/build.py`, `parse.py`, `site/src/pages/Fixtures.tsx`, DesignSystem Data stage
- **Change:** Re-combined `fowb`, umpire shards, chase `tg`, and batter phase `ph` after parallel PR merges dropped columns; restored fixture Innings tab + catalogue stages (Manhattan/Worm, HeatGrid, DismissalMix, HitRateCurve).
- **Callers:** site data build, fixture Innings / Ground, design-system catalogue.
- **PR:** restore-stats-merge

### 2026-12-15 — WinProbPlot (chase win probability)
- **Path:** `site/src/components/app/win-prob.tsx` · `site/packages/engine/chase-state.js` · app twin `mobile/src/ui/win-prob.tsx`
- **Change:** Shared chase win-probability line from `matches.json` `ov`/`fow`/`tg` using the backtested RRR heuristic. EmptyState when target/tape missing (never zeros). Catalogue stage on `/design-system`.
- **Callers:** Fixture Ground tab (`FixtureWinProb`); design-system PreviewFrame.
- **PR:** (win-prob pipeline)

### 2026-12-15 — HitRateCurve (hit rate by line)
- **Path:** `site/src/components/app/hit-rate-curve.tsx`, `mobile/src/ui/hit-rate-curve.tsx`, engine `windows.js` (`hitRateCurve` / `curveAt`), DesignSystem Data stage; ChartBars faint 50%/100% rails
- **Change:** Curve of hit rate across half-lines from existing ChartBars/windows entries (DNP/VOID out, pushes void, same `windowRate` rules). Exact rates, 0–100% axis, no smoothing. Tap picks the line. Web + app player page; ResultView. Catalogue stage next to ChartBars.
- **Callers:** `/player/:idx`, ResultView (`/pair`), `/design-system` HitRateCurve stage, app `player/[idx]`.

### 2026-12-15 — Umpire summary strip
- **Path:** `site/src/pages/Umpire.tsx`, `site/src/pages/Simple.tsx` (`UmpiresPage`), `mobile/src/app/umpire/[id].tsx`, DesignSystem "Umpire summary strip", `packages/engine/umpires.js`
- **Change:** New `/umpires` directory and `/umpire/:id` detail (format filter, StatTiles for LBW share / wides / noballs / matches, DRS table). Catalogue stage shows the summary strip plus the honest empty when a format has no reviews. App twin uses the same Metric + EmptyState jobs.
- **Callers:** Umpire research pages; design-host data section.
- **PR:** (this branch)

### 2026-12-15 — DismissalMix (player how-out)
- **Path:** `site/src/components/app/viz.tsx`, `mobile/src/ui/charts.tsx`, `site/packages/engine/how-out.js`
- **Change:** Shared how-out mix on the player page: donut when three or more slices, bars otherwise. Scraped `k=-1` is “not recorded”, never guessed. Bowler-credited kinds (`kd` on a spell) use the same viz. Catalogue stage added.
- **Callers:** Player (web + app). Builder publishes `bowl.kd` and innings `fowb` (legal balls at each fall; Crex 5/6 on totals-only after `fix_fall`). `fowb` on ball-by-ball matches matches the manhattan PR if that lands first — additive.

### 2026-12-15 — HeatGrid (phase runs)
- **Path:** `site/src/components/app/heat-grid.tsx` + `phase-heat.tsx`; `mobile/src/ui/heat-grid.tsx` + `phase-heat.tsx`; `site/src/lib/heat.ts` (`relativeHeat`); engine `phase-splits.js`; DesignSystem Data & metrics stage
- **Change:** Shared 2-D `HeatGrid` (cells `{text, p}`, `rateClass` / `rateStep` tokens, RateHeatStrip cell recipe). No unnamed variants. Ground shows this-match innings + venue 1st/2nd PP / middle / death; player last-N innings; squad batter totals. Missing over tape is a dash, never a zero.
- **Callers:** Fixture / venue Ground, Player, team Squad (web + app)

### 2026-12-15 — Prop rows: Expected / NB p (pipeline fit)
- **Path:** `site/src/components/app/hot-props.tsx` (`NbFitMark`, dense **Expected** column), `mobile/src/ui/prop-row.tsx`, `engine/props-view.js` (`nbFitTag`), catalogue `row-density-demos.tsx`
- **Change:** Prop rows show the pipeline NB mean and P(over) when `book_lines.json` carries `expected` / `model_prob`. Labels are **Expected** and **NB p**, distinct from hit-rate **Model edge** / compact **Edge**. Both fields are omitted when there is no fit. Fancy rows are unchanged.
- **Callers:** Hot props, fixture Props, Home mix compact meta, app PropRow; `/design-system` rows stage.

### 2026-12-15 — ManhattanBars + WormPlot (innings charts)
- **Path:** `site/src/components/app/innings-charts.tsx`, `site/packages/engine/innings-charts.js`, `mobile/src/ui/innings-charts.tsx`, DesignSystem Data stage
- **Change:** Shared Manhattan (runs/over) and worm (cumulative + wicket markers) from `matches.json` `ov` / `fow` / new `fowb` (legal balls at fall). Exact markers when `fowb` is present; otherwise approximate and labelled. Missing tape → EmptyState, never zeros. Fixture **Innings** tab (web + app).
- **Callers:** `/fixture/:id?tab=innings`, design-system catalogue, app fixture Innings tab.
- **PR:** #679

### 2026-12-15 — Toss impact table; Ground stats p10–p90
- **Path:** `site/packages/engine/toss.js` (`tossImpact`), `site/src/lib/ground.ts` (`groundSummary` percentiles), `site/src/pages/Toss.tsx`, `mobile/src/ui/toss.tsx`, `site/src/components/app/fixture-ground.tsx`, `mobile/src/ui/ground-page.tsx`, DesignSystem DataTable stage
- **Change:** Toss tab mounts a decision × result table (bat / field × toss winner won / lost the match) on the existing `DataTable` + `EmptyState` (no new variant). Ground stats adds hairline p10–p90 rows for 1st inns, 2nd inns and powerplay from `pctiles` in the engine; `EmptyState` when the sample is empty; the existing amber small-sample note under 10 matches stays. Catalogue DataTable stage shows the toss-impact columns.
- **Callers:** fixture Toss tab (web + app); Ground stats on `/venue/:id` and `/fixture/:id/ground` (web + app).
- **PR:** #680

### 2026-12-14 — Reverted: the Dec 13 design changes
- **Path:** shell, desktop layouts, empty states, labels and units, share cards (PRs #609, #611, #613, #615, #618)
- **Change:** all five were reverted at the owner's request, so `NotFoundState`, `MiniBarsLegend`, the FixtureRail grid, DirectoryList columns, the team rail, the shell width cap and header search pill, the edge % format and zone labels, and card version 19 are gone. Components and tokens are as they were on Dec 12. Data fixes merged since, the server 404s and page titles (#624), the home first paint fix (#625) and the status page stay.
- **Callers:** every page that used them is back to its previous markup.

### 2026-12-14 — Status page (outside the site)
- **Path:** `status/page.js`
- **Change:** a server-rendered page on its own Worker, so it opens when the site does not. It takes its colours from `site/packages/tokens/tokens.json` (canvas, surface, hairline, secondary ink, hit, amber, miss) and draws the grouped list and state badge itself; no React component, no new token and no new site variant. System font: the site's fonts are served by the site.
- **Callers:** `/` and `/admin` of the status Worker only. A change to those colour tokens reaches it on its next deploy.

### 2026-12-12 — Player Share PNG
- **Path:** `site/cloudflare/card-html.js`, `site/cloudflare/cards.js`, `site/packages/engine/card-form.js`
- **Change:** Restored the 4:5 player poster on Cloudflare with the shared player history and bookmaker fields. The image has the player header, form and price grid, book lines with logos, and last-innings chart.
- **Callers:** Player Share button, player links in the card maker, and player poster requests to the bot API.

### 2026-12-12 — Social share cards
- **Path:** `site/cloudflare/card-html.js`, `site/cloudflare/cards.js`, `site/src/lib/share.ts`
- **Change:** Restored the dark page artwork with the Fancy.cash mark, site typography and page-specific content on Cloudflare. Match Fancy shares carry the selected market and team or match scope. Long team names wrap within the market artwork.
- **Callers:** Player, fixture and ground link previews and the Match Fancy detail Share button.

### 2026-12-11 — BroadcasterBadge; Preview drops the ground
- **Path:** `site/src/components/app/broadcaster-badge.tsx`, `match-preview.tsx`, `site/packages/engine/broadcasters.js` + `broadcaster-logos.js`, `site/api/broadcaster-logos.js`, DesignSystem MatchPreview stage
- **Change:** New `BroadcasterBadge`: the broadcaster's logo (a verified external URL, never a file in the repo) linking to its own page, else a name chip (the `BookBadge` fallback). Which ones render: `broadcastersFor` (source channel text -> known rights-holders available in the viewer's country from `/api/geo`; unknown country shows all known, unknown channel names are dropped). The logo URLs live in the Supabase table `broadcaster_logos`, filled by the `Broadcaster logos` workflow (open channel list, tv-logos via its CDN, free logo CDN, the site's own icon, then the brand-asset CDN by domain as a last resort when `BRANDFETCH_CLIENT_ID` is set; name AND country must agree; PNGs must be transparent) and read through `/api/broadcaster-logos`. Preview's meta line is "Watch" + badges + weather; the venue is gone (the Ground tab has it).
- **Callers:** fixture Preview.

### 2026-12-11 — MatchPreview: align to site standards
- **Path:** `site/src/components/app/match-preview.tsx`, `recent-form.tsx` (`FormGames` keeps gutter padding), DesignSystem MatchPreview stage
- **Change:** Dropped the stacked bordered cards. Sections use `label-cap` heads over edge-bleed hairline rows (`-mx-gutter lg:mx-0`); form reuses the Form-tab team head + `FormGames`; H2H is a plain row with a win bar; squads and press use `Item` rows (`PlayerFace` md, `font-label` names) like `Squad`.
- **Callers:** fixture Preview; `/design-system` MatchPreview stage.

### 2026-12-11 — MatchPreview: Crex prep + Form tab removed
- **Path:** `site/src/components/app/match-preview.tsx`, `site/pages/Fixtures.tsx`, `site/packages/engine/match-news.js`, DesignSystem MatchPreview stage
- **Change:** Preview is Crex-style prep: meta → form chips + last-game rows → H2H scoreboard → PillGroup squad tabs with `PlayerFace` → press cards with thumbnails (`image` from RSS/CSE/DOC). Fixture **Form** tab removed (`?tab=form` → preview). News parsers expose `safeImageUrl` / `rssItemImage`.
- **Callers:** fixture Preview; `/design-system` MatchPreview stage; FormHeadline/FormChips still used elsewhere.

### 2026-12-11 — MatchPreview: source form / H2H + squads
- **Path:** `site/src/components/app/match-preview.tsx`, `site/packages/engine/live.js` (`parseIvForm`, `parseIvH2h`, `sheetForm` / `sheetH2h`, `SHEET_AHEAD_MS`)
- **Change:** Preview shows source team form chips and H2H win counts from getIV4 (`tf` / `hth`), full named squads with Batter/Bowler/All Rounder labels, broadcast/weather when present, then news availability strips and our dataset meetings. Form prefers `match.sheetForm` over store form. Page fetches for upcoming priced matches extend to 21 days (`SHEET_AHEAD_MS`) so named squads appear like the source Match Updates page.
- **Callers:** fixture Preview tab (`Fixtures.tsx`). Local: `LIVE_LOCAL=1` + `LIVE_SOURCE_BASE` so `/api/live` carries squads before deploy.

### 2026-12-11 — MatchPreview: raw prep + news links
- **Path:** `site/src/components/app/match-preview.tsx`, `site/packages/engine/match-news.js`, `site/api/match-news.js`
- **Change:** Preview is raw match sheet (named squad / confirmed XI from live) plus free news/search link strips (availability / squad / preview) with soft tags; dropped last-N XI frequency as the hero “availability” story. H2H / form remain numbers only.
- **Callers:** fixture Preview tab (`Fixtures.tsx`). Needs `NEWS_SEARCH_URL` / `NEWS_RSS_URL` (optional SEARCH_*) on the Worker.

### 2026-12-09 — MarketPanel: Beta badge on Price & runs movement
- **Path:** `site/src/components/app/market-panel.tsx`, `mobile/src/ui/market-panel.tsx`, DesignSystem MarketPanel stage
- **Change:** Web: secondary `Badge` “Beta” beside the Price & runs movement label. App: native `Accordion` flush + `badge="Beta"` (haptics/spring chevron — not a web Pressable/icon port); phase rows use `filterBar` + `Segmented` (Props + Match Fancy).
- **Callers:** fixture MarketPanel expanders; fixture Props / Match Fancy phase chrome.

### 2026-12-09 — Pre-match / In-play line phase tabs
- **Path:** `site/src/lib/line-phase.ts`; `hot-props.tsx` / `match-fancy.tsx` / `fancy-lines.tsx`; mobile fixture Props, Match Fancy, `prop-row` / `fancy-row`; engine `keepLiveRow` / `filterLiveForTables` / `displayStanding`; DesignSystem PillGroup — sub
- **Change:** Fixture Props + Match Fancy (and home when a match chip is selected) split Pre-match vs In-play with existing PillGroup/Chips sub. In-play tab hides In play line badge (Suspended stays). Dual live is price-only; live-only grades vs `opened`. Tables drop dual on out/final or held ≥ 10 m (`UI_HOLD_MS`).
- **Callers:** fixture Props / Match Fancy web+app; `/props` when a match chip is on; Home all-match list filters to one phase.

### 2026-12-09 — Fixture page: denser nav, side-by-side expanders, sticky mini score
- **Path:** `site/src/pages/Fixtures.tsx`, `hot-props.tsx`, `match-fancy.tsx`, `market-panel.tsx`, `match-scoreboard.tsx` (`CompactMatchStrip`); app twins `mobile/src/app/fixture/[id]/index.tsx`, `market-panel.tsx`, `live-board.tsx`
- **Change:** Section tabs are underline (`PillGroup sub` / `LineTabs`); In-play/Pre-match is segmented with Filters pinned right; prop chips stay on their own row; ~tight gaps; Price & runs movement and Full scorecard stacked; compact sticky score after the board scrolls away; tighter header paddings.
- **Callers:** fixture page (site + app).

### 2026-12-09 — OverBalls: no next-ball pulse on innings break / all out
- **Path:** `site/packages/engine/live.js` (`expectsNextBall`), `site/src/components/app/live-board.tsx`, `mobile/src/ui/live-board.tsx`
- **Change:** Dashed “next ball” slot hides when the innings is over (innings break, all out, declared, 10 down, or no batter left). Short pauses (drinks / lunch / tea / rain / stumps) still show it.
- **Callers:** LiveBoard over tape (site + app).

### 2026-12-09 — MatchInfoRow: top of fixture header (above colour band)
- **Path:** `site/src/components/app/match-scoreboard.tsx` (`info` slot), `site/src/pages/Fixtures.tsx`, `mobile/src/ui/live-board.tsx` (`ScorecardCard`), `mobile/src/ui/match-header.tsx`, DesignSystem catalogue
- **Change:** Series · format · status row sits at the top of the header, above the colour score band, on canvas `background` (not card) so it reads apart from the band / live strip; OddsStrip stays below the strip.
- **Callers:** fixture header (site + app).

### 2026-12-09 — MarketPanel: odds graphs in accordion (scorecard twin)
- **Path:** `site/src/components/app/market-panel.tsx`, `mobile/src/ui/market-panel.tsx`
- **Change:** OddsStrip stays open; match-odds and session/run-line graphs sit behind “Price & runs movement” / “Hide price & runs movement” (same Accordion pattern as Full scorecard).
- **Callers:** fixture MarketPanel (site and app).

### 2026-12-09 — MoveChart: edge-to-edge plot (no inset card)
- **Path:** `site/src/components/app/market-panel.tsx`, `mobile/src/ui/market-panel.tsx`
- **Change:** fixture movement graphs drop the rounded ring card; `LinePlot` is full bleed of the MarketPanel section; title/chips stay gutter-padded.
- **Callers:** fixture MarketPanel OddsGraph / session graphs (site and app).

### 2026-12-09 — App OddsStrip: native board (not a web layout copy)
- **Path:** `mobile/src/ui/market-panel.tsx`
- **Change:** app OddsStrip is a horizontal-scroll native board — fixed-width market columns, thumb-tall Back/Lay cells (`tint` + `radius.sm`, Platform min heights), pending Badge for Suspended. Same job as web; not a flex/grid port.
- **Callers:** fixture MarketPanel (app).

### 2026-12-09 — OddsStrip: Suspended on 0 / 0 session or run line
- **Path:** `site/src/components/app/market-panel.tsx`, `mobile/src/ui/market-panel.tsx`; app `Badge` gains `pending` / `hit`
- **Change:** when session or run line is 0 / 0, a single amber wash panel (same width as Back/Lay) holds the pending `Badge` “Suspended”; still hidden after the idle window via `sessionShown`.
- **Callers:** fixture MarketPanel OddsStrip.

### 2026-12-09 — OddsStrip session / run line Back/Lay tiles
- **Path:** `site/src/components/app/market-panel.tsx`, `mobile/src/ui/market-panel.tsx`
- **Change:** session and run-line columns use the same Back/Lay tiles as match odds (higher = back, lower = lay), not a plain “a – b” figure.
- **Callers:** fixture MarketPanel OddsStrip (2-way and Test extras).

### 2026-12-09 — LinePlot rail captions + 2-way OddsStrip one row
- **Path:** `site/src/components/app/line-plot.tsx`, `mobile/src/ui/line-plot.tsx`, `site/src/components/app/market-panel.tsx`, `mobile/src/ui/market-panel.tsx`, Tips `PnlCurve` callers
- **Change:** `LinePlot` rails accept optional labels drawn left and right. `MoveChart` passes high / mean / low; Tips zero rail shows `0`. 2-way OddsStrip is one divided row (fav Back/Lay + session + run line); 3-way unchanged.
- **Callers:** fixture MarketPanel graphs and strip; Tips units curve; DesignSystem MarketPanel / PnlCurve.

### 2026-12-09 — MarketPanel OddsStrip: 2-way board matches Test tiles
- **Path:** `site/src/components/app/market-panel.tsx`, `mobile/src/ui/market-panel.tsx`
- **Change:** 2-way OddsStrip uses the same Back/Lay tile columns as Test (fav tiles + session / run-line columns in one divided row), not the old cramped label/value wrap.
- **Callers:** fixture page MarketPanel (site and app); DesignSystem MarketPanel stage.

### 2026-12-09 — MarketPanel: Test strip redesign + graph selection switch
- **Path:** `site/src/components/app/market-panel.tsx`, `mobile/src/ui/market-panel.tsx`, `mobile/src/lib/market.ts`, `site/packages/engine/market-series.js` (`selectionRun`)
- **Change:** Test/FC OddsStrip is three equal columns with Back/Lay tiles (not a cramped flex of bare figures). OddsGraph on a `match3` board gets home / Draw / away pills (`selectionRun`: only logged stretches for that selection). App twin matches. Catalogue shows the 3-way strip and the selection switch.
- **Callers:** fixture page MarketPanel (site and app); DesignSystem MarketPanel stage.

### 2026-12-09 — MarketPanel OddsStrip: Test 3-way board
- **Path:** `site/src/components/app/market-panel.tsx`, `mobile/src/ui/market-panel.tsx`, `site/packages/engine/live.js` (`parseMarkets` → `match3`)
- **Change:** when the live source prices home / Draw / away (`match3`), OddsStrip shows three columns (abbr + back + lay) instead of the favourite pair only. 2-way strip unchanged. Catalogue stage adds a Test demo under MarketPanel.
- **Callers:** fixture page MarketPanel (site and app); DesignSystem MarketPanel stage.

### 2026-12-08 — MarketPanel: right side, live end, live session first
- **Path:** `site/src/components/app/market-panel.tsx`, `mobile/src/ui/market-panel.tsx`, `site/packages/engine/market-series.js`
- **Change:** no new look or variant. Odds graph no longer swaps sides on short labels; graphs end on the live price; line chips ordered on now, to come, finished.
- **Callers:** fixture page (site and app).

### 2026-12-07 — SubLines (every line an in-play market moved through)
- **Path:** `site/src/components/app/book-table.tsx`; app twin `mobile/src/ui/book-table.tsx`
- **Change:** a "N lines" toggle in the `BookTable` pattern, opening time, score, line, over, under and result per line. Existing tokens only.
- **Callers:** finished match: in-play result rows (`SavedInplay`) and batter rows on Props (compact and dense on web, `PropRow` in the app). Nothing for a line that never moved.

### 2026-12-07 — App: UpcomingLeague (schedule-only tournaments)
- **Path:** `mobile/src/ui/upcoming-league.tsx`; `site/packages/engine/tournament.js` (`upcomingEvents`), `mobile/src/lib/league.ts` (`upcomingLeagues`)
- **Change:** a competition the schedule names but the match data has no event for is now a league chip (Live / Soon, up to 60 days ahead, after the featured live and due leagues) and opens a card of its scheduled fixtures instead of a season's stats; `/league/<seriesKey>` resolves it, and search lists it. Composed from the existing `ListRow`, `LeagueBadge` and token roles; no new colours or type roles.
- **Callers:** Leagues tab, league detail, search.

### 2026-12-07 — LinePlot (app): line and fill showed nothing on Android
- **Path:** `mobile/src/ui/line-plot.tsx`
- **Change:** the left-to-right reveal widens a View instead of animating an SVG clip path, which stayed at zero width on Android.
- **Callers:** match odds / session / run-line graphs, in-play line graphs, Tips units curve.

### 2026-12-07 · One line chart (LinePlot)

- **Components:** new `LinePlot` (web `components/app/line-plot.tsx`, app `ui/line-plot.tsx`); maths moved to engine `smooth-line.js`. `MoveChart` and `PnlCurve` (both platforms) now draw with it.
- **Change:** Fixture movement graphs and the Tips units curve look and behave the same: smooth line, gradient fill, 120 high, faint rails, ringed dot on touch. The web graphs are no longer steps. On Tips the big figure reads the touched tip (the app's floating label is gone). App `lib/curve.ts` removed.

### 2026-12-06 — App TabBar: strip ↔ icon scale morph (adapted from Ritesh's Expandable Bottom Tabs)
- **Path:** `mobile/src/components/tab-bar.tsx`, `mobile/src/ui/tab-morph.ts` (+ test)
- **Change:** when the dock folds into its icon (and back) the tab strip now shrinks to 0.55 and the icon grows from 0.5, both anchored at the left edge, with the existing half-and-half crossfade, so the strip reads as collapsing into the icon. The bar's shape, position, tab count, swipe-to-switch, haptics, lens and the long-press quick-action popover are unchanged. Credit comment in both files: the strip/icon scale-and-crossfade idea is Ritesh's (rit3zh/expandable-bottom-tabs, via rnui.dev; the repo's LICENSE file is an unedited template, so treated as no clear licence); his blur pulse, native tab strip and accessory segments are not used. The existing bar already matched the rest of the motion (surface morph, sliding lens).
- **Callers:** app `TabBar` only (Android and iOS). The site's `IosTabBar` is unchanged.

### 2026-12-06 — App Accordion: spring reveal (adapted from Candillon's Accordion)
- **Path:** `mobile/src/ui/accordion.tsx`, `mobile/src/ui/accordion-motion.ts` (+ test)
- **Change:** the body springs open (`spring.settle`) and eases shut from one progress value; the measured height is scaled by it (clamped, so an overshoot never leaves a gap), the content fades in over the first half, the chevron turns with the spring, and reduce motion snaps. Credit comment in the file: the single-progress spring/timing reveal is William Candillon's (wcandillon/can-it-be-done-in-react-native, MIT, via rnui.dev); headers, variants, controlled mode and haptics are ours. The player page's "Matchup history" block now sits in a flush Accordion, closed, so the first screen is shorter; content unchanged.
- **Callers:** every app `Accordion` (player Filters / splits, fixture Scorecard). The site's accordion is unchanged.

### 2026-12-06 · App: live strip expands into a panel of live matches

- **Components:** app `MiniPlayer` (`mobile/src/ui/mini-player.tsx`), maths in `mobile/src/ui/mini-player-math.ts` (tested); `LiveStrip` now renders it; model `liveStripList` in `mobile/src/lib/live-strip.ts` (`liveStrip` unchanged).
- **Change:** Tapping the live pill morphs it (one shared progress value: width, height, corner radius, cross-fade) into a compact panel listing every match in play with both scores; a row opens the fixture, a drag down (follows the finger, snaps at 0.8 or on a fast fling) or a tap outside folds it back. Data source, hide rules and in-play-first order are unchanged; the panel sits above the docked tab bar. Adapted from Enzo Manuel Mangano's Expandable Mini Player (github.com/enzomanuelmangano/demos, `.legacy`, credit comment in the file; custom licence, to be reviewed): the morph and gesture pair are his, the panel content, tokens, `spring.settle`, glass/card surface and reduced motion are ours. Native-exclusive.
### 2026-12-06 — App ChartBars crosshair scrub (adapted from Candillon's Coinbase Pro chart)
- **Path:** `mobile/src/ui/charts.tsx`, `mobile/src/ui/chart-scrub.ts` (+ test)
- **Change:** Dragging across the player's history chart now draws a dashed vertical cursor snapped to the bar under the finger and a dashed horizontal cursor that follows the finger with its axis value, beside the existing readout chip, dimming and haptic tick. The bars and the over/under line are unchanged. Pure maths (nearest bar, bar centre, tip clamp, finger y to value, readout text) is in `chart-scrub.ts`. Adapted from William Candillon's Coinbase Pro chart (`wcandillon/can-it-be-done-in-react-native`, MIT, `reanimated-2/src/Coinbase`); credit comment in both files.
- **Callers:** app player page (`player/[idx].tsx`). The site's `ChartBars` is unchanged.

### 2026-12-06 — Units curve: drag to read (app)
- **Path:** `mobile/src/ui/tip-card.tsx` (`PnlCurve`), `mobile/src/lib/curve.ts` (new, tested).
- **Change:** the Tips units curve follows a finger: a dot snaps to the nearest settled tip and a label reads the running units there (the same label look as the form chart's scrub tip, a light tick as the point changes, UI thread only). Same curve, colours, dashed zero line and size at rest. Vertical scrolling still wins.
- **Callers:** `TipsHero`. The web twin keeps its static curve.

### 2026-12-06 — Toast (app)
- **Path:** `mobile/src/ui/toast.tsx` (new), `mobile/src/lib/toast-store.ts` (new, tested), `mobile/src/app/_layout.tsx`, `mobile/src/ui/star.tsx`.
- **Change:** one transient message for the app: `showToast("Saved")` from anywhere, drawn by `ToastHost` mounted once in the root layout. It sits above the dock on `surface.card`, uses the tokens' space, type and motion durations, is a polite live region, shows one message at a time (newest wins) and clears after 2.2 s. First callers: the player / team / line stars ("Saved", "Removed").
- **Callers:** `StarButton`, `PropStar`. No catalogue variant; the web has no twin.

### 2026-12-06 — Sheet: drag down to close (app)
- **Path:** `mobile/src/ui/sheet.tsx`, `mobile/src/ui/sheet-rule.ts` (new, pure rule + test).
- **Change:** the one `Sheet` follows a downward drag on an invisible 32 pt zone along its top edge and closes on a pull past 96 pt or a quick downward flick, otherwise it springs back. No visual change: same panel, radius, backdrop and slide-in; the content below the zone keeps its own scrolling. Every sheet (filters, More, pickers, sign-in) gets it with no caller change.

### 2026-12-06 — Glass surface (iOS 26) for the dock and round buttons
- **Path:** `mobile/src/ui/glass.tsx` (new), `mobile/src/components/tab-bar.tsx`, `mobile/src/ui/round-button.tsx`, `mobile/package.json` (`expo-glass-effect`).
- **Change:** `Glass`, `GlassFill` and `useGlass` draw the system's Liquid Glass on iOS 26 through `expo-glass-effect` (the OS compositor, no JS or GPU cost of ours). The floating dock surface morphs as a glass pill and `RoundButton` takes a glass fill. Android, iOS before 26, a build without the native module and the Reduce Transparency setting keep the existing solid tinted surface. The module is required in a `try`, so an over-the-air update cannot crash an older binary. A test fails if any other file imports `expo-glass-effect`.
- **Callers:** every screen's tab dock and every `RoundButton` (back, search, account, share, close, save). No catalogue variant added; the web has no twin.

### 2026-12-06 — MarketPanel (OddsStrip, MoveChart)
- **Path:** `site/src/components/app/market-panel.tsx`
- **Change:** New fixture-page section below the scoreboard: `OddsStrip` (the favourite's back / lay and the session / run line with their overs, as the source writes them) and two separate `MoveChart` step graphs, match odds and line movement (a `PillTabs` row picks the session or run line by its overs). Data: `/api/market` over the append-only `market_log`. Catalogue entry "MarketPanel".
- **Callers:** fixture page (`Fixtures.tsx`). The app (Expo) does not show it yet.

### 2026-12-05 — In-play results on a match
- **Path:** `site/src/components/app/saved-inplay.tsx`, `mobile/src/ui/saved-inplay.tsx`; `CompactFancyItem` / `OverviewRow`
- **Change:** No new variant. A row with `outcome` shows the existing `StatusLabel` (hit / void / muted) where the bars would be, and no edge.
- **Callers:** The Match Fancy tab of a fixture with no live lines, web and app.

### 2026-12-05 — Suspended in-play lines

`InPlayBadge` (web and app) takes `held`: the existing `StatusLabel` session tone reading "Suspended", on prop, fancy and live market rows whose line no book offers right now. No new tone or surface.

### 2026-12-05 — Unlinked in-play batter on Props

A match's Props tab (web and app) lists an in-play runs line whose batter has no player of ours as the existing `LiveMarketRow`, above the scored rows. No new variant.

### 2026-12-05 — Match Fancy rows for every in-play market
- **Path:** `site/src/components/app/fancy-lines.tsx` (`CompactFancyItem`), `mobile/src/ui/fancy-row.tsx` (`OverviewRow`), `live-markets.tsx` / `mobile/src/ui/live-market-row.tsx`, `match-fancy.tsx` (web and app), `hot-props.tsx`
- **Change:** No new variant. A row flagged `pick` has no over / under price line (its outcomes are the sub line). An unscored live row naming one side carries that side's badge and chip. A match page with no player line shows the shared `EmptyState` instead of a blank tab.
- **Callers:** Match Fancy list and the fixture Props tab on web and app.

### 2026-12-04 — Single-over and fall-of-wicket markets
- **Path:** `site/packages/engine/fancy-edge.js`, `site/src/components/app/match-fancy.tsx`, `mobile/src/ui/match-fancy.tsx`
- **Change:** Existing Match Fancy rows and market drill-ins include named single-over runs and runs at a numbered wicket.
- **Callers:** Match Fancy on web and app, and the catalogue’s In play line stage.

### 2026-12-04 — In-play row book line
- **Path:** `site/src/components/app/live-markets.tsx` (`liveBookLine`, `LiveMarketRow`), `mobile/src/ui/live-market-row.tsx` (`liveBookLine`, `LiveMarketRow`)
- **Change:** An in-play session row shows the book's own market name and the book it came from on its second line (`South Africa 50 Over Runs · bet365`), under the session title. Uses the existing row subtitle; no new variant.
- **Callers:** Match Fancy live rows on web and app; design-system "In play line — liveRows" stage.

### 2026-12-04 — Match Fancy live session row
- **Path:** `site/src/components/app/fancy-lines.tsx` (`CompactFancyItem`), `mobile/src/ui/fancy-row.tsx` (`OverviewRow`), `live-markets.tsx` / `mobile/src/ui/live-market-row.tsx`
- **Change:** A fancy row title can wrap to two lines. An in-play session row is titled by the session (`6 overs`) and opens that market.
- **Callers:** Match Fancy list on web and app; design-system “In play line — liveRows” stage.

### 2026-11-29 — Tips feed controls and rows
- **Path:** `site/src/pages/Tips.tsx`, `site/src/components/app/tip-card.tsx`, `mobile/src/app/(tabs)/tips.tsx`, `mobile/src/ui/tip-card.tsx`
- **Change:** Tips uses the shared filter row, Source sheet, applied chip, and feed states. Tipster chips use the standard control height and selected fill. Hairlines separate feed rows. Settlement details use the same hierarchy on web and app.
- **Callers:** Tips tab on web and app, plus the Tips stage in the design catalogue.

### 2026-11-29 — TipsterFace + SourceMark (X / Telegram)
- **Path:** `site/src/components/app/source-mark.tsx`, `tip-card.tsx` (`TipsterFace`), `mobile/src/ui/source-mark.tsx`, `mobile/src/ui/tip-card.tsx`, DesignSystem Tips stage
- **Change:** Tips rows and tipster chips show the tipster profile picture (or initials) with an X / Telegram mark. Feed joins `tipsters.avatar`; X handles use unavatar; private TG photos upload to the public `avatars/tipsters/` bucket on poll.
- **Callers:** Tips tab web + app; DesignSystem Tips feed stage.
- **PR:** #358

### 2026-11-29 — TipCard stake (Back/Lay · Nu)
- **Path:** `site/src/components/app/tip-card.tsx`, `mobile/src/ui/tip-card.tsx`, `DesignSystem.tsx` Tips stage
- **Change:** Tip rows show **Back/Lay Nu @ odds** (lay units = liability). Settled rows can show paper PnL in units. Catalogue TipCard demo uses a lay example.
- **Callers:** Tips tab web + app; DesignSystem Tips feed stage.

### 2026-11-29 — Tips tab (5th primary nav) + TipCard
- **Path:** `site/src/components/layout/nav.ts`, `IosTabBar.tsx`, `site/src/components/app/tip-card.tsx`, `site/src/pages/Tips.tsx`, `mobile/src/lib/tabs.ts`, `mobile/src/ui/tip-card.tsx`, `mobile/src/app/(tabs)/tips.tsx`, `site/cloudflare/worker.js`, `DesignSystem.tsx` Tips stage
- **Change:** Fifth primary tab **Tips** (Heroicon `LightBulbIcon` / ionicons `bulb`) on web and app. Shared tip row (`TipCard`) and tipster chip; feed filters for status / source / tipster. Cloudflare Worker serves `/api/tips` + `/api/tips-ingest`. Catalogue Navigation (5 tabs) + Tips feed stage.
- **Callers:** phone dock, desktop sidebar, GlobalSearch “Go to”, Tips page on web and app, CF Worker API.

### 2026-11-29 — FilterSheet
- **Path:** `site/src/components/app/filter-sheet.tsx`
- **Change:** Shared bottom sheet and desktop drawer, with a scrollable body and consistent Clear all and Apply actions. The catalogue includes a working example.
- **Callers:** Web Props, Player, Match Fancy, Toss, Odd / Even, Grid, Custom line, Player trends and Ground.

### 2026-11-24 — LiquidRefresh (app pull-to-refresh, Cue mobile, converted)
- **Path:** `mobile/src/ui/liquid-refresh.tsx`, `mobile/src/ui/curves.ts` (`bounce.liquid`), `mobile/src/app/(tabs)/index.tsx`
- **Change:** Pull-to-refresh on every tab is a drop of liquid that stretches from the top edge, breaks into a ring while it loads and turns into a check (from Cue's mobile "Liquid pull to refresh", converted: colours from `color.*`, type from `type.footnote`, spring in `curves.ts`, dark only, no demo or web handlers). A phone with reduce motion on gets the system control. The ring spins while loading (the no-spinner rule is waived for this one control).
- **Callers:** every scrolling tab: Home, Player props, Fancy, Tips (FlashList / LiquidScroll) and Leagues. `refresh-contract.test.ts` fails if a tab uses a one-off `RefreshControl`.
### 2026-11-24 — Tab switch crossfade
- **Path:** `mobile/src/components/app-tabs.tsx`
- **Change:** switching tabs is a short crossfade (`animation: "fade"`, opacity only) instead of an instant swap. Measured on a phone against the old `none`: the same 81 ms worst-1% frames (they are a tab mounting), 7 janky frames in 1,846 against 0 (0.38%). Chips already fade their fill and text on change (`chipFillTransition`), the segmented control and line tabs glide their thumb and underline.
- **Callers:** the four tabs.
### 2026-11-24 — Chip touch targets, initials only after the photos load
- **Path:** `mobile/src/ui/{platform,chips,capsule,match-chip,window-pills,player-avatar,team-badge}.ts(x)`, `mobile/src/app/(tabs)/leagues.tsx`
- **Change:** found with the phone's accessibility tree: day and year chips are 36 dp tall, match chips 44 dp, the Leagues "All competitions" / "More" links 18 dp, against Android's 48 dp minimum. Chips now carry a vertical `hitSlop` (`CHIP_SLOP`, `MATCH_SLOP`), the links `hitSlopFor`, so the drawing is unchanged and the target is 48. Initials on an avatar, team or league badge appear only once the photos file has loaded (before, they flashed for a moment before the picture arrived). An overlapped pair of crests shows one letter each. Also from the phone: the venue link on the fixture page and the batter / bowler names in the live strip get a larger tap area (the names only +8 dp, because their lines are 18 dp apart), and the fixed-width "EDGE" label stays on one line at fixed size when the phone's text is large (at 1.5x it broke into "EDG" / "E").
- **Callers:** every chip row, the Leagues header, avatars and badges.

### 2026-11-24 — ChipsEdge, retry on every failed load, wrapping tag on Match Fancy rows
- **Path:** `mobile/src/ui/chips.tsx`, `mobile/src/ui/fancy-row.tsx`, `mobile/src/ui/empty-state.tsx`
- **Change:** `ChipsEdge` wraps the stat chips beside a Filters button and fades them out at the right edge (Props, Grid, Match Fancy, fixture Props) instead of a hard cut. `OverviewRow` lets the "In Play Market" tag drop to its own line rather than truncating the market name ("SA • 25 o..."). The team page (grid, markets, top batters), Grid and Trends, the Fancy tab, the Home rail and the player's games now use `ErrorState` with a Try again button; a test fails on "try again in a moment" copy.
- **Callers:** every screen with a chips + Filters row; every Match Fancy / Fancy row with an in-play tag.

### 2026-11-24 — Phone audit fixes (avatar initials, chip fade, edge-to-edge)
- **Path:** `mobile/src/ui/player-avatar.tsx`, `mobile/src/ui/chips.tsx`, `mobile/src/app/info/[topic].tsx`, `mobile/src/ui/ground-page.tsx`, `mobile/src/app/fixture/[id]/fancy.tsx`, `site/src/lib/format.ts`
- **Change:** `PlayerAvatar` takes `name` and shows initials when there is no picture (Search, Props rows). The stat chips beside `FilterButton` dissolve into it (a 24 px gradient) instead of being cut off. The info sheet clears the system navigation buttons; the ground page and the fixture Fancy page end in the shared bottom fade (`edge-contract.test.ts` lists every detail page). `abbr` / `initials` ignore any bracketed tag a book adds, so "Perth Scorchers (w)" is "PS", not "PS(". No new variant.
- **Callers:** Search, Props, Fancy, Match Fancy, fixture and ground pages.

### 2026-11-24 — App motion curves, photo URL cache, lint gate
- **Path:** `mobile/src/ui/curves.ts`, `mobile/src/lib/photo-urls.ts`, `mobile/eslint.config.js`
- **Change:** `easeOutCubic`, `easeOutExpo` and `bounce` (spring configs) replace the curve and spring literals in tick, charts, accordion, segmented, count-up, collapsible, star and the splash; `tokens.test.ts` fails on a new `damping`, `stiffness` or `Easing.bezier` elsewhere. Crests, league badges and avatars read their URLs from one cache per photos file and fade in (`duration.fast`). The app gets an ESLint gate in CI (errors fail, warnings are the backlog).
- **Callers:** any new animation takes curves from `ui/curves.ts` and durations from `duration`.

### 2026-11-24 — ErrorState (app) and the route error boundary
- **Path:** `mobile/src/ui/empty-state.tsx`, `mobile/src/app/_layout.tsx`, `mobile/src/lib/error-log.ts`
- **Change:** `ErrorState` is `EmptyState` plus one secondary "Try again" `Button` that re-runs the failed request. It replaces the "reopen this page to retry" sentences on Leagues, League, Competitions, Team, Player, the fixture Fancy tab, Match Fancy and Tournament stats, and the Props tab. The root layout exports Expo Router's `ErrorBoundary` (a screen that throws shows `ErrorState` with a retry) and keeps the last 50 errors on the device. No new visual variant: same surface, same `Button`. Modal sheets are edge-to-edge on Android (`statusBarTranslucent`, `navigationBarTranslucent`); the star, charts and segmented control now hold still under reduce-motion.
- **Callers:** every screen that shows "Could not load…"; re-check any new async screen for a retry.

### 2026-11-23 — Toss winner row
- **Path:** `site/src/components/app/toss-winner.tsx`, `mobile/src/ui/toss-winner.tsx`
- **Change:** Match Fancy's Match scope lists the toss-winner market (two sides, decimal prices, default 1.95 flagged in the heading) with the existing Item rows, TeamBadge and tokens; no new variant. The Match Fancy tab shows on any unfinished fixture.
- **Callers:** Match Fancy list (web and app)

### 2026-11-22 — Player profile live tracking spacing
- **Path:** `mobile/src/app/player/[idx].tsx`, `mobile/src/ui/next-match.tsx`
- **Change:** Use the same gap around the tracking strip. Group the matchup and status in a compact header, with a hairline above the tracked line and standing.
- **Callers:** Mobile player profile

### 2026-11-22 — Chip selection feedback
- **Path:** `mobile/src/ui/chips.tsx`, `mobile/src/ui/capsule.tsx`, `mobile/src/ui/match-chip.tsx`
- **Change:** Chip rails clip at the scroll viewport edge. Selection colors use short transitions and update instantly with Reduce Motion.
- **Callers:** Mobile chip rails, capsule tabs and match chips

### 2026-11-22 — Mobile filter and list spacing
- **Path:** `mobile/src/ui/chips.tsx`, `mobile/src/ui/grid-table.tsx`, `mobile/src/ui/hot-home.tsx`
- **Change:** Share filter bar padding and active-chip spacing across screens. Grid and Custom line use the compact filter sheet. Home's mixed market list gives each row one divider.
- **Callers:** Home, Player props, Fixture Props, Match Fancy, Grid and Custom line

### 2026-11-22 — Mobile fixture prop filters
- **Path:** `mobile/src/app/fixture/[id]/index.tsx`, `mobile/src/ui/sheet.tsx`, `mobile/src/ui/match-fancy.tsx`
- **Change:** Fixture Props uses a hit-rate window button beside the prop-type chips. It uses the same compact sheet as Match Fancy, with window, sort and team choices. Both filter rows use even vertical padding, and the sheet uses consistent spacing between sections. Match Fancy starts its market list directly below the filters and uses a single hairline between rows.
- **Callers:** Mobile Fixture Props and Match Fancy

### 2026-11-21 — Directory and statistics pages
- **Path:** `site/src/components/app/forms.tsx`, `site/src/components/app/result.tsx`, and the generated design inventory
- **Change:** Reuses one search input and clear action across the site directories. Empty directories use EmptyState. Shared analytics results use the same hairline heading and table rhythm as fixture and player stats. Venue detail uses the same upcoming fixture card as Home and Team detail.
- **Callers:** Players, Teams, Venues, Competitions, Glossary, Partnerships, Team Markets and Venue detail

### 2026-11-21 — Team batting leaderboard
- **Path:** `site/src/pages/Markets.tsx` and the generated design inventory
- **Change:** Uses the shared DataTable, PlayerName and OddsText for linked batting leaders. The format and sample appear once next to the table. Batting-first scope and tie treatment stay visible.
- **Callers:** Team detail, Top batter tab

### 2026-11-21 — Team detail layout
- **Path:** `site/src/pages/Markets.tsx` and the generated design inventory
- **Change:** Team detail uses the shared EntityHero, StickyFilterBand, format pills, section tabs, GridTable, and FixtureCard. The selected format applies across Player grid, Markets, and Top batter. The next fixture uses the same card as Home.
- **Callers:** `/team/:id` on web

### 2026-11-21 — Match Fancy list: scope stays on table
- **Path:** `site/src/components/app/match-fancy.tsx`
- **Change:** List-mode Match / AUS / ENG scope chips write only `sc` (clear `fm`). Writing `fm` previously tripped Fixtures’ `?tab=fancy&fm=` → `/fancy` redirect.
- **Callers:** Fixture Match Fancy tab

### 2026-11-21 — Ground: match phase tabs + stack rhythm
- **Path:** `site/src/lib/ground.ts`, `site/src/components/app/fixture-ground.tsx`, `mobile/src/ui/ground-page.tsx`
- **Change:** Matches list splits into Resulted / In play / Scheduled (`partitionGroundMatches`); panel major blocks use `gap-stack`; metrics bleed edge-to-edge; secondary fact rows drop forced `min-h` so they match the 2×2 Fact padding. Fixture embeds prefer live/scheduled.
- **Callers:** Fixture Ground chip, `/fixture/:id/ground`, `/venue/:id`, mobile Ground page

### 2026-11-21 — Fixture Match Fancy: edge hairline + stack rhythm
- **Path:** `site/src/components/app/match-fancy.tsx`, `hot-props.tsx`, `pages/Fixtures.tsx`, `mobile/src/ui/match-fancy.tsx`
- **Change:** Scope / L10 filter `border-b` bleeds edge-to-edge (`-mx-gutter` + `px-gutter`, app twin). Fixture page vertical rhythm uses `gap-stack` (between) instead of `gap-section` under the scoreboard hairline.
- **Callers:** Fixture Match Fancy + Props filter rows; fixture loading skeleton

### 2026-11-21 — MarketTape removed from product
- **Path:** `site/src/components/app/hot-home.tsx`, `hot-props.tsx`, `mobile/src/ui/hot-home.tsx`, `mobile/src/lib/use-hot-home.ts` (deleted `market-tape.tsx` twins)
- **Change:** High odds hits / low odds misses UI removed from Home and Props. Engine `tape.js` kept for alerts/settlement helpers.
- **Callers:** none in product chrome

### 2026-11-21 — Nav: drop Saved, Contact, More
- **Path:** `site/src/components/layout/nav.ts`, `Shell.tsx`, `Header.tsx`, `IosTabBar.tsx`, `home-phase-bar.tsx`, `mobile/src/lib/tabs.ts`, `mobile/src/ui/phase-bar.tsx`, `App.tsx`
- **Change:** Bottom tabs and sidebar are Fixtures / Props / Fancy / Leagues only. Removed Saved and Contact pages/tabs, header Saved link, sidebar More group, and Home More sheet (web + app). Old `/saved` and `/contact` redirect home. Watchlist starring + `lib/saved` remain.
- **Callers:** Shell, IosTabBar, Home phase bar, mobile TabBar / PhaseBar, GlobalSearch / app search, auth post-sign-in default

### 2026-11-21 — Ads: clear slot catalogue and product mounts
- **Path:** `site/src/lib/ad-slots.ts`, `AdSlot` / `StatsAd` call sites, `IosTabBar`, `supabase/migrations/20261121_clear_ad_slots.sql`
- **Change:** Removed all product `AdSlot` / `StatsAd` mounts and emptied `AD_SLOTS` (wrong inventory map). Prod `ad_placements` / `ad_slots` cleared; admin + `AdSlot` infra kept for a remapped catalogue.
- **Callers:** none until remount; `/admin/ads` shows empty-catalogue state

### 2026-11-20 — Book mark: VBET (Feed L)
- **Path:** `site/public/books/books.json`, `site/public/books/vbet.png`, `site/packages/engine/books.js`
- **Change:** Feed L's published book mark is VBET (`vbet.png`); removed the temporary Swarm stem/svg. Manifest-driven — apps pick it up from `books.json` without a native update.
- **Callers:** book badges / odds tables wherever `bookLogo` / `BOOK_STEMS` resolve a feed source

### 2026-11-15 — AndroidAppBanner: session dismiss + hide when installed
- **Path:** `site/src/components/app/android-app-banner.tsx`, `site/src/lib/android-app.ts`, `site/public/manifest.webmanifest`, `site/public/.well-known/assetlinks.json`
- **Change:** × collapses for this visit only (`sessionStorage`); next visit shows the promo again. Banner stays hidden when Chrome reports package `cash.fancy.app` already installed (`getInstalledRelatedApps` + related_applications + Digital Asset Links). Download still resolves the latest release `.apk`.
- **Callers:** product shell + design-system catalogue (`force` preview)

### 2026-11-15 — AndroidAppBanner smart-banner layout
- **Path:** `site/src/components/app/android-app-banner.tsx`
- **Change:** restyled like an OS smart app banner: brand mark · title + blurb · Download · dismiss × last on the right; strip uses `bg-primary` / `text-primary-foreground`; Download resolves the latest GitHub release `.apk` (not the releases page)
- **Callers:** product shell + design-system catalogue (`force` preview)

### 2026-11-15 — AndroidAppBanner (mobile web install strip)
- **Path:** `site/src/components/app/android-app-banner.tsx`, `site/src/lib/android-app.ts`, `components/layout/Shell.tsx`, catalogue `DesignSystem.tsx`
- **Change:** dismissible banner above the sticky header on Android phone browsers only (`lg:hidden`); opens `VITE_ANDROID_APP_URL` or the latest GitHub release; dismiss persists in `localStorage`; analytics `android_app_banner` open/dismiss
- **Callers:** product shell (web); no native twin (the app is the destination)

### 2026-11-15 — Web: page wash through the chrome; visible form controls
- **Path:** `site/src/lib/header-slot.tsx` (`usePageWash`, `usePageWashColor`, `useScrolled`), `components/app/hero-wash.tsx` (`page`), `components/layout/Shell.tsx` (`PageWashLayer`, sidebar), `components/layout/Header.tsx`, `components/app/page.tsx` (`StickyFilterBand`), `pages/Player.tsx`, `pages/Markets.tsx`; tokens `input`
- **Change:** an entity page's tint (player, team) is a page-level layer behind the sidebar, the header, the breadcrumbs and the sticky chips, so the colour flows through them like the app's clear header; they turn solid once the page scrolls. Form control borders (`input`) were #1c1c1e on #1c1c1e cards (invisible); now #6c6c70, 3.25:1 on cards (WCAG 1.4.11), with a contrast test.
- **Callers:** Player, Team (Markets) pages; every input, select, checkbox and textarea

### 2026-11-15 — Scrolling rows run edge to edge (no fade)
- **Path:** mobile `ui/h-scroll.tsx`; web `components/app/scroll-row.tsx`, `pill-group.tsx`, `index.css` (`scroll-fade-x` and `hooks/useScrollFade.ts` removed)
- **Change:** the gradient / mask that dissolved chips at a scrolling row's edge is gone on both platforms: chips and tabs run edge to edge and the screen edge cuts them cleanly. `HScroll` stays the one horizontal row component. JavaScript-only: ships over the air.
- **Callers:** every chip, tab and active-filter row

### 2026-11-15 — Foundations: contrast, states, icons, grid, elevation, Figma export, OTA
- **Path:** `site/packages/tokens/` (`tokens.json` +`state` +`icon` +`grid` +`elevation_native`, `grid.js`, `dtcg.js`, `tokens.dtcg.json`), mobile `ui/tokens.ts` (`state`, `icon`), `ui/platform.ts` (`elevation`), `ui/grid.ts`, `site/tests/contrast.test.mjs`, `mobile/app.config.js`, `src/lib/ota.ts`, `scripts/ota-check.mjs`
- **Change:** `muted-foreground` raised from #8e8e93 to #98989d (it was 4.27:1 on the secondary fill; AA needs 4.5:1; a test now holds every text colour to it). Pressed / disabled / dim opacities are tokens (the app used 0.5 to 0.92 for the same job); icon sizes are a 4-step scale (12 / 16 / 20 / 24); a column grid (4 / 8 / 12) with a shared pure helper tested against `CardGrid`; shadows come from elevation tokens; tokens export as W3C Design Tokens for Figma; the app can receive JavaScript updates over the air (`expo-updates`, free) and `scripts/ota-check.mjs` says whether a change needs a new APK
- **Callers:** every app screen (icon sizes, pressed state); muted text on both platforms gets slightly lighter

### 2026-11-15 — Tokens: size roles, surface colours, radii, platform conventions
- **Path:** `site/packages/tokens/tokens.json` (`color` +chrome-solid / control-fill / control-ring / tile / segment-track / segment-thumb / ink-soft / skeleton / text-soft; `type` +fs-figure; new `platform` group), `site/src/index.css` (`text-figure`), mobile `ui/tokens.ts` (`fs`, `radius.sm` / `control`), `ui/platform.ts`, `ui/press.tsx`, `ui/tokens.test.ts`; web `components/app/recent-form.tsx`
- **Change:** The app no longer writes a literal `fontSize`, hex or rgba (≈60 sizes, ≈54 colours, scattered radii moved onto the shared roles; a test fails the build on a new one). Sizes that sat between roles (14 / 16 / 17 / 22 / 34) snapped to the nearest role (callout 13, body 15, title 18, figure 24, stat 30). Platform idioms are explicit: Material ripple on full-width Android rows, platform touch targets, elevation for Android shadows. Form chips W / L / T use the same tokens on web and app.
- **Callers:** every app screen (type sizes shift by ≤ 2 pt); web `RecentForm`; catalogue docs
- **Chips, buttons, text roles, motion:** `FilterButton` replaces the hand-built Filters button (3 on the app, 7 on the web); `Button` (primary / secondary) replaces 8 hand-styled buttons at 3 heights; `SearchField`; `ActiveChip` / `ChoiceChip` replace duplicates; text goes through named roles (`t` / `d` / `dStrong` / `w`, 273 styles, no raw font family in screens); `useChoice` makes every chip, tab and segmented control answer in the tap's own frame; `Reflow` (app) / `ReflowGroup` (web) animate list reorder and removal; Ground and Home layouts follow the web (line tabs and chips; the fixture rail scrolls away)
- **Rhythm / weight / surface:** page bodies use one rhythm (within 10, between 16, section 32, top 16, inline 14: `rhythm`); about 30 secondary numbers moved from Barlow Bold to Medium and section / sheet titles to `type.heading` (bold stays for names, scores, hero lines, prices, tags); one `surface.card` replaces the `tonal` wash and the hand-written card pair; `HScroll` / `ScrollRow` fade scrolling rows at the edges
- **Also:** one `Sheet` (+ `SheetBackdrop`, `Grabber`) replaces five hand-built modals; one `RoundButton` replaces six hand-styled 40 pt circles; text now honours the OS font size up to 1.3x iOS / 1.2x Android (was ignored)

### 2026-11-15 — Universal page-header ↔ canvas merge
- **Path:** mobile `ui/blur-bar.tsx` (`merge` + `useChromeScrim`); `app/player/[idx].tsx`; `app/fixture/[id]/index.tsx`; `app/team/[idx].tsx`; stack roots (`league`, fancy detail, `competitions`, `search`, `ground-page`, venue/ground loaders) via `PageAtmosphere`
- **Change:** Sticky clear→solid scrim is shared (not player-only). Fixture uses `BlurBar merge` so Android no longer keeps a permanent solid slab at rest. Stack/detail pages wrap `PageAtmosphere` so `PageHeader` sits on the same elevated canvas. Team hero wash underlaps the clear header. Tabs keep transparent `AppHeader` + hairline.
- **Callers:** All user-facing stack screens; Player / Fixture sticky bars; Team; docs MOBILE / DESIGN_SYSTEM

### 2026-11-15 — Mobile: no liquid glass (solid BlurBar + JS Segmented)
- **Path:** `mobile/src/ui/blur-bar.tsx`; deleted `segmented.ios.tsx`; `segmented.tsx`; dropped `expo-blur`
- **Change:** Header chrome is solid elevated on every platform (no `BlurView` / system material). iOS uses the shared JS `Segmented` (no SwiftUI glass Picker). Merge/accent clear-at-rest + `useChromeScrim` unchanged. Tab bar already docked solid.
- **Callers:** Fixture / Player sticky headers; every `Segmented` (Ground, Player, Market tape, League, Team, live board)

### 2026-11-15 — Industry hero atmosphere (hero wash, not screen wash)
- **Path:** mobile `ui/page-atmosphere.tsx` (`PageAtmosphere` canvas-only + `EntityHeroWash`); `app/player/[idx].tsx`; `app/team/[idx].tsx`; `ui/blur-bar.tsx` (`accent` clear); web `components/app/hero-wash.tsx`; `pages/Player.tsx`; design-host HeroWash stage
- **Change:** Entity tint lives in the scrolling hero (`EntityHeroWash` / `HeroWash`), not a fixed screen wash. Sticky chrome is clear at rest over the hero band, then solid elevated once scroll past measured hero height — no bar gradient, no wash fade-out / slide hacks. Web player: solid `StickyFilterBand`; wash only around identity hero. Team page uses the same hero-bound wash.
- **Callers:** Player / Team (web + app); `/design-system` HeroWash; docs MOBILE / DESIGN_SYSTEM

### 2026-11-15 — Fixture scoreShell + native filter chrome (not blind web sticky)
- **Path:** mobile `fixture/[id]/index.tsx` (`scoreShell` + accordion); `live-board.tsx` / `accordion.tsx` (`flush`); `match-fancy.tsx` / `ground-page.tsx` Top batter edge bands; Fancy detail keeps `MatchHeader`
- **Change:** Keep web-aligned **scoreboard plane** (full-bleed card + accordion in shell). Do **not** copy web `StickyFilterBand` onto app: sticky under BlurBar hides content; pinning Props chip stack outside FlashList eats viewport; Fancy detail needs MatchHeader on the stack screen; Ground sticky stays the short section control only. Top batter lists use edge `border-y`.
- **Callers:** Fixture hub / Fancy detail / Props / Ground; docs note native vs web sticky

### 2026-11-15 — Fixture scoreboard edge-to-edge shell (app)
- **Path:** mobile `app/fixture/[id]/index.tsx` (`scoreShell`); `ui/live-board.tsx` (`ScorecardCard` / `LiveBoard` `flat`); `ui/match-header.tsx` (`bare` internal gutter)
- **Change:** App fixture scoreboard matches web flush card plane: full-bleed `color.card` + bottom hairline; live strip full-bleed `border-t` + secondary wash + gutter; full-scorecard trigger full-bleed `border-t` (no negative-margin-only hairline rules). Non-live header uses the same shell.
- **Callers:** Fixture live / non-live header

### 2026-11-15 — LineTabs clear wrap; blended atmosphere chrome
- **Path:** mobile `ui/line-tabs.tsx`; `ui/blur-bar.tsx` (`accent`); `ui/page-atmosphere.tsx`; player sticky chrome `barH` + scroll scrim
- **Change:** LineTabs wrap stays transparent. Atmosphere `BlurBar accent` is clear (no second header gradient) so one `PageAtmosphere` wash blends at rest. On scroll, player fades in a solid elevated scrim and fades the hero name with the sticky title so content does not bleed under the chrome.
- **Callers:** Player sticky chrome; Home `PhaseBar`

### 2026-11-15 — Elevated canvas + page atmosphere
- **Path:** `site/packages/tokens/tokens.json` (`background` / `sidebar` → `#0C0C0E`); `engine/entity-accents.js`; mobile `ui/page-atmosphere.tsx`; web `components/app/hero-wash.tsx`; splash / `app.json` / `BlurBar` Android tint
- **Change:** Shared canvas off true black. Optional partial top hero wash (fade to transparent) for player/team from curated side accents; unknown sides use soft brand wash. Tabs/lists stay solid elevated. No full-page gradients; no runtime jersey sampling. Player sticky chrome: `BlurBar accent=` (app) and `HeroWash` around StickyFilterBand + hero (web) so the wash covers the header band too.
- **Callers:** All surfaces via token; Player / Team heroes (web + app); design-host atmosphere stage

### 2026-11-15 — LiveMarketRow: score Edge + L10 from overs tape
- **Path:** `engine/inplay-lines.js` (`parseLiveOu`); `engine/fancy-edge.js` (`scoreLiveOuRow`); `live-markets.tsx` / mobile `live-market-row`; Match Fancy (web + app)
- **Change:** In-play-only stretch-of-overs markets reuse CompactFancyItem / OverviewRow with In Play Market. `scoreLiveOuRow` parses the feed name onto `overs_N` (+ side/innings) and scores Edge + L10 from the same overs tape as scored fancy — no empty Edge/bars when history exists. No book logo in the title.
- **Callers:** Match Fancy Bookmaker lines; `inplay-lines` / `live-spot` tests

### 2026-11-15 — LiveMarketRow → CompactFancyItem (In Play Market)
- **Path:** `site/src/components/app/live-markets.tsx`; mobile `ui/live-market-row.tsx`
- **Change:** In-play-only Fancy (`liveRows`) no longer uses a separate tall O/U + book-logo row. Adapter maps onto CompactFancyItem / OverviewRow with `live: true` (same In Play Market badge as scored in-play fancy). No book logo in the title. Superseded for Edge/L10 by `scoreLiveOuRow` above.
- **Callers:** Match Fancy list (web + app); design-host row density; `live-spot.test.tsx`

### 2026-11-15 — Spacing/type governance: close GOVERNED gaps
- **Path:** `site/src/lib/design-tokens.test.ts`; `docs/DESIGN_SYSTEM.md` foundations row; `docs/DESIGN_SYSTEM_AUDIT.md`
- **Change:** Audit of web + app spacing/type/layout confirmed the shared `tokens.json` contract is already the single foundation. Enrolled four already-compliant product modules (`fancy-lines`, `home-mix-table`, `result-stamp`, `AuthCallback`) into GOVERNED so the token lint covers every product page/app component. No visual redesign; mobile micro-gaps of 2 px documented as intentional.
- **Callers:** CI `design-tokens.test.ts`; all product routes already on named roles

### 2026-11-15 — Tab pages: title in shell bar
- **Path:** `lib/header-slot.tsx` (`TabTitle`); `layout/Header.tsx`; `Lists` / `Leagues` / `Saved` / `Contact`
- **Change:** Shared `TabTitle` (app `AppHeader title=` twin) on every tab except Fixtures — phone swaps brand for the page name; `lg+` keeps brand + title. Top-level owned bars keep search/account. Fancy also gains day + match chips (`?day=` / `?match=`).
- **Callers:** `/props`, `/fancy`, `/leagues`, `/saved`, `/contact`

### 2026-11-15 — Fancy phone: card shell (web + app)
- **Path:** `pages/Lists.tsx` (`FancyCard`); mobile `(tabs)/fancy` (`MatchCard`); `fancy-row` (`OverviewRow` `inset`)
- **Change:** `/fancy` phone drops flat `-mx-gutter` hairline sections — same FixtureCard panel as desktop (`rounded-2xl bg-card ring`) at every width. App Fancy tab matches (`color.card`, `radius.card`). Zoned header `surface-raised` · rows · footer `surface`.
- **Callers:** `/fancy` CardGrid; app Fancy tab

### 2026-11-15 — Fancy cards: scores + play states
- **Path:** `pages/Lists.tsx` (`FancyCard`); mobile `(tabs)/fancy` (`MatchCard`); export `LiveScore` from mobile `fixture-card`
- **Change:** Fancy match chrome matches FixtureCard: Upcoming/Live/session/Started/Final `StatusLabel`, live totals (or kickoff), status line (in progress / Stumps day countdown / delayed / starts in / no score), series · last N, Fancy CTA. Same evidence rules via `playState` / `cardModel`.
- **Callers:** `/fancy` CardGrid; app Fancy tab

### 2026-11-15 — Fancy cards: scores + play states
- **Path:** `pages/Lists.tsx` (`FancyCard`); mobile `(tabs)/fancy` (`MatchCard`); export `LiveScore` from mobile `fixture-card`
- **Change:** Fancy match chrome matches FixtureCard: Upcoming/Live/session/Started/Final `StatusLabel`, live totals (or kickoff), status line (in progress / Stumps day countdown / delayed / starts in / no score), series · last N, Fancy CTA. Same evidence rules via `playState` / `cardModel`.
- **Callers:** `/fancy` CardGrid; app Fancy tab

### 2026-11-15 — Fancy edge-to-edge dividers (phone + desktop)
- **Path:** `pages/Lists.tsx` (`FancyCard`); `fancy-lines.tsx` (`inset`); mobile `(tabs)/fancy`
- **Change:** Hairlines meet the section/panel edge on every breakpoint. Phone: `-mx-gutter` section. Desktop: no shell `p-inset` (that inset the dividers); pad header / row copy / footer with `px-inset` only. Rows `bleed={false} inset={false}`. App: OverviewRow hairline only (no double sep).
- **Callers:** `/fancy` CardGrid; Match Fancy list unchanged

### 2026-11-15 — Fancy list CardGrid chrome
- **Path:** `pages/Lists.tsx` (`FancyCard`); `fancy-lines.tsx` (`bleed`); mobile `(tabs)/fancy`
- **Change:** `/fancy` cards stay **compact** (dense tables need a full page, not a CardGrid column). From `md`, panels match FixtureCard (`rounded-2xl` / `bg-card` / ring). Phone stays flat hairline sections. Live/session `StatusLabel` on the meta row; title uses `lg:text-display` like Props. `bleed={false}` drops `-mx-gutter` inside padded cards.
- **Callers:** Fancy directory; Match Fancy / Home keep `density=auto` + bleed

### 2026-11-15 — Fancy scope on meta line (with odds)
- **Path:** `fancy-edge.js` (`withLabel` → `innScope`); `FancyLineMeta`; mobile `fancy-row`
- **Change:** CMM / 1st INN / 2nd INN leave the fancy row title and sit on the scan meta beside O/U · line · odds — same place as props. Title stays team · market (and bat-first when needed). Market chips / detail titles still include the tag to tell innings apart.
- **Callers:** FancyLines, OverviewRow, Home mix, Match Fancy list

### 2026-11-15 — Short Test scope tags (CMM / 1st INN)
- **Path:** `engine/lines.js` (`SCOPE_TAG`, `scopeTag`); `engine/fancy-edge.js` (`innTag`)
- **Change:** List badges use **CMM** (complete match), **1st INN**, **2nd INN** — same short forms on props and fancy. Player-page switch keeps full `SCOPE_LABEL` words.
- **Callers:** PropLineMeta, fancy `innScope` / FancyLineMeta, Match Fancy chips/titles

### 2026-11-15 — Align Hit/Miss stamp with the line
- **Path:** `result-stamp.tsx`; `PropLineMeta` / `FancyLineMeta`
- **Change:** Tick/cross sized in `em` and meta row uses `items-center` so Hit/Miss sits on the same axis as the line number (was baseline-misaligned).
- **Callers:** PropLines, FancyLines, Home mix, catalogue demos

### 2026-11-15 — Drop Opened at on in-play-only rows
- **Path:** `hot-props.tsx` / `fancy-lines.tsx`; mobile `prop-row` / `fancy-row`
- **Change:** No “Opened at N” on prop/fancy rows. In-play rows exist only when there was no pre-match line; **In Play Market** is enough. The live number is the row’s O/U line.
- **Callers:** PropLineMeta, FancyLineMeta, BookQuotes, FancyBooks

### 2026-11-15 — Dense tables drop split-line / multi-book strip
- **Path:** `hot-props.tsx` / `fancy-lines.tsx` / `home-mix-table.tsx`
- **Change:** Dense Lines column no longer shows `BookQuotes` / `FancyBooks` detail (different lines, extra odds) — that stays on the dedicated player / fancy page. Lean meta + Over/Under column remain.
- **Callers:** PropLines dense, FancyLines dense, HomeMixDenseTable

### 2026-11-15 — Home dense mix table (interleaved)
- **Path:** `home-mix-table.tsx` (new); `hot-home.tsx`
- **Change:** Desktop Home keeps dense research chrome in **one** table with props + fancy interleaved (`HomeMixDenseTable`). Compact mixed list below `lg`. No longer drops dense when merging, and no longer splits into two PropLines/FancyLines tables.
- **Callers:** HotHome only; fixture pages unchanged

### 2026-11-15 — Drop prop Live; rename In play → In Play Market
- **Path:** `status-label.tsx` / mobile twin; `hot-props.tsx` / `hot-home.tsx`; mobile `prop-row` / `use-hot`
- **Change:** Prop rows no longer show per-player **Live** (Not in XI / void already covers non-playing; match Live stays on fixtures). **In play** badge copy → **In Play Market** (line/odds are in-play).
- **Callers:** PropLines, FancyLines, LiveMarketRow, StatusLabel catalogue

### 2026-11-15 — MatchChip Live via StatusLabel
- **Path:** `fixture-card.tsx` (`MatchChip`)
- **Change:** MatchChip uses `playState` + `StatusLabel` (not a destructive Live Badge on the pill).
- **Callers:** HotHome fixture pills

### 2026-11-15 — Home one mixed list; dense table edge pads; title truncate
- **Path:** `hot-home.tsx`; `hot-props.tsx` / `fancy-lines.tsx` (dense pads + `PropLineMeta` / label truncate)
- **Change:** Dense PropLines/FancyLines bleed with `-mx-gutter` and first/last `pl-gutter`/`pr-gutter`. Market titles truncate to one line. (Home dense split restored in the entry above.)
- **Callers:** HotHome; fixture `/props` / Match Fancy dense tables

### 2026-11-15 — Status replaces MiniBars; dense books only when O/U differs
- **Path:** `hot-props.tsx` (`PropBarsSlot`), `fancy-lines.tsx`; mobile `prop-row.tsx`, `fancy-row.tsx`
- **Change:** Not in XI / VOID / Score unavailable replace the MiniBars graph slot (not title badges). Dense Lines book strip (`detailOnly`) only when split lines or +N books.
- **Callers:** PropLines, FancyLines, app twins

### 2026-11-15 — Home Top-10 (web + app); fixture keeps all
- **Path:** `site/src/lib/hot-lines.ts` (`HOME_TOP`); `hot-home.tsx`; mobile `use-hot-home.ts`
- **Change:** Home shows mixed Top-10 on phone and desktop (dense uses the same Top-10 split into prop/fancy tables). Fixture / `/props` / Match Fancy still carry every line.
- **Callers:** HotHome, app Home

### 2026-11-15 — Prop/fancy rows: no “N so far” standing copy
- **Path:** `site/src/components/app/live-spot.tsx` (`LineProgress`); `fancy-lines.tsx`; mobile `live-bits.tsx`
- **Change:** Drop live/push/final StandingMark text on prop and fancy lines (“3 so far”, “On the line”, Cleared). Hit/Miss stamp remains; VOID and “Score unavailable” stay. `StandingMark` still used on next-match / Match Fancy drill-in.
- **Callers:** PropLines, FancyLines, app LineProgress

### 2026-11-15 — FancyLines dense Lines cell matches PropLines
- **Path:** `site/src/components/app/fancy-lines.tsx` (`FancyLineMeta`, `FancyBooks marks=false`); catalogue `row-density-demos.tsx`
- **Change:** Dense fancy Lines uses the same scan meta as compact (O/U · line · lean price · Hit/Miss), quieter books (no logos), `items-start` — twin of PropLines dense. Settled stamp-only (no Cleared copy) already shared.
- **Callers:** Home dense fancy table, Match Fancy / `/fancy` dense, design host

### 2026-11-15 — Settled lines: Hit/Miss stamp only (no so-far / bar)
- **Path:** `site/src/components/app/live-spot.tsx` (`LineProgress`); `fancy-lines.tsx` (dense standing); mobile `live-bits.tsx`
- **Change:** Cleared/missed no longer render `StandingMark` or `LiveTrack` — the tick/cross `ResultStamp` beside odds is enough. Superseded for live/push copy by the entry above.
- **Callers:** PropLines compact + dense, FancyLines dense, app LineProgress

### 2026-11-15 — Breakpoint density (PropLines + FancyLines)
- **Path:** `site/src/components/app/fancy-lines.tsx` (new); `match-fancy.tsx`, `hot-home.tsx`, `Lists.tsx`; catalogue `row-density-demos.tsx`
- **Change:** Fancy gets `FancyLines` with `auto|compact|dense` mirroring PropLines. Density is viewport-only: Home / fixture / `/props` / `/fancy` all use `auto`. Home = mixed Top-10 (see `HOME_TOP` entry); fixture keeps all. `OverviewRow` → compact wrapper.
- **Callers:** HotHome, MatchFancy list, Fancy cards, HotProps

### 2026-11-15 — Scan Edge + MiniBars slot count (Home alignment)
- **Path:** `site/src/components/app/mini-bars.tsx` (`ScanEdge`, `SCAN_ROW_GRID`, `MINI_BARS_SLOTS`); `hot-props.tsx` / `match-fancy.tsx`; mobile `mini-bars.tsx`
- **Change:** Edge column is fixed `w-11` via `ScanEdge` so per-row `auto` grids no longer shift the bars. MiniBars always pads to 10 slots so short L-histories are not chunkier than a full L10 (Runs vs Player performance on Home).
- **Callers:** Home mixed props/fancy list, Props compact, Match Fancy, dense L10 chart

### 2026-11-15 — Prop / fancy scan twins share MiniBars slot
- **Path:** `site/src/components/app/mini-bars.tsx` (`MINI_BARS_SLOT`, `MiniBarsSlot`); `match-fancy.tsx` (`OverviewRow`); `hot-props.tsx` (Not in XI); mobile `fancy-row.tsx`, `live-bits.tsx`, `prop-row.tsx`
- **Change:** Fancy no longer forces `sm:w-[72px]` on MiniBars (was narrower than props). Shared slot class 72→104. Title weight/`items-center` and `Opened at` copy match PropLines compact.
- **Callers:** Home mixed list, Match Fancy tab, Props compact rows

### 2026-11-15 — PropLines (unify PropRow + PropTable)
- **Path:** `site/src/components/app/hot-props.tsx` (`PropLines`, `PropLineIdentity`, `PropLineMeta`); `hot-home.tsx`; catalogue `row-density-demos.tsx`; mobile `prop-row.tsx` (compact twin)
- **Change:** One priced-line surface with `density` `auto` | `compact` | `dense`. Compact = scan list (phones / Home / app); dense = research table from `lg`. Shared identity/meta helpers. `PropRow` / `PropTable` thin deprecated wrappers. MarketTape and fancy OverviewRow unchanged.
- **Callers:** HotProps (`auto`), HotHome (compact `<li>` via PropRow for mixed fancy list), `/props`, fixture props, design host Rows topic
- **PR:** (this change)

### 2026-11-15 — App twins: scoreboard, strip, StatusLabel, scorecard
- **Path:** `mobile/src/ui/match-header.tsx`, `live-board.tsx`, `status-label.tsx` (new), `live-bits.tsx`, `fixture-card.tsx`, `next-match.tsx`, `tick.tsx`, `motion.tsx` (LiveDot → miss)
- **Change:** Android/iOS match web: Hotstar scoreboard + LIVE pill (white on miss), live strip (bowler + `formatBall` ongoing over | batters), StatusLabel tones, full scorecard segmented `Team · score` + `Bleed` tables, no partnership/CRR on full card. Tick `arrow={false}` on scoreboard.
- **Callers:** Fixture page ScorecardCard, rail FixtureCard, prop Live/In play marks

### 2026-11-15 — Full scorecard edge-bleed + team categories
- **Path:** `site/src/components/app/live-board.tsx` (`ScorecardBody`, `ScorecardAccordion`)
- **Change:** Batting/bowling use `TABLE_BLEED` + `TABLE_HEAD`. Multi-innings switch is a MarketTape-style segmented category bar (`Team · score`), not chips. Partnership / last wkt / CRR / RRR stay off the full card (live strip only).
- **Callers:** Fixture accordion + `/fixture/:id/scorecard`

### 2026-11-15 — StatusLabel (central match / row status)
- **Path:** `site/src/components/app/status-label.tsx` (new); `live-spot.tsx` (`LiveBadge` / `InPlayBadge`); `match-scoreboard.tsx`; `fixture-card.tsx`; `match-status.tsx`; catalogue Buttons topic
- **Change:** One cva recipe: tone `live` | `inPlay` | `session` | `muted` × surface `pill` | `plain` | `dot`. LIVE pill = white on miss. Call sites stop inventing status colours.
- **Callers:** Fixture scoreboard, FixtureCard, MatchStatus, prop/fancy Live / In play marks

### 2026-11-15 — Fixture MatchScoreboard (Hotstar-style card)
- **Path:** `site/src/components/app/match-scoreboard.tsx` (new); `live-board.tsx` (`LiveBoard` strip); `Fixtures.tsx` (`MatchHeader`); catalogue Data topic
- **Change:** Web fixture header is series · mirrored crest/score · centre `StatusLabel` · live strip (bowler O-R-W + ongoing over balls with `formatBall` extras | batters with strike dot). Dropped player Face avatars from the strip. App twin deferred until this layout is confirmed.
- **Callers:** `/fixture/:id` header; design host MatchScoreboard stage
- **PR:** (web-only)

### 2026-11-15 — Live vs In play badges; in-play lines only without pre-match
- **Path:** `site/packages/engine/inplay-lines.js` (`liveMerge`); `site/src/components/app/live-spot.tsx` (`LiveBadge`, `InPlayBadge`); `hot-props.tsx` / `match-fancy.tsx` / `live-markets.tsx`; mobile `live-bits.tsx` / `prop-row.tsx` / `fancy-row.tsx`; `engine/live.js` (`onNow`)
- **Change:** **Live** = player on now (crease / bowling). **In play** = live-priced row. `liveMerge` only adds a live-priced row when that market was not offered pre-match; pre-match markets keep their rows and so-far; in-play prices for those stay in the snapshot/log only.
- **Callers:** Props scan + table, Match Fancy overview / live markets, app twins; design host scan demos

### 2026-11-15 — FixtureCard stacked sides + app score Tick
- **Path:** `site/src/components/app/fixture-card.tsx`; `mobile/src/ui/fixture-card.tsx`
- **Change:** Web FixtureCard sides match the app (stacked crest · name · score rows; pending skeleton while live scores load). App `LiveScore` wraps live totals in `Tick` (`runs + wkts/100`) so score updates flash like the site.
- **Callers:** Home fixture rail (web + app); any other FixtureCard / LiveScore use

### 2026-11-15 — ResultStamp (Hit tick / Miss cross) on props + fancy
- **Path:** `site/src/components/app/result-stamp.tsx` (+ `sideStamp`); `hot-props.tsx` (`PropRow`), `match-fancy.tsx` (`OverviewRow`); `mobile/src/ui/result-stamp.tsx`, `prop-row.tsx`, `fancy-row.tsx`; catalogue `row-density-demos.tsx`
- **Change:** Scan rows share one recipe: colour O/U text, muted odds, compact Edge (always), tick/cross beside odds when settled, MiniBars; no list save star / so-far text / +N books under the row. Fancy list drops inline BookTable (detail keeps books).
- **Callers:** Home mix, `/props`, Match Fancy / Fancy cards, app Props + Fancy tabs

### 2026-11-15 — Prop & fancy scan rows (web product)
- **Path:** `site/src/components/app/hot-props.tsx` (`PropRow`), `match-fancy.tsx` (`OverviewRow`); catalogue demos in `row-density-demos.tsx`
- **Change:** Phone list rows are scan-first (Props.Cash-style): avatar · name · one model-side price (O/U pill + line + stat + odds) · compact **Edge** · MiniBars. Dropped dual book lanes / +N / ground / L10 foot / "Model … Over" stack from the list (detail still has books). Live keeps so-far / progress.
- **Callers:** Home props mix, `/props`, Match Fancy list, Fancy cards; app twins still pending confirm

### 2026-11-15 — App copy aligned to web
- **Path:** `mobile/src/ui/tick.tsx`, `fixture-card.tsx`, `grid-table.tsx`, `ground-page.tsx`, `next-match.tsx`, `app/(tabs)/props.tsx`, `saved.tsx`, `player/[idx].tsx`, `lib/info.ts`
- **Change:** Standing push → **On the line**; finished no-props CTA → **Match**; Custom line empty / Props filter empty / ground tour **Live** / Saved sign-in / player empty bodies match site wording.
- **Callers:** Prop rows, fixture rail, ground, Props tab, Saved, Player

### 2026-11-15 — Market tape: thresholds in info only
- **Path:** `site/src/components/app/market-tape.tsx`, `mobile/src/ui/market-tape.tsx`
- **Change:** Dropped the on-card “Over at 2.50…” / “Over at 1.40…” footnotes. Web adds an info popover (same wording as the app `tape` topic); app keeps `InfoButton` on every tape header (including hits-only). Tab labels use web wording (`High odds hits · N` / `Low odds misses · N`) on both; web segmented track is full-width equal segments (same job as the app `Segmented`).
- **Callers:** Home tape, Player props tape

### 2026-11-14 — Mobile player: Match Fancy / web Player shape
- **Path:** `mobile/src/app/player/[idx].tsx`, `ui/window-pills.tsx`, `ui/book-table.tsx`, `ui/side-book.tsx`, `ui/page-header.tsx` (`titleStyle` / `subtitleStyle`), `ui/icons.tsx` (`ChevronDown`)
- **Change:** Chart-led first viewport; metrics only (no phone gauge); centred O/U + stepper under chart; quiet hairline `WindowPills`; O/U hit-rate meters + book lanes (`SideBook` / `BookTable` twins); drop Alt lines accordion and At a glance; When it hits is its own tab; sticky header title fades in as the hero name scrolls away.
- **Callers:** Player detail; WindowPills anywhere else using the look-back band

### 2026-11-14 — Mobile: Tick flash + Press timing (Reanimated 4.7)
- **Path:** `mobile/src/ui/tick.tsx`, `press.tsx`, `collapsible.tsx`
- **Change:** Precompute Tick flash colours (`FLASH_RISE` / `FLASH_FALL`) outside `useAnimatedStyle` — calling `tint.*` inside a worklet threw Worklets “Tried to synchronously call a Remote Function” (`miss`). Press / TurnChevron CSS transitions use `"ease-out"` only; `cubicBezier(...)` still serialises to `cubic-bezier(...)` and Reanimated 4.7 rejects it as an invalid predefined timing function.
- **Callers:** Live price / so-far flashes; every `Press`; Fancy book chevrons

### 2026-11-14 — Mobile: docked tab bar; no liquid glass / floating chrome
- **Path:** `mobile/src/components/tab-bar.tsx`, `app-tabs.tsx` (deleted `floating-tab-bar`, `app-tabs.android/web`, `ui/glass`), `ui/phase-bar.tsx`, `ui/insets.ts`, `TAB_BAR_HEIGHT` 54
- **Change:** One solid, full-width docked tab bar on iOS/Android/web. Home phase strip (In play / Pre-match / Completed) sits in page flow flush above it. No floating capsule, `NativeTabs`, or `GlassView`.
- **Callers:** All six tabs; Home rail + phase strip; web preview

### 2026-11-14 — Mobile: Press CSS transition; skeleton pulse; Tick/Collapsible mount-on-use
- **Path:** `mobile/src/ui/press.tsx`, `skeletons.tsx` / `SkeletonGroup`, `tick.tsx`, `collapsible.tsx`, `motion.tsx`
- **Change:** Press is a 120 ms UI-thread CSS transform transition (plain Pressable when `scale={1}` or reduce-motion). Skeletons: one opacity pulse per group (was per-block SVG sweep). `Tick` flash and `Collapsible` book tables mount only after first use.
- **Callers:** Every tappable row/chip; `Working` / page skeletons; prop rows; Fancy books

### 2026-11-14 — Flags: parent-nation codes; kit/face keep honest empties
- **Path:** `engine/flags.js` (`flagCode`, `FLAG_CODES`), `lib/assets.ts` (`flagUrl`), `share-text.js`
- **Change:** Flagcdn lookup moved to the engine; U19 / A / Champions / Women strip to the senior flag; added missing nations (USA spellings, Costa Rica, Cameroon, Iran, Ivory Coast, …). Still no source AD jersey or stock helmet face as UI fallbacks.
- **Callers:** TeamBadge / TeamFlag / mobile team-badge; match share emoji flags

### 2026-11-14 — Player kit: no AD placeholder; format-row py-snug
- **Path:** `engine/photos.js` (`teamId`, `TEAM_FILL`, `teamJerseys`), `Player.tsx` / `match-fancy.tsx` / `hot-props.tsx` sticky parent row, `build.py` photos `t` backfill, `crex_assets.TEAM_ALIASES`
- **Change:** Dropped the generic Source A `AD` shirt fallback (looked like a real kit when `photos.t` omitted a side, e.g. Afghanistan). `TEAM_FILL` + build-time re-match of assembled teams cover holes; `teamId` tries full fold before stripping women (U19 Women); USA Base spelling aliased to source `united states`; format/scope + Filters hairline rows use `py-snug`.
- **Callers:** PlayerPortrait / crests / share cards; Player + Match Fancy + Hot props sticky bands

### 2026-11-14 — Sticky filter rhythm: snug pads, ad under band
- **Path:** `pill-group.tsx` (`sub` → `py-snug`), `Player.tsx`, `match-fancy.tsx`, docs
- **Change:** Sub-row `py-stack` left a hole under the flush header that looked like top gap until the band stuck. Filled chip stack uses `gap-snug py-snug` (tight read as missing). `player_detail_top` / `fancy_detail_top` sit below the sticky band so ads cannot open a scroll-top gap above the chips.
- **Callers:** All `PillGroup sub`; Player + Match Fancy detail sticky bands

### 2026-11-14 — Sticky filter parent row: items-center; equal filled-chip stack
- **Path:** `Player.tsx`, `match-fancy.tsx`, `hot-props.tsx`, `DesignSystem.tsx`
- **Change:** Format/scope/prop + Filters used `items-stretch`, so the control-tall row left a dead band under the underline before the next chips. `items-center` on that hairline row everywhere; Player Test innings + prop pills share one filled-chip stack (even vertical rhythm).
- **Callers:** Player sticky band; Match Fancy; Props screener; catalogue StickyFilterBand stage

### 2026-11-14 — PillGroup: snap mount; Player Test innings spacing
- **Path:** `site/src/components/app/pill-group.tsx`, `site/src/pages/Player.tsx`
- **Change:** Newly mounted pill rows no longer spring-fly the selection thumb or smooth-scroll on first paint (Test innings under format felt random). Innings chips sit inside the format hairline block with one `pb-tight` (not a third padded band); prop pills keep a single `py-tight` below.
- **Callers:** All `PillGroup` surfaces; Player Test batting filter band

### 2026-11-14 — Player Test: keep format chips when innings scope shows
- **Path:** `site/src/pages/Player.tsx`
- **Change:** Test batting innings chips (Both / 1st / 2nd) shared the format row and squeezed T20/ODI/Test/Hundred away. Format + Filters stay the parent row; innings are filled pills on their own row under it (Fancy market-under-scope shape), then prop pills.
- **Callers:** Player sticky filter band on Test batting stats

### 2026-11-14 — ChartBars width: match Fancy ValueBars flex-1 row
- **Path:** `site/src/components/app/chart.tsx`, `mini-bars.tsx` (`ValueBars`)
- **Change:** Player chart left shift / “missing” first bar — y-axis `0`/`9` ticks (grid column, then overlay) sat on the oldest bar. Removed axis ticks entirely (Fancy `ValueBars` has none). Full-width in-flow `flex-1` / `gap-tight` bars; dashed line + value on the right only. No Motion `scaleY`.
- **Callers:** Player, Match Fancy detail, ResultView, design-system ChartBars stage

### 2026-11-14 — StickyFilterBand + flush header; Game log stays in tabs
- **Path:** `site/src/components/app/page.tsx` (`StickyFilterBand`), `lib/header-slot.tsx` (`useHeaderFlush`), `DesignSystem.tsx`, docs
- **Change:** Central sticky chip/filter band (`bg-background/85` blur under header). Pair with `useHeaderFlush(true)` when the band leads the page so the shell header uses `bg-card` and drops its hairline (Player, Match Fancy detail, Fixture tabs). `/props` and Ground full page use the band without flush (title/hero above). Catalogue stage under Data & metrics. Player desktop Game log reverted out of `StickyPanel` — stays in bottom tabs at every breakpoint; rail is Lines only.
- **Callers:** Player, Match Fancy detail, Props screener, Ground `/fixture/:id/ground` + `/venue/:id`, Fixture chips

### 2026-11-14 — Player polish: crumbs pad, zero bars, O/U blocks, splits bleed
- **Path:** `Player.tsx`, `chart.tsx`, `viz.tsx`, `result.tsx`, `match-fancy.tsx`
- **Change:** Desktop crumbs `pt-stack` under flush; ChartBars zeros as visible miss bars; void/XI status centered; O/U meters in ground-style hairline blocks (Player + Match Fancy); RateHeatStrip `label-cap` above cells; SplitTables accordion pulls to edges so TABLE_BLEED dividers reach the gutter; Loaded uses `gap-section` / `gap-stack`.
- **Callers:** Player, Match Fancy detail, Splits / ResultView heat strip

### 2026-11-14 — Narrow DetailSplit callers (revert Home / Competitions / Ground matches grids)
- **Path:** `hot-home.tsx`, `Markets.tsx`, `fixture-ground.tsx`, docs
- **Change:** Reverted Home tape\|props 2-col (left Props half-width when tape empty), Competitions `CardGrid` of link rows, and Ground matches `CardGrid` of FixtureCards — those broke density rather than helping. `DetailSplit` / `StickyPanel` stay on Player, Match Fancy, Ground markets; `CardGrid` stays on Fancy list + catalogue.
- **Callers:** Home, `/competitions`, Ground matches list

### 2026-11-14 — DetailSplit, StickyPanel, CardGrid
- **Path:** `site/src/components/app/page.tsx`, `site/src/pages/DesignSystem.tsx`
- **Change:** Shared desktop layout jobs — asymmetric `DetailSplit` (chart | rail), `StickyPanel` (sticky max-height bleed rail), `CardGrid` (1/2/3 directory). `DataTable` gains optional `onRowClick`. Catalogue stages under Data & metrics.
- **Callers:** Player, Match Fancy detail, Ground markets, Fancy list, Fixture Form

### 2026-11-14 — Drop lucide-react dependency
- **Path:** `site/package.json`, `site/package-lock.json`, `site/components.json`, `docs/DESIGN_SYSTEM.md`
- **Change:** Removed unused `lucide-react`; dropped `iconLibrary: lucide` from shadcn config. New CLI components must be converted to Heroicons (import ban in design-tokens.test.ts).
- **Callers:** anyone running `npx shadcn add`

### 2026-11-14 — shadcn ui: Lucide → Heroicons
- **Path:** `site/src/components/ui/{sheet,dialog,accordion,checkbox,select,command,sidebar,dropdown-menu}.tsx`, `site/src/lib/design-tokens.test.ts`
- **Change:** Replaced Lucide icons with Heroicons (`XMarkIcon`, chevrons, `CheckIcon`, `MagnifyingGlassIcon`, `Bars3Icon`); radio indicator is a filled span (no CircleIcon). Lucide import ban now covers `components/ui` too.
- **Callers:** every Sheet/Dialog/Select/Command/Sidebar/Dropdown/Accordion/Checkbox surface

### 2026-11-14 — Catalogue: badges, BookTable, LadderRow
- **Path:** `site/src/pages/DesignSystem.tsx` (Data & metrics)
- **Change:** PreviewFrame stages for TeamBadge sizes / LeagueBadge / TeamFlag, BookTable (+N books), and LadderRow priced ladder with synthetic books.
- **Callers:** design host `/docs/data`

### 2026-11-14 — Badge type roles + GOVERNED expansion
- **Path:** `site/src/components/app/badges.tsx`, `player-picker.tsx`, `sign-in-sheet.tsx`, `site/src/lib/design-tokens.test.ts`
- **Change:** Tiny badge initials use `text-caption` (no hard px); silhouette uses translate not margin; picker meta uses `text-footnote`; sign-in form stacks with `gap-stack` (no `mt-tight`). Enrolled remaining product app modules + `AdminAds` in GOVERNED.
- **Callers:** Home rail chips, AvatarGroup, TeamFlag, PlayerBadge, Tools player picker, Sign-in sheet; all design-token CI checks

### 2026-11-14 — Endpoint matrix Partial → Aligned
- **Path:** `docs/DESIGN_SYSTEM.md`, `docs/SITE.md`
- **Change:** `/competitions`, `/pair`, and `/teams`/`/team/:id` marked Aligned (EmptyState, bleed tables, ResultView, GOVERNED). SITE.md GOVERNED note updated — product surfaces enrolled.
- **Callers:** design handbook only

### 2026-11-14 — Design-host auth + chrome handoff harden
- **Path:** `site/src/lib/auth.tsx`, `site/src/pages/AuthCallback.tsx`, `site/src/main.tsx`, `site/src/lib/design-host.ts`, `Header.tsx`, `IosTabBar.tsx`, `GlobalSearch.tsx`, `chrome.tsx`
- **Change:** Design-host Google/email OAuth finishes on `PRODUCT_ORIGIN/auth/callback?next=`; stray design `/auth/callback` redirects to product; tab bar never selected on catalogue; footer uses `PRODUCT_ORIGIN`.
- **Callers:** design host Sign-in / Saved / tabs / search entity hits

### 2026-11-14 — Centralization rule + typography font stack code block
- **Path:** `.cursor/rules/design-system-centralization.mdc`, `docs/DESIGN_SYSTEM_CHANGELOG.md`, `site/src/components/design-system/reference.tsx`
- **Change:** Always-on Cursor rule for DS ↔ product sync before merge; append-only changelog; `font-sans-stack` shown in a `<pre><code>` block with copy on Typography.
- **Callers:** all UI PRs; design host `/docs/type`

### 2026-11-14 — Docs content column (PreviewFrame + DocsArticle)
- **Path:** `site/src/components/design-system/docs-article.tsx`, `example-stage.tsx`, `site/src/pages/DesignSystem.tsx`
- **Change:** Catalogue right pane uses docs article header, When to use, On this page TOC, DocsPager; live demos use `PreviewFrame` (H2 + Preview toolbar). Product shell Header/Sidebar recipe reused; Saved/search/tabs hand off via `design-host.ts`.
- **Callers:** design host only (`design.fancy.cash` / `VITE_DESIGN_SYSTEM_HOST`)

### 2026-11-14 — ChartBars line on light docs
- **Path:** `site/src/components/app/chart.tsx`
- **Change:** Threshold line uses `border-foreground/35` so it reads on `design-light` as well as product dark.
- **Callers:** Player, ResultView, design-system Data & metrics stage

### 2026-11-15 — App matched to the phone site (header, chips, rows, phase tabs, motion)
- **Path:** `mobile/src/ui/brand.tsx`, `chips.tsx`, `capsule.tsx`, `match-chip.tsx`, `phase-bar.tsx`, `prop-row.tsx`, `fancy-row.tsx`, `star.tsx`, `motion.tsx`, `tick.tsx`, `tokens.ts`, `mobile/src/lib/tabs.ts`, `mobile/src/app/(tabs)/index.tsx`, `props.tsx`, `fancy.tsx`
- **Change:** `AppHeader` is the brand bar on every tab with Search and Account (sign in / Saved), the tab's title in a row under it. Chosen chips (`Chips`, `ChoiceChip`, `CapsuleTabs`, `MatchChips`) are the accent fill with dark text, 150 ms fade; `MatchChips` shows a Live / session tag and an optional leading "All". Home's phase tabs sit under the header on a hairline, count quieter. `PropRow` follows the site's row: `O/U` line in Barlow Condensed Bold (`metric`), best Over and Under each with its book (`BookTable` behind "+N books"), watchlist star top right, model edge (`figure`), L10 count coloured by rate. `OverviewRow` uses the same figures. Fancy tab matches are flat sections closed by a hairline, not cards. Player props has the site's match-chip and stat-chip rows. Tab label "Player props". Motion: `Rise` (the site's card entrance: 8 px, 300 ms, 40 ms stagger, first paint only), tick flash 450 ms, live dot 1 ↔ 0.5 in 2 s. New tokens: `metric`, `figure`, `tint.destructive`.
- **Callers:** every tab (header), Home rail and props block, Player props, Fancy, fixture Props / Match Fancy lists, player stat switch, filter sheets

### 2026-11-15 — Header reverted; native motion; fixture and player pages flat like the phone site
- **Path:** `mobile/src/ui/brand.tsx`, `motion.tsx`, `tick.tsx`, `line-tabs.tsx` (new), `phase-bar.tsx`, `match-header.tsx`, `live-board.tsx`, `tournament-stats.tsx`, `mobile/src/app/fixture/[id]/index.tsx`, `player/[idx].tsx`, `(tabs)/index.tsx`, `(tabs)/leagues.tsx`
- **Change:** `AppHeader` is back to the earlier one (brand on Fixtures, each other tab's own title in the bar, Search). Motion is native rather than copied from the site: entrances are springs (`enter`, `Rise`), the LIVE dot has a ring that spreads and fades (`LiveDot`), a number that moved rolls in on a spring over a fading wash (`Tick`), content fades in over its skeleton (`Appear`). New `LineTabs`: underline tabs with one underline that glides on a spring; `PhaseBar` and the player's format switch use it. The match block on a fixture page is flat (no card), and the page's sections are chips under it with the open one's stat chips below. League chips use the accent fill; season facts, the leader figure and the table's key column are Barlow Condensed Bold.
- **Callers:** every tab (header), Home, fixture page, player page, Leagues, league page

### 2026-11-17 — Team crests without a container (site, app, share images)
- **Path:** `site/src/components/app/badges.tsx` (`TeamBadge`, `TeamAvatar`), `site/src/pages/Player.tsx`, `mobile/src/ui/team-badge.tsx`, `site/packages/engine/card.js`, `poster.js`, `brand-draw.js`
- **Change:** a team crest is the logo alone: no round tile, border, background or padding, so the whole crest shows at the full size of its box (`object-contain`; initials when there is no image). The `bare` prop is gone (it is the only look); `TeamAvatar` (AvatarGroup) loses its circle and background too. The player header's team link loses its grey disc. The link card and the share poster draw crests the same way, cropped to the logo's visible pixels. Both images also draw the site's own brand (dark tile, green gradient F, "Fancy.cash" in Satoshi bold, as `Brand` in `Header.tsx`) and each listed book as its logo with no pill behind it, not its name. League badges keep their round tile. A women's side shows only its own team's logo (never the men's crest of the same name): with no women's team listed it falls back to the flag or initials (`teamId` in `engine/photos.js`).
- **Callers:** every `TeamBadge` / `TeamAvatar` (fixture cards, rows, chips, headers, player and team pages, app fixture cards, next match, match header), card and poster


### 2026-11-17 — Player page match card: one line, history in its own section (site + app)
- **Path:** `site/src/components/app/next-match.tsx` (`NextMatch`, new `MatchupRates`, `whenLabel`), `mobile/src/ui/next-match.tsx` (`NextMatchCard`, `MatchupRates`, `whenLabel`), `site/src/pages/Player.tsx`, `mobile/src/app/player/[idx].tsx`
- **Change:** the card is a bordered strip on the card background: the opponent's crest and "vs Opponent" (his own side is in the page header); on one line, "vs Opponent on 29 Oct · 3:00 pm" (Live / Completed in place of the date while it is on; the ground is in the history tile below). The line's standing (or "No listed odds") stays under that. No heading row, no repeated competition / format text, and the app's book table is gone (the lanes above already list the books, as on the site). How he has gone over / under the chart's line at this ground and against this side is now `MatchupRates`, a separate section under the card (history only, never prices).
- **Callers:** player page on both the site and the app (data and empty states)

### 2026-11-17 — `cn` keeps Barlow numbers (font weight names)
- **Path:** `site/src/lib/utils.ts` (+ `utils.test.ts`), `site/src/pages/Player.tsx` (`Metric`)
- **Change:** `cn` now knows `font-editorial / copy / label / emphasis / display-heavy` are weights. Before, `font-condensed font-label` was read as two font families and the first was dropped, so numbers written with the condensed face (player metrics, window pills, hit rates, odds) rendered in Satoshi. They now use Barlow Condensed as written. `Metric` values use `font-label` (medium) with it.
- **Callers:** every `cn("font-condensed … font-label|font-emphasis")` on the site (player page metrics and window pills, hit rates, next-match rates, alt lines, hot props, mini bars); check number columns at phone width

### 2026-11-17 — Ad slot: strip chrome only around a real creative
- **Path:** `site/src/components/app/ad-slot.tsx` (+ test)
- **Change:** an AdSense slot counts as filled (border strip, minimum height) only when `data-ad-status="filled"` **and** the `ins` holds an `iframe`. A blank or placeholder fill, the likely cause of an edge-to-edge line under the player hero on a real phone while no ad ran, now stays hidden. Manual creatives are unchanged.
- **Callers:** every `AdSlot` / `StatsAd`

### 2026-11-17 — Player page: match strip under the hero, metric values, manual ad strip
- **Path:** `site/src/pages/Player.tsx`, `mobile/src/app/player/[idx].tsx`, `site/src/components/app/ad-slot.tsx`
- **Change:** the match strip moves to the top of the stats block, right under the player image; the Opponent metric is gone (the strip names the opponent); metric values are Barlow Condensed at 22 px, medium weight, including Prop; header and metrics dividers removed (site and app). A manual ad creative draws its strip only after its image has loaded, and a broken image leaves nothing (a zero-height image used to leave a lone edge-to-edge line).
- **Callers:** player page (site and app), every `AdSlot`

### 2026-11-17 — Tables are boxed in the page margin (site + app)
- **Path:** `site/src/components/app/page.tsx` (`TABLE_BLEED`, `DataTable`), `site/src/pages/Player.tsx` (game log), `mobile/src/ui/data-table.tsx` (`TABLE_BLEED`, via `Bleed`)
- **Change:** `TABLE_BLEED` is now a hairline on all four sides inside the page margin (it was edge to edge with top and bottom lines only), so every table reads like the hit-rate box. Cells and the game log rows use the normal snug inset instead of the gutter. The name stays (`bleed` prop) so call sites are unchanged. Not touched: the bespoke full-width lists (Match Fancy, Hot props, home mix, top batter, ladder panel), which are not `TABLE_BLEED` tables.
- **Callers:** every `DataTable bleed`, `Bleed`, `live-board` batting / bowling, splits, Ask results, player game log; check each at phone width

### 2026-11-17 — Player page: whole strip links, ads draw no divider, crest 64 px, app fonts synced
- **Path:** `site/src/components/app/next-match.tsx`, `mobile/src/ui/next-match.tsx`, `site/src/components/app/ad-slot.tsx`, `site/src/pages/Player.tsx`, `mobile/src/app/player/[idx].tsx`, `mobile/src/ui/data-table.tsx`
- **Change:** the whole match strip is the link / press target (site: the bordered box is the `Link`; app: the whole card is a `Press`), not only its first row. Ad slots draw no hairline at all, and AdSense counts as filled only when its iframe has a real size: on a phone it reported "filled" with a zero-size `aswift_*` iframe, which left a lone edge-to-edge line between the hero and the strip. Team crest in the hero is 64 px on the site (58 px frame in the app), down from 80. App metric values use Barlow Condensed medium at 22 pt like the site's.
- **Callers:** player page (site and app), every `AdSlot`, app `Metric` (compact)

### 2026-11-17 — Book logos are published data: a new book needs no app update
- **Path:** `site/public/books/books.json`, `site/packages/engine/books.js`, `site/src/lib/books.ts`, `site/src/components/app/book-badge.tsx`, `mobile/src/ui/book-badge.tsx`, `site/src/main.tsx`, `mobile/src/app/_layout.tsx`, `site/api/og.js`
- **Change:** the list of books (stem, display name, logo file) is `public/books/books.json`, fetched once at start (`loadBookManifest`) and merged into the engine's table; `BookBadge` (site and app) subscribes and re-draws when it arrives. The table in `books.js` is only the offline / first-launch fallback. Adding a book = its logo file + one entry in `books.json` (a node test checks the file list and the manifest agree). Added bc.game.
- **Callers:** every `BookBadge` (site and app), the share card (`api/og.js`)

### 2026-11-23 — Toss winner rows show each side's toss record
- **Path:** `site/src/components/app/toss-winner.tsx`, `mobile/src/ui/toss-winner.tsx`, `site/src/components/app/match-fancy.tsx`, `mobile/src/ui/match-fancy.tsx`
- **Change:** under each side's name the row adds one line of the existing description style, "Won 6 of last 10 tosses · chose bat 4", from `tossRecord` (engine). No new component or variant; hidden when the build carries no toss data or the side has none on record.
- **Callers:** Match Fancy, Match scope (site and app)

### 2026-11-23 — Toss winner rebuilt as ordinary fancy rows (W / L form, no edge)
- **Path:** `site/src/components/app/fancy-lines.tsx`, `mobile/src/ui/fancy-row.tsx`, `site/src/components/app/match-fancy.tsx`, `mobile/src/ui/match-fancy.tsx`; removed `site/src/components/app/toss-winner.tsx`, `mobile/src/ui/toss-winner.tsx`
- **Change:** the separate Toss winner section is gone. The toss is two rows (one per side) in the existing fancy list, last in the Match scope: same crest / label / meta / hit-rate / ground columns, `FormChips` (W / L) in the chart slot, no edge, nothing to open. The "vs opponent" and "at ground" toss records sit in the sub line (phone) and the ground column (dense). No new component or variant.
- **Callers:** `FancyLines` (compact and dense), `OverviewRow`, Match Fancy list (site and app)

### 2026-11-23 — Toss row text: tooltip when cut off (site), two lines (app)
- **Path:** `site/src/components/app/fancy-lines.tsx`, `mobile/src/ui/fancy-row.tsx`
- **Change:** the toss row's record line, book name and ground column truncate on the site; each is the existing `Tooltip` (shadcn) and shows the full text on hover / focus only when it is really clipped (`TruncTip`). On the app, where there is no hover, the record line wraps to two lines instead of truncating. No new component or variant.
- **Callers:** toss rows in `FancyLines` (compact and dense) and `OverviewRow`

### 2026-11-24 — Fixture tabs: one two-row control pattern (site)
- **Path:** `site/src/components/app/hot-props.tsx`, `grid-filters.tsx`, `fixture-ground.tsx`, `recent-form.tsx`, `site/src/pages/OddEven.tsx`
- **Change:** every fixture tab has the same two levels: the section chips, then one edge-to-edge row of underlined `PillGroup sub` tabs (prop type, stat, format, overs, scope) with the one `FilterButton` at the right and the hairline under it; no extra padding between. Form and Odd / Even lists run edge to edge (hairlines meet the screen edge, copy keeps the gutter). The Odd / Even tab replaces Grid in the tab row. No new variant: `sub` and `FilterButton` already existed.
- **Callers:** fixture page tabs Props, Match Fancy, Ground, Form, Odd / Even, Custom line (the app's screens follow in a later change)

### 2026-11-24 — PillTabs drawn like PillGroup chips; team page order (site)
- **Path:** `site/src/components/app/pill-tabs.tsx`, `site/src/pages/Markets.tsx`
- **Change:** `PillTabs` (team and league section tabs) now draws the same chips as `PillGroup`'s default (primary pill on the selected one, card chips, same height, text size and gap) instead of its own accent pill, so a team or league page reads like the fixture page. On the team page the section chips come first and the format is the underlined `PillGroup sub` row with its hairline under them (it was above the chips).
- **Callers:** team page, league page, design-system catalogue

### 2026-11-24 — Segmented tab switches become underlined sub-tabs (site)
- **Path:** `site/src/components/app/tournament-stats.tsx`, `site/src/pages/Simple.tsx`, `site/src/pages/Player.tsx`
- **Change:** the raised-thumb segmented control (Batting / Bowling / Overall, Teams / Venues, the player's sections) is now the same underlined `PillGroup sub` row with an edge-to-edge hairline as every other second-level tab row. The O / U value toggle on the player page stays segmented: it is a value switch, not tabs.
- **Callers:** Leagues and league stats, Teams & venues, player page sections

### 2026-11-24 — Two levels: underlined sections, outlined filter chips (site) — supersedes the three entries above
- **Path:** `site/src/components/app/pill-group.tsx` (new `chips` variant), `pill-tabs.tsx`, `match-fancy.tsx`, `hot-props.tsx`, `grid-filters.tsx`, `fixture-ground.tsx`, `site/src/pages/Fixtures.tsx`, `Markets.tsx`, `OddEven.tsx`
- **Change:** the first level of every page is one underlined row with a hairline under it (`PillGroup sub`; `PillTabs` is the same look): the fixture tabs, the team and league sections. The second level is small outlined filter chips (`PillGroup chips`: selected = primary outline, no sliding thumb) with the one `FilterButton` at the right: prop type, stat, format, overs, scope and market chips. The filled green pill now only appears where a chip is a real choice on its own (day and match rails, filter sheets). Chosen by the user from four options (underline plus outlined chips).
- **Callers:** fixture tabs (Props, Match Fancy, Ground, Form, Odd / Even, Custom line), Match Fancy market page, team and league pages (the app follows in a later change)

### 2026-11-24 — Toss moves to its own tab; shared MarkRow / MarkSection (site)
- **Path:** `site/src/components/app/mark-rows.tsx` (new), `site/src/pages/Toss.tsx` (new), `OddEven.tsx`, `match-fancy.tsx`, `Fixtures.tsx`
- **Change:** the Toss winner rows are gone from the Match Fancy list and live in a Toss tab built like Odd / Even from the same shared `MarkRow` (title, headline figure, tappable marks) and `MarkSection` (heading over hairline rows). The toss rendering inside `FancyLines` stays for the app's twin until its Toss screen exists.
- **Callers:** fixture tabs Toss and Odd / Even

### 2026-11-24 — App: Odd / Even and Toss screens (`MarkRow` / `MarkSection`)
- **Path:** `mobile/src/ui/mark-rows.tsx` (new), `odd-even.tsx` (new), `toss.tsx` (new), `match-fancy.tsx`, `mobile/src/app/fixture/[id]/index.tsx`
- **Change:** the app's Odd / Even tab (was a "coming soon" placeholder) and a new Toss tab are the twins of the site's: a heading per side, then hairline rows with tap-for-detail marks (`MarkRow`, `MarkSection`, twins of the site's `mark-rows.tsx`), overs as the existing `Chips` and the window in the existing `FilterSheet`. The toss rows leave the app's Match Fancy list. Same engine functions as the site (`parity.js`, `toss.js`).
- **Callers:** fixture screen tabs Toss and Odd / Even


### 2026-11-25 — In play line badge (`Badge` variant `miss`) and in-play rows first
- **Path:** `site/src/components/ui/badge.tsx` (variant `miss`), `mobile/src/ui/badge.tsx` (new, twin of the shadcn `Badge`), `live-spot.tsx`, `mobile/src/ui/live-bits.tsx`, both `match-fancy.tsx`, `site/packages/engine/inplay-lines.js` (`inPlayFirst`), `site/src/pages/DesignSystem.tsx`
- **Change:** the in-play mark on prop and fancy rows is the shadcn `Badge` (variant `miss`: miss-tinted, miss text) reading **In play line**, not a caption; `StatusLabel` keeps its plain `inPlay` caption only. The app gets a `Badge` twin with the same variants. Rule: in-play rows come first in every row table (AGENTS.md 9a, docs/SITE.md "In-play lines first"); Match Fancy now lists in-play-only markets and in-play scored rows before the pre-match ones.
- **Also:** a match page's Props rows follow the live scorecard (crease, bowler now, batting order, bowling order) via `scorecardRank` and the screener's `order(rows, s, rank)`.
- **Callers:** `InPlayBadge` on Props, Match Fancy (scored and `liveRows`), Hot props rows

### 2026-11-25 — App: Custom line uses the prop row and the shared tab spacing
- **Path:** `mobile/src/ui/prop-row.tsx` (`TrendRow`), `mobile/src/ui/grid-table.tsx` (`TrendList`), `mobile/src/app/fixture/[id]/index.tsx`
- **Change:** the Custom line list is flat hairline rows built like a prop row (avatar, name and flag, the line under it, a right-hand Hit figure, MiniBars), not a bordered card of its own design. The Custom line page drops the extra top padding and gap, so its stat chips sit under the section chips at the same distance as Match Fancy, Toss and Odd / Even.
- **Callers:** fixture tab Custom line

### 2026-11-26 — Player picture fallback is a helmet, not a silhouette
- **Path:** `site/src/components/app/badges.tsx` (`Silhouette` in `PlayerBadge` / `PlayerPhoto`), `site/src/assets/player-helmet.png`
- **Change:** a player with no photo (or only the source's stock avatar) shows a batter in a helmet, the same head-and-shoulders crop as the source's avatars, instead of the grey circle-and-shoulders SVG. In `PlayerPortrait` / `PlayerAvatar` the team shirt still sits over its bottom third, as for a photo.
- **Callers:** every `PlayerBadge`, `PlayerPhoto`, `PlayerPortrait` and `PlayerAvatar`. The app's own avatar is a separate component and is not changed here.

### 2026-11-26 — App: the helmet picture for a player with no photo
- **Path:** `mobile/src/ui/player-avatar.tsx` (`PlayerAvatar`, `PlayerFace`, `PlayerPortrait`), `mobile/assets/images/player-helmet.png`
- **Change:** the same helmet head-and-shoulders picture as the site's fallback (see the entry above) in the face slot when the player has no photo, under the team shirt as for a photo; it replaces the initials the circle showed. It appears only once the photos file is in, so it never flashes before a photo arrives. `name` is now the circle's accessibility label.
- **Callers:** every `PlayerAvatar`, `PlayerFace`, `PlayerPortrait` in the app

### 2026-11-26 — Line moved mark (`LineMove`) and the match's moves strip
- **Path:** `site/src/components/app/live-spot.tsx` (`LineMove`), `site/src/components/app/line-moves.tsx` (`LineMovesStrip`), `hot-props.tsx` (`PropLineIdentity`), `fancy-lines.tsx`, `home-mix-table.tsx`, `site/src/pages/Fixtures.tsx`, `site/src/pages/DesignSystem.tsx`
- **Change:** when a book moves a pre-match line (fours 16.5 to 17.5) the row carries an amber arrow chip "was 16.5" beside the name, in the slot the In play line badge uses (never both: in-play wins). The match page shows a scrolling strip of one chip per moved market above its tabs. Amber like the session marks; no new `Badge` variant. The match card is not changed.
- **Callers:** Props and Hot props rows, Match Fancy rows (scored and dense), Home mix, the match page

### 2026-11-28 — Centered bottom tabs
- **Path:** `IosTabBar`, mobile `TabBar`, and the Navigation design reference.
- **Change:** Center the destinations in the dock and support horizontal swipes to adjacent tabs.
- **Callers:** Mobile web and its design-host preview, iOS, Android, and the Expo browser preview.

### 2026-11-28 — Collapsing navigation dock
- **Path:** Web `IosTabBar`, app `TabBar`, and the Navigation design reference.
- **Change:** The floating dock collapses to the current tab’s icon on downward scroll. Tap the icon or scroll back up to expand it.
- **Callers:** Product and design-host mobile web chrome, iOS, Android and the Expo web preview.

### 2026-11-28 — Animate the floating dock surface
- **Path:** Web `IosTabBar` styles and app `TabBar`.
- **Change:** The capsule visibly shrinks toward its compact position and grows back as one surface. List clearance stays fixed and reduced motion removes the shape animation.

### 2026-11-28 — Toss delay session badge
- **Path:** `site/packages/engine/live.js` (`sessionLabel`), `site/src/pages/DesignSystem.tsx` (StatusLabel catalogue)
- **Change:** Source "Toss delay" / "Delayed toss" maps to a distinct session badge (before generic Delayed). Catalogue stage shows Toss delay next to Rain delay. No new `StatusLabel` variant — same `tone="session"`.
- **Callers:** FixtureCard / match header session badges on web and app; design-host StatusLabel stage.

### 2026-11-29 — Tip card labels for match markets
- **Path:** `site/src/components/app/tip-card.tsx`, `mobile/src/ui/tip-card.tsx` (`pickLine`)
- **Change:** Match winner and draw picks read "Team to win" and "Draw" (the Back or Lay stake label already shows the side). Match totals read "Match boundaries over 63" and similar instead of the raw market key. No new component or variant.
- **Callers:** Tips feed and tipster pages on web and app.

### 2026-11-29 — Tips page redesign (cards, record strip, day groups)
- **Path:** `site/src/components/app/tip-card.tsx` (`TipCard`, `TipStatus`, `TipsterCard` replaces `TipsterChip`, `summarize`), `site/src/pages/Tips.tsx`, DesignSystem Tips stage
- **Change:** Tips are ringed cards (same surface as FixtureCard): tipster and time, status badge (tick / cross for Won / Lost), the pick as the title with a large odds figure, Result and units once settled. The page opens with Settled / Hit rate / Units tiles (StatTile) for the chosen tipster, then a rail of tipster record cards (W–L, hit %, units). Status pills and Filters stay sticky; the feed is grouped under Today / Yesterday / date headings and runs two columns from md up.
- **Callers:** Tips page on web and app. App twin: `mobile/src/ui/tip-card.tsx` (`TipCard`, `TipStatus`, `TipsterCard`, `TipsRecord`, `summarize`) and `mobile/src/app/(tabs)/tips.tsx` (same record tiles, rail and day groups); the app's tipster chip is gone.
- **Also:** `PnlCurve` + `pnlSeries` (web and app): cumulative units across the settled tips shown, dashed zero line, green up / red down, under the record tiles. New component, added to the catalogue Tips stage.


### 2026-11-30 — Tipster reading note on Tips
- **Path:** `site/packages/engine/tipster-note.js`, web `Tips` page (shared `Note`), app Tips tab.
- **Change:** When a tipster whose wording needs explaining is selected (Enaam: "LAID 2 STAKES" wins 2 stakes, liability 2 × (odds − 1)), Tips shows a short reading note under the tipster row. The text lives once in the engine and both surfaces read it. No new web component: the existing `Note` is reused; the app draws the same note as a rule, a caps title and one line per point.
- **Callers:** Tips page on web and the Tips tab in the app.

### 2026-11-30 — Tip cards: one wording helper, contained text, lighter app list
- **Path:** `site/packages/engine/tip-label.js` (`tipTitle`, `tipPosted`, `tipStake`), web `TipCard`, app `TipCard`, `Tips` page and app tab.
- **Change:** The pick title is built once for web and app and says what a line counts ("PAK A fours under 19.5", "Bangladesh 2nd inns 25 over runs over 77.5"); the tipster's own words show under it in quotes. Titles clamp to two lines and the tipster, match and result rows truncate, so nothing runs out of a phone-width card. The first eight cards rise in with a short stagger (reduced motion: none). Type sizes follow the other cards (pick at body weight 700, odds as a figure). The Source filter (Telegram / X) is gone; the status pills are the only filter.
- **App:** The Tips tab is a FlashList with day headings as rows (cards recycle instead of every card being mounted), `TipCard` is memoised, only the first six rows animate in, and a contract test keeps it that way.
- **Callers:** Tips page on web and app; tipster pages that render `TipCard`.

### 2026-11-30 — App Tips text contrast
- **Path:** `mobile/src/ui/tip-card.tsx`, Tips card and record components.
- **Change:** Main pick text, tipster names, odds, and record numbers use the shared foreground colour on the dark card surface. Existing muted text and win/loss colours retain their assigned roles.
- **Callers:** Mobile Tips feed and tipster record cards.

### 2026-11-30 — Tips add-on entry status
- **Path:** Web and app `TipStatus`, Tips catalogue.
- **Change:** Linked add-on entries use the existing muted badge to say “Added to position.” The original entry shows the combined close.

### 2026-12-01 — Web tipster card width
- **Path:** `site/src/components/app/tip-card.tsx`, `TipsterCard`.
- **Change:** The card is `w-48` (was `w-40`) and the record row never wraps, so "125–135 48%" and the units stay on one line.
- **Callers:** Web Tips rail (All tipsters and each tipster).

### 2026-12-01 — Web tipster rail selected ring
- **Path:** `site/src/pages/Tips.tsx`, tipster `ScrollRow`.
- **Change:** The rail has 4px vertical padding (offset by a negative margin) so the selected card's ring is no longer clipped top and bottom by the scroll container.
- **Callers:** Web Tips rail.

### 2026-12-01 — Note on a card
- **Path:** `site/src/components/app/note.tsx`, `mobile/src/ui/data-table.tsx` (`Note`).
- **Change:** The reading note is a card (card surface, hairline ring, rounded) with a sentence-case title beside the info mark and dotted points, replacing the left rule and all-caps condensed title.
- **Callers:** Tips tipster note (web and app), `/design-system` catalogue.

### 2026-12-01 — Web Tips page on the shared figures
- **Path:** `site/src/components/app/page.tsx` (`StatStrip`), `tip-card.tsx` (`PnlCard`, `TipsterCard`), `tournament-stats.tsx` (`Facts`), `note.tsx`, `site/src/pages/Tips.tsx`.
- **Change:** New shared `StatStrip` (one card, divided columns, small-caps key over a condensed figure) replaces the three `StatTile`s on Tips (Settled, W–L, Hit rate, Units) and is also what the League season facts render. The P&L panel is a card with a small-caps title and the total in the same condensed figure. Tipster cards use the condensed figure for the record and units. `Note` uses native list markers for several points.
- **Callers:** Web Tips, League season facts, any `Note`.

### 2026-12-01 — Web Tips head: tipster chips + record hero
- **Path:** `site/src/components/app/tip-card.tsx` (`TipsHero`, `TipsterLabel`; `TipsterCard` and `PnlCard` removed), `site/src/pages/Tips.tsx`, `site/src/pages/DesignSystem.tsx`.
- **Change:** The tipster cards are now `PillGroup` chips (face + name) at the top, and one `TipsHero` card shows the chosen record: units as the big figure, the curve, then Settled / W–L / Hit rate. This replaces the stat strip, the separate P&L card and the rail cards, which repeated the same numbers. The app's Tips screen keeps its own layout.
- **Callers:** Web Tips; `/design-system` Tips section.

### 2026-12-01 — Tips record card month filter
- **Path:** `site/src/components/app/tip-card.tsx` (`TipsHero` takes `periods`, `period`, `onPeriod`), `site/src/pages/Tips.tsx`, `site/src/lib/tips-feed.ts`, `site/api/tips.js`.
- **Change:** The record card starts with `PillGroup` chips: All time and one per month since the first settled tip (shown when the record spans more than one month). A month narrows the record, the curve and the feed below (URL `?p=2026-11`); the feed API takes `from` / `to` and returns `first`.
- **Callers:** Web Tips.

### 2026-12-01 — Tips record card motion
- **Path:** `site/src/components/app/tip-card.tsx` (`TipsHero`, `PnlCurve`).
- **Change:** The record card rises in once; its figures count to the new value when the tipster or month changes (the shared `AnimatedNumber`); the units curve draws in (0.7 s) and redraws on a change. All of it is instant under reduced motion.
- **Callers:** Web Tips; the `/design-system` PnlCurve preview.

### 2026-12-01 — Web tip card (compact, result strip)
- **Path:** `site/src/components/app/tip-card.tsx` (`TipCard`), `site/src/pages/Tips.tsx`, `site/src/pages/DesignSystem.tsx`.
- **Change:** The tip card puts the pick first with the odds as a large condensed figure, then the tipster's own words, then time · tipster · Back/Lay Nu · match. A settled tip gets a green or red strip along the bottom (Won / Lost and the units) and shows the result under the odds; an open, push or void tip shows its status badge under the odds. The header row with the status badge and the separate result footer are gone. The feed is two columns from `md`. The app's tip card is unchanged.
- **Callers:** Web Tips feed; `/design-system` Tips section.

### 2026-12-01 — Badge `hit` variant; tip status badges standardised
- **Path:** `site/src/components/ui/badge.tsx`, `site/src/components/app/tip-card.tsx` (`TipStatus`), `site/src/pages/Simple.tsx`, `site/src/pages/DesignSystem.tsx`.
- **Change:** `Badge` gains `hit` (the green wash that was written inline as `bg-primary/15 text-primary`). Tip status uses only the shared variants at the one badge size: Open = `outline`, Won = `hit`, Lost = `miss`, Push / Void / Text only = `secondary`; the custom border, gap and text colour overrides are gone. The Simple page badge uses `hit`.
- **Callers:** Web Tips, Simple, `/design-system`.

### 2026-12-01 — Badge `pending` variant
- **Path:** `site/src/components/ui/badge.tsx`, `site/src/components/app/tip-card.tsx` (`TipStatus`), `site/src/pages/DesignSystem.tsx`.
- **Change:** `Badge` gains `pending` (amber wash) for a state not decided yet. A tip's Open badge uses it, so Open / Won / Lost are all the same washed pill (amber / green / red) instead of an outlined pill beside washed ones.
- **Callers:** Web Tips, `/design-system` Badge.

### 2026-12-01 — Tip card status strip for every status
- **Path:** `site/src/components/app/tip-card.tsx` (`TipCard`).
- **Change:** Every tip carries its status in the strip along the bottom of the card (Open amber, Won green, Lost red, Push / Void neutral), the same design as settled tips. The badge under the odds is gone, so the right column is the odds and the result number only. Text-only tips have no strip.
- **Callers:** Web Tips feed.

### 2026-12-01 — Tip card as a bet slip
- **Path:** `site/src/components/app/tip-card.tsx` (`TipCard`), `site/src/pages/DesignSystem.tsx`.
- **Change:** The tip card is a bet slip: tipster and time at the top, the pick with the tipster's own words, a dashed tear line with a notch at each edge, then Stake / Odds / Result as condensed figures, and a dashed-topped status strip at the foot (Open amber, Won / Lost green / red with the units, Push / Void neutral). Text-only tips have no slip lines or strip. The app's tip card is unchanged.
- **Callers:** Web Tips feed; `/design-system` Tips section.

### 2026-12-01 — Tip slip type and spacing
- **Path:** `site/src/components/app/tip-card.tsx` (`TipCard`).
- **Change:** Calmer type on the slip: the pick is `text-callout`, the Stake / Odds / Result figures `text-body` condensed (were `text-metric`), the status label `text-footnote` with the units at `text-callout`. Spacing is on the token steps: `inset` around the header and pick, `snug` between the slip lines and above and below the status text.
- **Callers:** Web Tips feed.

### 2026-12-01 — Tip slip: Type line
- **Path:** `site/src/components/app/tip-card.tsx` (`TipCard`).
- **Change:** Back / Lay is its own slip line (Type), so Stake shows only the units ("1u"). The slip lines are Type / Stake / Odds / Result.
- **Callers:** Web Tips feed.

### 2026-12-01 — Tips curve follows the record, not the status
- **Path:** `site/src/components/app/tip-card.tsx` (`PnlCurve`), `site/src/pages/Tips.tsx`, `site/api/tips.js`.
- **Change:** The units curve comes from the feed's `curve` (the last 100 settled tips of the chosen tipster and month, whatever status the list shows), so picking Open / Won / Lost no longer reshapes or empties it. The draw-in is a clip reveal, not a dash `pathLength`, which left a gap in the line.
- **Callers:** Web Tips; the `/design-system` PnlCurve preview.

### 2026-12-01 — Tips filters: parent pills and sub chips
- **Path:** `site/src/pages/Tips.tsx`.
- **Change:** The tipster row is the parent filter, a default `PillGroup` (filled primary when selected, as the day pills on Fancy and Props). The month chips in the record card and the status chips stay `PillGroup chips`, the second level. Before, all three rows were the same outlined chip.
- **Callers:** Web Tips.

### 2026-12-01 — MatchScoreboard: split header
- **Path:** `site/src/components/app/match-scoreboard.tsx`, `site/src/pages/Fixtures.tsx`, `site/src/pages/DesignSystem.tsx`.
- **Change:** The fixture header is two full-bleed halves (crest cropped off the outer edge; abbr, large score and overs on the inner side), with series · format and the status pill on a top row. The batting side's half is lighter and its overs line carries a dot (`BoardSide.batting`, from the live batters). Before: crest · score · centre pill · crest · score on one row.
- **Callers:** Web fixture page; the `/design-system` MatchScoreboard preview. App `match-header.tsx` still has the old layout (twin pending).

### 2026-12-01 — App Tips tab on the new design
- **Path:** `mobile/src/ui/tip-card.tsx` (`TipCard`, `TipsHero`, `TipsterPills`, `PnlCurve`; `TipsterCard`, `TipsRecord`, `TipStatus` removed), `mobile/src/ui/chips.tsx` (`Chips sub`), `mobile/src/ui/data-table.tsx` (`Note`), `mobile/src/app/(tabs)/tips.tsx`, `mobile/src/lib/queries.ts`, `site/packages/engine/tips-period.js` (shared month helpers).
- **Change:** The app follows the web: parent filled pills for tipsters (face and name), a record card (month sub chips, units as the one big figure, curve, Settled / W–L / Hit rate), the status sub chips, and each tip as a bet slip (Type / Stake / Odds / Result, dashed tear line with notches, status strip). `Chips` gains `sub`, the second-level outlined chip (the web `PillGroup chips`). The head stays while a filter loads or matches nothing. Native: haptic on selection, touch targets topped up to 44 pt / 48 dp through `hitSlop`, one spoken label per slip, flat memoised rows in the recycling list, no per-row animation on the slip itself.
- **Callers:** App Tips tab.

### 2026-12-01 — Team colours for the fixture header
- **Path:** `site/src/lib/team-colors.ts` (+ test), `site/src/components/app/match-scoreboard.tsx`, `site/src/components/app/live-board.tsx`, `site/src/components/app/cricket-icons.tsx`, `site/src/pages/Fixtures.tsx`.
- **Change:** Each side's half takes its team colour (countries, IPL / BBL / PSL / CPL / SA20 / LPL / BPL / Hundred / counties / states; the rest a stable hash of the name). Two close colours never meet in one header (the second takes its alternate). Bat / ball marks replace the dots; the live strip puts the batters under the batting half and the bowler under the bowling half, with Batting / Bowling headers.
- **Callers:** Web fixture page; the `/design-system` MatchScoreboard preview.

### 2026-12-01 — Fixture sections: parent pills
- **Path:** `site/src/pages/Fixtures.tsx`.
- **Change:** The Props / Match Fancy / Ground / Form / Toss row is the default `PillGroup` (filled primary when selected, as Tips tipsters and the day pills), not the underline `sub` tabs. The fixture header also drops the bookmaker-live icon.
- **Callers:** Web fixture page.

### 2026-12-01 — DateStrip: flat week-tracker day filter
- **Path:** `site/src/components/app/date-strip.tsx` (new), `site/src/lib/hot-lines.ts` (`hotDayCells`), `site/src/components/app/hot-props.tsx`, `site/src/pages/Lists.tsx`, `site/src/pages/DesignSystem.tsx`.
- **Change:** The Today / Tomorrow / Thu 3 Dec day pills on Player props and Fancy are a flat row: weekday over a two-digit date, no cards. Selected = bold label, primary pill behind the number and an underline on the row's hairline (sliding thumb, same ToggleGroup as PillGroup). The day keys and the active-filter labels are unchanged.
- **Callers:** Web Props, Fancy; the `/design-system` DateStrip preview. App day chips still the old pills (twin pending).
- **Also:** `DateStripSkeleton` (same height as the strip, edge to edge) shows while the rows load, so the strip no longer pops in; the rows fade and rise in when the day changes (instant under reduced motion); cells press in (scale / opacity) and colour-fade. Props, Fancy.
- **Alignment (follow-up):** the seven cells sit between the page gutters (same left/right edges as the chips and rows below) while the hairline runs edge to edge; the strip starts at the header hairline (`flush`) and the gap to the chips is the normal page gap; the selected underline sits on the hairline (it was clipped before).

### 2026-12-01 — StatusLabel: one status-mark recipe
- **Path:** `site/src/components/app/status-label.tsx` (+ test), `mobile/src/ui/status-label.tsx`; call sites `live-spot.tsx` (`InPlayBadge`), `fancy-lines.tsx`, `home-mix-table.tsx`, `grid.tsx`, `result.tsx`, `hot-props.tsx`, `next-match.tsx`, `tip-card.tsx`; app `live-bits.tsx`, `tick.tsx`, `fancy-row.tsx`, `grid-table.tsx`, `prop-row.tsx`, `next-match.tsx`; `/design-system` StatusLabel matrix.
- **Change:** One component with tones (live, inPlay, session, pending, void, hit, miss, muted) and surfaces (plain, pill, soft, outline, dot). The hand-written VOID spans, the Not in XI captions / outline Badges, `InPlayBadge` (was a `Badge` variant) and the tip status marks now use it. Marks in the soft / outline surfaces draw in the family's small caps ("IN PLAY LINE", "NOT IN XI") like LIVE and VOID.
- **Callers:** Web fixture, props, fancy, player, tips; the app's prop, fancy, grid, next-match rows.
- **Follow-up:** the soft and outline surfaces drop their background and border container — row badges are coloured caption text only (colour carries the meaning); only the scoreboard `pill` keeps a fill.

### 2026-12-01 — Parent → child filter spacing
- **Path:** `site/src/pages/Fixtures.tsx`, `site/src/components/app/hot-props.tsx`.
- **Change:** A child chip row under a parent pill row sits 18px below it everywhere (was 28px): the fixture section body and the Props prop-type chips pull up by one `snug` (the chip band's own top padding). Pill rows under pill rows stay at the page gap (16px). Tips keeps its card padding (the period chips live inside the record card).
- **Callers:** Web fixture page (all tabs), Player props.
- **Void is grey:** the `void` tone is grey (not amber) and a void cell in the player game grids (web `grid.tsx`, app `grid-table.tsx`) gets a light grey wash, so the column reads as "did not play". LIVE / In play line carry a pulsing on-air dot on every surface, and a long label truncates with an ellipsis instead of overflowing its slot.
- **No pill:** the `pill` surface is gone — the scoreboard LIVE / session / Final marks are `soft` (coloured caption, on-air dot for live), so no status mark draws a container anywhere (web + app).

### 2026-12-01 — Fixture header: info row inside the scorecard card
- **Path:** `site/src/components/app/match-scoreboard.tsx` (`MatchInfoRow`, new), `site/src/pages/Fixtures.tsx`, `site/src/pages/DesignSystem.tsx`.
- **Change:** The series · format and LIVE / status row no longer floats on the page background above the colour band. The band is flush at the top; `MatchInfoRow` is the first row of the card under the live strip, above the "Full scorecard" bar (one `bg-card` block, hairline between). `MatchScoreboard` lost its `badge` / `series` / `meta` props.
- **Callers:** Web fixture page; the `/design-system` MatchScoreboard preview. App `match-header.tsx` still has the old layout (twin pending).

### 2026-12-01 — Ball chips: colour by what happened
- **Path:** `site/packages/engine/live.js` (`ballKind`, `legalBalls`, new), `site/src/components/app/live-board.tsx` (`Ball`), `mobile/src/ui/live-board.tsx`, `/design-system` Ball chips.
- **Change:** One engine classifier decides every chip. Dot = hollow "•"; 1 / 2 / 3 / 5 neutral; four = green tint; six = solid green; wicket (also "1W", "NB+W") = solid red; wide and no-ball (also "5WD", "5NB") = amber tint; bye / leg bye = muted; penalty runs = amber outline; retired / dead ball = grey outline. Wides, no-balls and penalty runs do not use a ball of the over (the "next ball" slot counts `legalBalls`). Each chip has a spoken name (dot ball, four, no ball and 4 runs …). Before: four, five and six were all white, wide / no-ball / bye shared one grey, and a wicket was a pale red.
- **Callers:** Web live strip and the ball-by-ball tape; the app's live strip.

### 2026-12-01 — Full scorecard: phone-first, edge to edge
- **Path:** `site/src/components/app/live-board.tsx` (`ScorecardBody`, `ScorecardAccordion`, `Who` `plain`), `site/src/components/app/cricket-icons.tsx`, `site/src/components/app/scorecard-card.test.tsx`.
- **Change:** The expanded card is no longer a 6-column table in a bordered box that ran off the right edge (strike rate was clipped). Innings tabs (several innings) → a team-colour band (crest · team · score · overs · run rate) → **Batting** as two-line rows (name and R (B) over the dismissal and 4s · 6s · SR; the not-out batter carries the bat mark and the primary colour; 50+ turns primary; no underlined names) → extras and total → **Fall of wickets** as a scrolling row → **Yet to bat** → **Bowling** as a table (O · M · R · W · Econ; wickets in primary). All edge to edge with hairlines. `BatIcon` / `BallIcon` are now readable by screen readers when they carry an aria-label.
- **Callers:** Web fixture card and `/fixture/:id/scorecard`. The native port is described below.
- **Standardised (follow-up):** the card is built from the shared pieces — Batting rows are the standard `Item` list row (player avatar · name and dismissal · R (B) over 4s · 6s · SR, hairline inset from the avatar, as player search), Bowling is `DataTable` with an avatar in the first cell, sections use the game log's `h3`, fall of wickets is a `ScrollRow`. New `PlayerFace` (avatar, helmet silhouette for an unknown name). The "So far this match. Not used for settlement." footnote is gone.
- **Aligned columns (follow-up):** Batting is a `DataTable` like Bowling (Batter · R · B · 4s · 6s · SR, extras and total as rows of the same table), so every figure sits under its header, row after row; both tables share one edge-to-edge cell rule. The standard `Item` row is for lists without number columns.
- **Short forms (follow-up):** every scorecard row is one line: players as initial + surname ("N Shanto"), dismissals by surname ("c Brevis b Ngidi", "lbw b Jansen", "run out (Stubbs)") — `shortName` / `shortDismissal` in `site/src/lib/scorecard-names.ts`, full text in the tooltip; the name column truncates instead of wrapping.
- **Fall of wickets (follow-up):** the sideways-scrolling chips are the same aligned `DataTable` as Batting and Bowling: avatar + short name of the batter out · Wkt · Score · Ov · Ptn (the stand that ended with that wicket, from the previous score). Every section of the card is now one of the shared pieces.
- **Fall of wickets as cards (follow-up):** a horizontally scrolling row of small cards (`ScrollRow`, snap): "Wkt 1 · 0.2 ov", the score as "8/1", the batter out (avatar + short name) and "Stand 8" (the partnership that ended with that wicket). Replaces the table from the previous step; Batting and Bowling stay aligned `DataTable`s.
- **Tighter (follow-up):** section headings sit closer (10px above, 6px below, was 16 / 10), table rows are 43px (was 53: 4px cell padding, 32px avatar, 13px names), the wicket cards use a smaller gap, and the card's bottom padding is smaller. Seven batters fit one phone screen.
- **Fall of wickets cards, redone (follow-up):** the first card hung on the screen edge because the scroll snap ignored the row's inset (`scroll-pl-gutter` + end padding fix it: it starts at the page inset and the next card runs off the screen, so it reads as scrollable). The card is a small player card: avatar · short name · how he got out ("lbw b Jansen", from his batting line), then a hairline and the score ("8/1") with the over and "Stand 8" on the right.
- **Fall of wickets, third design (follow-up):** a track of the innings with a red marker where each wicket fell (position = balls / the innings length: T20 120, ODI 300, T10 60, Hundred 100, O60 360, else the overs so far; grey fill = how far the innings has got), then slim one-line rows in the shared `DataTable`: numbered red wicket circle · short name · Score · Over · Stand. No cards, no avatars.
- **Source fix:** `fixFall` (`site/packages/engine/live.js`) puts a crossed fall of wicket back (the source wrote a run-out as 280 runs at ball 223 in a 223/6 after 280 balls): runs cannot pass the innings total nor balls the balls bowled. Applies when the live API is next deployed.


### 2026-12-01 — Native fixture scoreboard and scorecard
- **Path:** `mobile/src/ui/match-header.tsx`, `mobile/src/ui/live-board.tsx`, `mobile/src/ui/cricket-icons.tsx`, `mobile/src/app/fixture/[id]/index.tsx`.
- **Change:** The fixture uses the split team-colour header, bat and ball marks, run rate, and one match status in the info row below the live strip. The venue shares the pre-match details row with the start time and countdown. The strip aligns batters and the bowler under their teams and uses shared ball outcomes for colour and accessible labels. The expanded scorecard has innings controls, player avatars, short names, aligned batting and bowling columns, and the fall-of-wickets track and rows.
- **Callers:** Native fixture and its expanded scorecard.

### 2026-12-01 — Native date strip
- **Path:** `mobile/src/ui/date-strip.tsx`, Props and Fancy tab headers.
- **Change:** Both tabs use the web calendar labels with a flat weekday and date row, a selected date pill and underline, scrollable touch targets, and native selection haptics.
- **Callers:** App Props and Match Fancy tabs.

### 2026-12-01 — Native scorecard loading feedback
- **Path:** `mobile/src/ui/live-board.tsx`.
- **Change:** The expanded scorecard reuses the app's loading skeleton while its tables render. The scorecard uses one cached player lookup for the name, portrait, and fall-of-wickets link.
- **Callers:** Live and finished fixture scorecards in the app.

### 2026-12-01 · LiveBoard desktop player photos

The desktop fixture strip shows the shared player avatar in the team kit (`PlayerAvatar`, 64 px, name above score; the two batters side by side) beside the active batters and current bowler. The MatchScoreboard catalogue renders the same strip. Compact web layouts and the native scorecard retain their existing density.

The strip's portraits (`PlayerPortrait`) have no circle or background and stand on the strip's bottom edge; the current over's balls sit to the bowler's right. The expanded scorecard's batting and bowling rows use the round `PlayerAvatar` in the team kit.

### 2026-12-01 · Tip card: lay titles, exits as their own entry

`TipCard` (web and app, one wording in `engine/tip-label.js`): a lay is titled by what it bets on ("SA A to lose", not "SA A to win"; "No draw" for a draw lay). An exit or green-up the tipster posts is its own slip in the feed, same card, no new variant: title "Exit · <the pick it closed>" (or "Green-up · …"), Type "Exit", the closed size and the exit price, the tipster's own words, and a "Closed the position" strip with the units it locked in. The pick it closed keeps its Won / Lost result and adds how it was closed in the strip ("Lost · exited at 1.37"). Exit entries have status `exit`: they are never counted in the record or the units curve (the closed pick already carries the result). Shown when no status filter is on.

### 2026-12-06 · Match odds graph: side switch

`MarketPanel`'s match-odds graph gets the existing `PillGroup` chips (side A, side B, Both) above `MoveChart`, which is now drawn like the Tips units curve (`PnlCurve`: no axes, dashed range lines, left-to-right reveal, figures as text): a side shows its back and lay, Both shows the two sides' back. No new component or variant; a footnote says the other side is worked out from the favourite's pair.

### 2026-12-06 · Team page: Squad

A team opens on its squad, as the reference app does when you tap a team, instead of the player-grid table: All / Bat / Bowl / AR chips with counts, then the team's regulars of the format (its last ten fixtures, most appearances first) with the role from the profiles table. One definition for both: `engine/squad.js` (`squadPlayers`, `squadRows`, `squadCounts`, `filterSquad`, tested in `site/tests/squad.test.mjs`); the site's `Squad` (`components/app/squad.tsx`) and the app's `SquadList` (`ui/squad-list.tsx`) are twins. The format chips list only the formats the team has played and are left out when there is one; the section tabs come before them on both platforms, the hero's sub line says "Men's cricket · N matches", and on the app the bar's title fades in once the hero has scrolled away (`useHeaderTitleFx`, shared with the player page) so the name is never doubled. The grid's own table (`GridTable`) is unchanged where it is still used (fixture, trends).

### 2026-12-06 · Player props row fixes (app)

`PropRow` shows "Perf pts" for the long "Player performance" stat so the result mark stays on the price line (`rowStatLabel`, `lib/stat-label.ts`). The scored rows are de-duplicated by line identity (`dedupeRows`, `lib/dedupe-rows.ts`): a repeated line shared a list key and left a blank cell under the first row. `GridTable` columns now stretch to the card when a team has few fixtures.

### 2026-12-06 · Match odds graph: back only

The match-odds graph shows back odds only (side A, side B or Both), the current back as one big figure above a single side, a legend only where two lines need telling apart. The lay lines, the range / time row and the footnote are gone. `MoveChart` shows its legend only for two or more series.

### 2026-12-06 · Active-tab lens and glass segmented thumb (app)

`TabBar` gets a sliding capsule behind the chosen tab (spring `settle`; clear system glass on iOS 26, a primary tint at 14% elsewhere). The `Segmented` thumb is system glass on iOS 26 and the solid thumb elsewhere. No layout change.

### 2026-12-06 · Live strip (app)

`LiveStrip` sits above the dock on every tab while a scheduled match is in play: both scores, `+N` for other live matches, a tap opens the match. Model `liveStrip()` (tested) picks the first live match the schedule lists. Glass on iOS 26, `card` surface elsewhere.
### 2026-12-06 · Match odds graph: Tips card shape and touch reading

`MoveChart` is now the Tips units card (`TipsHero` / `PnlCurve` shape): rounded `ring-hairline` card, caption, the figure big above a full-width curve, and for two lines the Tips stat row (label caps over a metric figure). Touch or hover reads any moment (cursor, a dot on each line, the figures and the time of that moment; the latest when not touching). The side switch and the session / run line picker are `PillGroup` chips inside the card. The section headings and the favourite-changed note are gone.

### 2026-12-06 · Line wheel and PickerSheet (app)

`LineStepper` takes `onSet`: a tap on the line opens `PickerSheet` (title, round close, content, one full-width action; same panel and drag-to-close as `FilterSheet`) with a snapping `Wheel` of lines (`lineOptions`, tested; market step 0.5 or 5). Wheel shape after the rnui catalogue's picker wheel (Enzo Manuel Mangano); built without Skia.

### 2026-12-06 · Bottom sheet lock (app)

`Sheet` now wears the `card` surface with continuous top corners, a hairline ring and a visible grabber; new `SheetHead` (centred title, round close) is the one head for `FilterSheet`, `PickerSheet` and the screener's full-screen sheet. Shape after the rnui catalogue's scrollable bottom sheet (Enzo Manuel Mangano).

### 2026-12-06 · Sheet chips, no Filters sheet on Props (app)

`ChoiceChip` off-state is `secondary` (it vanished on the sheet's `card` surface) with one minimum width and padding; `ChoiceRow` takes a `style`. The app's Player props tab drops the Filters button, the active-filter row and the full-screen Filters sheet (`ui/screener-filters.tsx` removed): day strip, match chips and prop-type chips narrow the list, and a player or fixture page carries the detail. The site keeps its `ScreenerFilters`.
### 2026-12-06 · Player props for live batting markets

- **Components:** Web PropLines, the mobile PropRow, and the row density catalogue.
- **Change:** Fixture Props uses its existing row layout for live Balls Faced, Boundaries and Caught quotes and for saved player lines. Player identity supplies the portrait and team flag. The same layout shows quoted decimal prices when history is unavailable.

### 2026-12-06 · Filter spacing and nesting (app)

`FilterSheet` sections sit in one body with an even `stack` gap (was tight, uneven against the head and footer). `Accordion` takes `nested`: indented under a hairline rule with a callout title and a 44 pt head, used for the player page's filter groups inside the Filters accordion.

### 2026-12-06 · Stacked sheets (app)

A `Sheet` opened from inside another sheet (the line wheel over the Custom line filters) now tells the sheet under it to recede: it scales to 94% from its top edge and dims to 55%, so a strip stays visible above the new sheet, and the new sheet wears no scrim of its own (no doubled dim). Closing it brings the lower sheet back. Done once in `ui/sheet.tsx` through a context that crosses the native Modal; no caller changes.

### 2026-12-06 · Bottom sheet and stacking follow the author's code (app)

`Sheet` now runs the "Scrollable bottom sheet" mechanics of Enzo Manuel Mangano (github.com/enzomanuelmangano/demos): own spring open and close, fading backdrop and content, a drag that only goes down, 75 pt grabber. Stacking follows his "Stacked bottom sheet": the sheet under steps back 5% on a spring and lifts to leave a 35 pt strip above the new sheet; the new sheet has no extra scrim. The `full` option (Props filters, removed) is gone. Both are credited in `ui/sheet.tsx`.
### 2026-12-06 · Tab quick actions (app)

Long-press a bottom tab for quick actions (`TabPopover`, model `lib/quick-actions.ts`, tested): Fixtures jumps to In play / Pre-match, Player props to Today; other tabs have none. The panel motion (fade, settle from 0.97, tap-away layer) is adapted from Ritesh's Motion Bottom Tabs Popovers (rit3zh/expo-motion-tabs); no blur, no card morph, `spring.settle` from the tokens.
### 2026-12-06 · Page header title motion (app)

The bar title on player and team pages now rises, scales (0.9 → 1) and fades in with scroll offset instead of a plain fade; the subtitle trails it (0.75 → 1). Pure math in `ui/header-title-motion.ts` (tested); hooks `useHeaderTitleFx` / `useHeaderSubFx`. Adapted from Arunabh Verma's expo-header-animation (title/subtitle scale numbers); the scrim, collapse and page structure are unchanged.
### 2026-12-06 · Header search grows into a field (app)

The round search button in `AppHeader` grows leftwards into a field with a Cancel label; the title and action fade, the keyboard opens, one `withTiming` progress drives it (`ui/header-search.tsx`, geometry tested in `search-expand.ts`). Submitting opens the existing Search screen with the text (`/search?q=`); results are unchanged. Animation shape after the rnui catalogue's iOS Search Bar (Konstantinos Efkarpidis, MIT).
### 2026-12-06 · App: match odds, session and run-line graphs

- **Components:** app `MarketPanel` (`mobile/src/ui/market-panel.tsx`): the odds strip, the match-odds step graph (side switch) and the session / run-line graph (line chips).
- **Change:** The fixture page in the app now shows the same logged prices as the site's market panel, drawn natively (SVG step lines, a finger scrubs any moment with a haptic tick, a reveal on the UI thread). Data and series logic are shared with the site (`market-series.js`); the drawing is the app's own.

### 2026-12-06 · App: central toast

- **Components:** app `Toast` (`mobile/src/ui/toast.tsx`, `ToastProvider` + `toast()`), queue logic in `mobile/src/lib/toast-queue.ts`.
- **Change:** The app has one toast: a solid card above the tab bar, newest in front with older ones scaled behind it, swipe sideways to dismiss, auto-dismiss after 2.5 s, the same message shown once rather than stacked. Adapted from Enzo Manuel Mangano's Toast (credited in the file). First use: saving or removing a prop line shows "Saved" / "Removed". Native-exclusive; the site keeps its own feedback.
### 2026-12-06 · App: swipe a prop row to save

- **Components:** app `PropRow` with the new `SwipeSave` wrapper (`mobile/src/ui/swipe-save-row.tsx`, thresholds in `swipe-save.ts`).
- **Change:** Swiping a priced prop row left reveals a Save action; letting go past 55% of its width adds the line to the watchlist (same table and key as the player page star, through `addSaved`), ticks, and snaps back. Logged out it opens sign-in. Row taps and list scrolling are unchanged; Yes/No rows and Not in XI rows do not swipe. Adapted from Hewad Mubariz's "Swipeable Rows" (rnui.dev) with a credit comment.

### 2026-12-06 · App: holographic tilt on the featured live card

- **Components:** app `FixtureCard` (new opt-in `holo` prop) with the new `HoloTilt` wrapper (`mobile/src/ui/holo-tilt-card.tsx`, maths in `holo-tilt.ts`).
- **Change:** On the Fixtures In play tab the first live card can be held (about 0.2 s) and dragged: it leans a few degrees toward the finger and a soft diagonal sheen slides across it, then both spring back on release. The long-press gate keeps the rail's horizontal swipe, the page scroll and the tap that opens the match as they were; the release of a hold does not open the match. Other cards are unchanged. Skipped when reduced motion is on. Adapted from Enzo Manuel Mangano's "Threads Holo Ticket" (credit comment in the file), with a gradient band instead of Skia and no device sensors. Native-exclusive.
### 2026-12-06 · App: drag-to-adjust line strip

- **Components:** app `LineWheel` (`mobile/src/ui/line-strip.tsx`, maths in `line-wheel.ts`), mounted inside `LineStepper` whenever it has `onSet`.
- **Change:** Under the line stepper capsule a ticked strip can be dragged or flung to nudge the line; it snaps to the real lines (same list as the tap-to-pick wheel), ticks at each, and follows the minus / plus buttons. Adapted from Maxim Kachurin's "Adjustment Wheel" (credit comment in the file). Native-exclusive; the site keeps its buttons.
### 2026-12-06 · App: Saved lines as a Wallet-style card stack

- **Components:** app `WalletStack` (`mobile/src/ui/wallet-stack.tsx`), layout maths in `mobile/src/ui/wallet-layout.ts` (tested); new page `mobile/src/app/saved.tsx`, opened from a star button in the Player props header.
- **Change:** The app now has a Saved lines page: the watchlist's priced lines pile up as overlapping cards with the player, format and stat showing on each strip. Tap a card and it slides to the top and opens to Open player / Remove, the cards above fade behind it and the ones below drop away; tap it again or drag it down to put it back. Empty and logged-out states use `EmptyState`; one card shows whole. Adapted from Maxim Kachurin's Apple Wallet screen (react-native-production-lab, rnui.dev; no licence file, used on the owner's decision, credit comment in the file): the choreography is his, the shared component, tokens, `spring.settle` and Android-first styling are ours. Native-exclusive; the site keeps its Saved list.
### 2026-12-06 · Live fancy rows without a score: one title style, no empty placeholders

- **Components:** web `CompactFancyItem` / `LiveMarketRow`, app `OverviewRow` / `LiveMarketRow`.
- **Change:** A live market that cannot be scored reads like the scored rows ("AND · Over 2 · Odd / Even", the book's capitals and the side's repeated name dropped), shows no empty "Edge –" or dashed chart, and lists a pick's prices in a fixed order (Odd before Even, else shortest first, three at most then "+N").
### 2026-12-06 · App: fluid fixture rail

- **Components:** app `FluidItem` / `useFluidScroll` (`mobile/src/ui/fluid-rail.tsx`), maths in `mobile/src/ui/fluid-carousel.ts` (tested); mounted on the Fixtures tab rail (`app/(tabs)/index.tsx`).
- **Change:** Scrolling the card rail now eases the neighbours of the focused card (smaller, fainter, drifting slightly toward it) from the scroll position on the UI thread. The card, the holo tilt, the snap and the ordering are unchanged. Adapted from William Candillon's "Fluid" carousel (MIT, credit comment in the file). Native-exclusive.

### 2026-12-06 · App: animated toolbar on the player header

- **Components:** app `AnimatedToolbar` (`mobile/src/ui/animated-toolbar.tsx`, maths in `toolbar-slots.ts`, tested); `RoundButton` gains an optional `haptic` flag; `star.tsx` exports `Star` and `useSaveToggle` (the logic `StarButton` already had).
- **Change:** The player page's two header actions, save and share, are now one toolbar. Taps are unchanged. Hold about 0.2 s and slide along it: the button under the finger grows leftwards into a labelled pill, ticks as the finger changes button, and lifting the finger on it runs its action. No new actions; the header title motion is untouched. Skipped when reduced motion is on. Adapted from Aashu Dubey's "Animated Toolbar" (`Aashu-Dubey/react-native-animation-samples`, MIT; credit comment in the file): the hold-and-scrub opening, 1.2 / 0.8 scales and title fade are his; the row layout, shared `RoundButton`, tokens and springs are ours. Native-exclusive.

### 2026-12-06 · App: LIVE dot with staggered rings (Online Pulse)

- **Components:** app `LiveDot` moved from `ui/motion` to `mobile/src/ui/live-pulse.tsx`, ring schedule in `mobile/src/ui/live-pulse-rings.ts` (tested); used by `StatusLabel` (fixture card, match header) and the live strip.
- **Change:** The red LIVE dot now sends out two rings, one step behind each other, that spread and fade, instead of a single halo. Same meaning, same place. Adapted from Solarin Johnson's "Online Pulse" (rnui.dev; repository has no licence file, used on the owner's decision, credit comment in the file): the staggered-ring motion is his; Reanimated CSS animations on the UI thread, flat rings (no gradient or shadow), our tokens and Android-first cost are ours. Still dot-only with reduce motion on. No web change.
### 2026-12-06 · App: tick-ring hit rates

- **Components:** app `ProgressRing` / `RateRing` (`mobile/src/ui/progress-ring.tsx`, maths in `ring-math.ts`, tested), used by `WindowPills`.
- **Change:** The L5 / L10 / L20 / ALL cells on the player page show each hit rate as a ring of ticks that light up clockwise, with the percentage counting up inside, instead of a bare number. Same numbers, same bands and colours (green from 60%, amber from 40%, red below); `rateBand` is now the one place those thresholds live for the cells. Adapted from Hewad Mubariz's "Circular Progress Bar" (credit comment in the file; no licence upstream, credited): the tick ring is his, one animated path, tokens, timing and reduced motion are ours. The existing `Gauge` / `OutcomeDonut` already cover arcs and splits, so they stay. Native-exclusive; the site keeps its number.

### 2026-12-06 · App: shimmering caption for working states

- **Components:** app `ShimmerText` (`mobile/src/ui/shimmer-text.tsx`, maths in `shimmer-band.ts`, tested); `Working` gets a `caption` prop (`mobile/src/ui/motion.tsx`).
- **Change:** The long waits that say what is happening (Props "Scoring the day's lines…" / "Scoring more lines…", Home hot lines, the fixture's scoring and "Reading the players' games…", Fancy "Scoring the fancy lines…") now show that label above the skeleton with light sweeping across the letters. UI-thread transform only (no shader, no mask, no blur); a plain muted caption with reduce motion on. `Skeleton` and the page skeletons are unchanged. Adapted from Blazej Kustra's "AI Shimmer" (credit comment in the file).
- **Callers:** `Working caption` in `app/(tabs)/props`, `app/(tabs)/fancy`, `app/fixture/[id]/index`, `ui/hot-home`. Web has no twin.
### 2026-12-06 · App: expandable action button on Saved lines

- **Components:** app `ExpandableFab` (`mobile/src/ui/expandable-fab.tsx`, sizing in `expandable-fab-layout.ts`, tested); mounted on `mobile/src/app/saved.tsx` only; `useSaved` gains `clearAll`.
- **Change:** When there are saved lines, a round button sits bottom-right above the safe area. Tap it and it grows into a small card with Share list (system share sheet, one line per saved line) and Clear all (removes every saved line, restored if the delete fails); tap outside or an action to fold it back. Adapted from Hewad Mubariz's "Expandable FAB" (credit comment in the file; no upstream licence file): the grow-into-a-menu motion is his, Ionicons, `spring.settle`, tokens and the actions are ours. Native-exclusive; the site keeps its Saved list.

### 2026-12-06 · Match Fancy: live markets in the one table

- **Components:** web `FancyLines` (dense table), `LiveMarketRow` / `liveFancyRow`.
- **Change:** On the web page the in-play markets are rows of the same table as the scored lines, under one column header (they used to be a separate list above a second header). In-play-only markets lead, then scored rows with in-play ones first, then pre-match. The dense table now shows the line under the title (book's name and book, or a pick's prices) and leaves the score columns empty on rows that have no score.
### 2026-12-06 · App: grouped / stacked split bars on the player page

- **Components:** app `StackBars` (`mobile/src/ui/stack-bars.tsx`), layout maths in `mobile/src/ui/stack-bars-layout.ts` (tested); mounted in the Splits tab of `app/player/[idx].tsx`.
- **Change:** Each split section opens with a small Over / Under chart of its rows (the same `pOver` the table shows; under is the rest). A Group / Stack switch moves one set of bars between a pair of bars per row and one stacked bar per row. Adapted from Konstantinos Efkarpidis's "Group Stack Charts" (rnui.dev; no licence file, used on the owner's decision, credit comment in the file): the one-progress-value morph is his, the data, tokens, `Segmented` switch and reduced-motion path are ours. Native-exclusive; the site keeps its tables.
### 2026-12-06 · Back history menu (app)

- **Components:** app `BackHistoryHost` (`mobile/src/ui/back-history-menu.tsx`), registry `mobile/src/lib/back-history.ts` (tested); `RoundButton` gains an optional `onLongPress` / `hint`; `PageHeader` registers its title and opens the menu; `TabPopover` can now hang under a point (`top`) and takes any `{ id, label, icon }` rows.
- **Change:** Holding the round back button on a page one level down lists the pages behind it in a small popover (the same panel as the tab quick actions); picking one goes back that many pages with `router.dismiss(n)`. A tap on Back is unchanged, and with no page behind it a hold does nothing. The trail is bounded to 8 pages, a bottom-tab switch starts it afresh, and titles are the ones the pages give `PageHeader` (a tab or kind-of-page name until then). Trail logic adapted from Solarin Johnson's "Custom back-history menu" (Solarin-Johnson/my-app, rnui.dev; no licence file upstream, credit comment in the files); the panel is Ritesh's popover as already adapted, no blur, `spring.settle` from the tokens. Native-exclusive.

### 2026-12-06 · App: smooth animated line (Steddy line)

- **Components:** app `SteddyLine` (`mobile/src/ui/steddy-line.tsx`, maths in `steddy-line.ts`, tested). Not mounted on a page yet: no app screen draws a series as a line (the player page keeps `ChartBars` and its scrub crosshair).
- **Change:** A line that springs to a new series and axis (`spring.settle`) instead of jumping, with rounded corners and an optional dashed reference line. Adapted from Enzo Manuel Mangano's "Steddy Graph Interaction" (credit comment in the file); his Skia drawing is replaced by react-native-svg. His repo's licence is custom (apps allowed, redistribution not): flagged for the licence review. Web has no twin.
### 2026-12-06 · Bars spring to a new height (app)

- **Components:** app `ChartBars` `Bar` (`mobile/src/ui/charts.tsx`); pure `barPct` in `chart-scrub.ts` (tested).
- **Change:** A game-log bar whose height changes (a new line, new data) glides to it on the `settle` spring instead of jumping. Adapted from Enzo Manuel Mangano's "Miles Bar Chart" (rnui.dev; custom licence in the repo, the lead reviews it at the end, credit comment in the file): the spring-to-the-new-value idea only. The scrub crosshair, grouped bars and rings are untouched. Thomino's "Chart Counter" was reviewed and skipped: a JS-state number tween with no licence, and `CountUp` already does it on the UI thread.
### 2026-12-06 · App: small loaders (Spinner, DotsLoader)

- **Components:** app `Spinner` and `DotsLoader` (`mobile/src/ui/loader.tsx`, maths in `loader-math.ts`, tested); `Button` gains `busy`; `Working` with a caption shows `DotsLoader` after the caption.
- **Change:** A busy `Button` swaps its icon for a small turning arc and ignores presses (width and colour unchanged). The "Scoring more lines…" style captions get three dots fading in turn beside the shimmering text. Adapted from Ritesh's reacticx "Spinner Arc" and "Pulsing Loader" (rnui.dev; MIT, https://github.com/rit3zh/reacticx, credit comment in the file): the arc-on-a-ring and the staggered fade are his; his loops start during render / per-dot timers with an SVG gradient, ours are Reanimated CSS animations, flat token colours, still with reduce motion. The page skeletons and the breathing group are unchanged; the app has no `ActivityIndicator` (checked), so nothing was replaced. Native-exclusive.
### 2026-12-06 · App: swipe-to-save icon grows and pops (Micro Swipe Actions)

- **Components:** app `SwipeSave` (`mobile/src/ui/swipe-save-row.tsx`, maths `iconScale` / `POP_SCALE` in `swipe-save.ts`, tested).
- **Change:** The Save icon now grows from nothing as the row is pulled and gives one small pop (with the existing tick) when the release would save. Adapted from Hewad Mubariz's "Micro Swipe Actions" (rnui.dev; no licence file upstream, credit comment in the file): the icon-scales-with-the-swipe idea only. His dots, three actions, rotating image and hand-rolled pan are not used. Not added to the Saved page: its Wallet stack cards overlap and already have a Remove button. "Sticky Header" (same author) was reviewed and skipped: it is a collapsing search header with no section labels, and the app already has `header-title-motion`, the sticky chips on Props and the sticky bars. Native-exclusive.

### 2026-12-06 · App: Spoiler (tap-to-reveal cover)

- **Components:** app `Spoiler` (`mobile/src/ui/spoiler.tsx`); pure maths in `spoiler-math.ts` (tested).
- **Change:** New central cover that hides any children under drifting sparks until tapped (the cloud blows away from the finger, optional `autoHide`). Adapted from Blazej Kustra's "Telegram Spoiler" (rnui.dev; MIT, credit comment in the files): his cloud is a native shader that needs a module the app does not ship, so it is rebuilt with Reanimated + SVG (three static dot layers, three animated nodes). Not mounted on any screen: the app has no hidden-by-default content and Tips lists every tip openly, so mounting it there would invent product behaviour.

## 2026-12-06
- App: account button in every tab header (`AppHeader`): signed out opens the sign-in sheet, signed in opens `AccountSheet`. There was no way to sign in from the tabs.
- **Components:** app `ChartBars` (`mobile/src/ui/charts.tsx`), `MoveChart` (`mobile/src/ui/market-panel.tsx`), new `smooth-line.ts` (tested).
- **Change:** Player game-log bars are slim (max 18 px) rounded columns with the value above each, faint rails and the O/U line as a solid amber rule with its number on a pill; default height 176 (player page 188); scrub unchanged (Candillon, MIT). The fixture page movement chart is now a smooth monotone line with gradient fill and a snapped, ringed-dot scrub instead of the step line; points are only logged prices. Group-stack, Steddy and Miles charts reviewed; Steddy and Miles ideas were already credited, no new third-party code.

### 2026-12-06 · App: sortable DataTable headers

- **Components:** app `DataTable` (`mobile/src/ui/data-table.tsx`); pure maths in `table-sort.ts` (tested).
- **Change:** optional `sortValues` makes headers tappable (high-to-low, low-to-high, off) with a small arrow that fades in and turns on the UI thread; `onRowPress` makes rows press targets; cells use tabular figures. With no column chosen rows keep the order given (in-play first, rule 9a). Mounted on the player Lines, Splits and When-it-hits tables. Own code: the rnui catalogue has no table category and its closest entry (Expandable List, Hewad Mubariz) has an unknown licence, so nothing was copied. A sticky header is not possible inside the page scroll, so it stays out; `GridTable` already pins its names and header while the fixtures scroll.
- App tabs rework: `Segmented` thumb now springs and can be dragged (snaps on release, labels follow the thumb); `Chips` and `CapsuleTabs` share the new `TabStrip` (`ui/tab-strip.tsx`): one accent pill springs between chips and the row auto-centres the chosen chip; `LineTabs` label colour cross-fades, counts use tabular figures; the player page sections swipe left / right. Pure maths in `ui/tab-strip-math.ts` (tested). Ideas from Enzo Manuel Mangano's Custom Segmented Control and Fluid Tab Interaction (rnui.dev; no licence file upstream, so ideas only, code is ours). Bottom tab bar unchanged.

### 2026-12-06 · App: no blank first frame on a tab, busy sign-in buttons
- **Components:** app `lazyTab(Screen, title, shape)` (`mobile/src/ui/lazy-tab.tsx`); `SignInSheet` buttons.
- **Change:** A tab's first frame (before its screen mounts, e.g. Leagues on first open) was a bare header on an empty page; it now shows the tab's own page-shaped shimmer skeleton (`Working`, shapes: Leagues `league`, Fancy `fancy`, Props `rows`, Tips `card`). The sign-in sheet's Google and email buttons use `Button busy` (the turning arc) instead of only dimming. Pull-to-refresh stays the liquid drop (`ui/liquid-refresh.tsx`) on every list; the app still has no `ActivityIndicator`. No new third-party code. Native-exclusive.
### 2026-12-06 · App: opaque sticky header, one height token

- **Components:** app `ChromeScrim` (replaces `useChromeScrim`, `mobile/src/ui/blur-bar.tsx`), `chromeProgress` (`header-title-motion.ts`, tested), `PageHeader`, team page.
- **Change:** Fixes the collapsed player header showing the rings and text through it: the bar was fading to a 97% colour over the whole hero height. It is now clear at rest and fully opaque after 36 pt of scroll (before the title starts to appear), with a hairline fading in on the same UI-thread progress; no blur on any platform. `PageHeader` and the team page use `HEADER_HEIGHT` instead of a literal 56. Back-history hold, account button and search expansion untouched. Ritesh's "Animated Header ScrollView" (rnui.dev) was the only collapsing-header entry; its source is not readable and its licence unknown, so only the idea is used.

- App: soft fade at the ends of scrolling tab / chip strips (`TabStrip`, only on a side that has more to scroll); `PlayerPortrait fade` melts the portrait bottom into the page.
- App: removed the unmounted Steddy line and Spoiler components (a custom-licence repo and an unused cover); nothing referenced them.

### 2026-12-07 · In-play rows match pre-match; line-history graph
- **Components:** web `liveFancyRow` / `LineTrail` (`market-panel.tsx`); app `LiveMarketRow` / `LineTrail` (`ui/market-panel.tsx`).
- **Change:** In-play fancy rows drop the book-name line and read like pre-match rows, one row per market. `LineTrail` reuses `MoveChart` for a market's line since it first appeared.

### 2026-12-07 · Only markets with history; live price on the player page
- **Components:** web `liveFancyRow`, `Player`; app `LiveMarketRow`, `player/[idx]`.
- **Change:** No new variant. In-play rows with no history are not listed; an over's odd / even row shows its record. The player page shows the in-play line with the existing In play line badge.

### 2026-12-11 — BroadcasterBadge: white plate for non-dark-variant logos
- **Path:** `site/src/components/app/broadcaster-badge.tsx`
- **Change:** logos that are not the light-on-dark variant (anything but the brand-asset and logo-API dark URLs) render on a small white plate so dark or opaque logos stay visible on the dark theme.
- **Callers:** Preview "Watch" row; design-system catalogue stage uses the same component.

### 2026-12-11 — MatchPreview: info rows
- **Path:** `site/src/components/app/match-preview.tsx`
- **Change:** top of Preview is two edge-bleed icon rows (date and time with weather; broadcaster logos), like the source's Info screen. Venue stays on the Ground tab.
- **Callers:** fixture Preview tab only.

### 2026-12-11 — MatchPreview: local units and 12-hour time
- **Path:** `site/src/components/app/match-preview.tsx`, `site/packages/engine/units.js`
- **Change:** kick-off shows on a 12-hour clock in the viewer's time zone; weather is an icon and temperature only (summary, wind and rain in the tooltip), °F (and wind mph) for countries that use them (US and a few others), °C and km/h elsewhere, by the viewer's country.
- **Callers:** Preview info row only.

### 2026-12-11 — MatchPreview: head-to-head bar in team colours
- **Path:** `site/src/components/app/match-preview.tsx`
- **Change:** the win bar's two halves use each side's team colour (`teamColors`, same pair logic as the scoreboard) instead of primary / grey.
- **Callers:** Preview only.

### 2026-12-11 — MatchPreview: H2H bar colours read from the crests
- **Path:** `site/src/components/app/match-preview.tsx`, `site/src/lib/useLogoColor.ts`, `site/packages/engine/logo-color.js`
- **Change:** each half of the head-to-head bar takes the most common vivid colour of that team's crest (one cached 32 px canvas read), lifted if too dark for the dark theme; falls back to the known club colour, and to neutral if the two crests are near-identical.
- **Callers:** Preview only.

### 2026-12-11 — MatchPreview: squad rows open the player page
- **Path:** `site/src/components/app/match-preview.tsx`
- **Change:** a squad row whose player is in our data is a link to `/player/:idx` (the same Item row, rendered as a link); unmatched names stay plain rows.
- **Callers:** Preview Squads only.

### 2026-12-11 — BroadcasterBadge: every logo on a white plate, light-theme artwork
- **Path:** `site/src/components/app/broadcaster-badge.tsx`, `site/packages/engine/broadcaster-logos.js`
- **Change:** all broadcaster logos sit on a white plate; the resolver now asks for the light-theme (dark-on-light, full wordmark) artwork, and stored dark-theme URLs are rewritten to it at render. Fixes the dark JioHotstar mark vanishing and FanCode showing only its square icon.
- **Callers:** Preview "Watch" row, design-system stage.

### 2026-12-11 — BroadcasterBadge: plain text link, no logo
- **Path:** `site/src/components/app/broadcaster-badge.tsx`
- **Change:** broadcasters are the name as a plain text link to its page (no logo image, no plate, no chip); third-party logo hosts kept failing or rendering badly. The logo resolver and table stay but are no longer read by the page.
- **Callers:** Preview info row, design-system stage.

### 2026-12-11 — Section (shared tab-page heading); Crumbs phones-hidden; Preview info row; Ground page
- **Path:** `site/src/components/app/page.tsx`, `match-preview.tsx`, `fixture-ground.tsx`, `site/src/pages/Fixtures.tsx`
- **Change:** `Section` is the one heading of the fixture tabs (small-caps title, optional aside), used by Preview, Ground stats, Markets and Matches (replacing the private Preview copy and the large `text-title` headings on Ground). Ground stats and the info row run edge to edge on phones (`-mx-gutter`, hairline top and bottom) like the Match Fancy lists. The embedded Ground tab is one linked row (ground, city, weather, local time) instead of a hero strip, three metrics and a tour chip; the current fixture is dropped from its match list. Preview: one "Where to watch" row (TV icon, text links, weather) with no date row (the match header has it) and no helper texts; the squad becomes "Playing XI" once confirmed. `Crumbs` shows from `lg` up (phones have the header Back) and its last crumb is plain text. The "Custom line" tab is gone from the fixture page (the Player trends tool keeps it).
- **Callers:** fixture Preview / Ground tabs, `/venue/:id`, every page with `Crumbs`.

### 2026-12-11 — DirectoryList; LiveForm borderless grid; team Markets filters collapsed
- **Path:** `site/src/components/app/page.tsx`, `forms.tsx`, `result.tsx`, `site/src/pages/Simple.tsx`, `Markets.tsx`, `Toss.tsx`
- **Change:** `DirectoryList` is the one "pick one" list (edge-to-edge hairline rows, crest / face / pin, name, quiet line, count, chevron) for Teams, Venues and Players, replacing a bordered table of green links, a rounded card list and marketing cards with badge chips. `LiveForm` is a borderless two-column grid on phones with full-width fields; team and ground Markets show it behind the shared `FilterButton` (count of active filters). `ResultView` headings use body size / the small-caps section style instead of title size. Toss drops the invented default 1.95 price row and the "toss winner" tag. Team page "Next match" uses `Section`.
- **Callers:** /teams, /players, /team/:id, ground Markets, Toss, Ask results.

### 2026-12-11 — Competitions on DirectoryList; LineMove without a pill
- **Path:** `site/src/pages/Markets.tsx`, `site/src/components/app/live-spot.tsx`
- **Change:** the competitions list uses `DirectoryList` (same as Teams, Venues, Players). `LineMove` is amber text with the arrow and the old line, no filled pill, and the word "was" is kept for screen readers only on phones, so a moved line no longer squeezes the player name on Props rows.
- **Callers:** /competitions, every Props / Match Fancy / Home row with a moved line.

### 2026-12-11 — Tools page removed
- **Path:** `site/src/pages/Simple.tsx`, `site/src/App.tsx`
- **Change:** the /tools index page is gone (`/tools` and `/features` redirect to Home); its crumbs, sitemap and footer-nav entries are dropped. The tools it listed keep their own routes.
- **Callers:** none left.

### 2026-12-11 — Polish: tip slips, chip fade, league facts row, directory fade-in
- **Path:** `site/src/components/app/tip-card.tsx`, `pill-group.tsx`, `tournament-stats.tsx`, `page.tsx`
- **Change:** the tip slip loses its punched notches and dashed lines (plain hairlines). Outlined chip rows (`PillGroup chips`) fade out at the right edge so a cut-off chip reads as scrollable, not clipped under the Filters button. The league facts row no longer overflows (the date range takes the free width and truncates; format badge and info button keep theirs). `DirectoryList` fades in (200 ms, off under reduced motion).
- **Callers:** Tips, every chip row (Player, Ground, Props), Leagues, directory pages.

### 2026-12-11 — Sitewide plan, phase 1 and 3: three heading roles, radii, one motion pair
- **Path:** `docs/DESIGN_PLAN.md`, `site/src/lib/motion.ts`, headings and radii across `site/src/pages` and `components/app`
- **Change:** headings are page (display), section (small-caps) or item (body, label weight): admin pages, Leagues header, Props section headings, Top batters, Latest stands and the Panel title moved onto them. Radii `lg` / `xl` retired on surfaces (inputs `md`, cards `2xl`). Partnerships form unboxed like `LiveForm`. Motion: `lib/motion.ts` holds the one ease and the two durations (fast 0.15 s, enter 0.25 s); the ad hoc 0.2–0.35 s durations and two near-identical eases now use them.
- **Callers:** all of the above.

### 2026-12-11 — Phase 2 and 4: unboxed groups, skeleton loaders, focus ring
- **Path:** `site/src/pages/Simple.tsx`, `Legal.tsx`, `Markets.tsx`, `AdminAds.tsx`, `AdminSources.tsx`, `components/app/fixture-ground.tsx`, `hot-props.tsx`
- **Change:** calculator inputs, legal prose and the venue "About" text are no longer wrapped in cards; the rules accordion is an edge-to-edge hairline block on phones (rounded outline from `lg`). Text loaders ("Loading…", "…") are skeletons. Props table sort buttons get the shared focus ring. Reduced motion was already global (`MotionConfig reducedMotion="user"` plus the CSS rule), so no per-component change.
- **Callers:** Odds, Glossary, Rules and data, Legal pages, ground page, admin pages, Props table.

### 2026-12-11 — Marked references: flat KPI band, counted section heading, unboxed loader
- **Path:** `site/src/components/app/page.tsx` (`StatStrip`, `Section`), `hot-home.tsx`, `tournament-stats.tsx`
- **Change:** `StatStrip` is a flat band between hairlines, edge to edge on phones (rounded outline from `lg`), like the KPI row of an analytics dashboard; no card behind it. `Section` takes an optional `count` shown beside the small-caps title (Home "Props 12"). The Leagues "Reading player files" loader is a bare line and bar, not a boxed card.
- **Callers:** Leagues season facts, Home Props rail, Leagues loading state.

### 2026-12-11 — Sticky filter band ends in a hairline
- **Path:** `site/src/components/app/page.tsx` (`StickyFilterBand`)
- **Change:** the band always carries a bottom border (hairline once solid, transparent over a hero wash so nothing shifts), so the chip and Filters rows of Props, Player, Match Fancy, Ground and Tips end in one line above the rows, as in the table references.
- **Callers:** Props, Player, Match Fancy detail, Ground, Tips.

### 2026-12-11 — Player header and stat tiles
- **Path:** `site/src/pages/Player.tsx`
- **Change:** the player header drops its large vertical gaps (`pt-snug`, team badge row `pt-snug`), so the portrait and name sit closer to the stat card; the "Prop" tile spans two columns so the five tiles fill two rows with no empty cell on phones.
- **Callers:** /player/:id.

### 2026-12-11 — iOS-style inset separators on DirectoryList
- **Path:** `site/src/components/app/page.tsx` (`DirectoryList`)
- **Change:** row separators start at the text (after the crest / face), not at the screen edge, as in iOS lists; rows without media start at the gutter. Principle taken from Apple list conventions after inspecting the music-player reference; the rest of that reference needs a browser extension to show data, so nothing else was copied.
- **Callers:** Teams, Venues, Players, Competitions.

### 2026-12-11 — Inset separators on Props rows
- **Path:** `site/src/components/app/hot-props.tsx` (`CompactPropItem`)
- **Change:** the hairline between prop rows starts at the name (after the face), like an iOS list, instead of at the screen edge. Same rule as `DirectoryList`.
- **Callers:** Props screener, Home rail (phone), fixture Props tab, Hot props.

### 2026-12-11 — Loading: published history no longer triggers a player-file scan
- **Path:** `site/src/components/app/hot-props.tsx` (`useHotRows`)
- **Change:** when `hot-rows.json` is for the current build, only lines it knows with a moved main line and the 12 soonest lines it has never seen are scored on the page; the lines it skipped no longer load ~30 player files (~7 MB) on a cold Props or Home. Rows from the file still show first.
- **Callers:** Props, Home rail, fixture Props tab.

### 2026-12-11 — Leagues: one competition file instead of every player file
- **Path:** `src/cricket_site/build.py` (`ev/E.json`), `site/packages/engine/store.js` (`eventFile`), `site/packages/engine/tournament.js` (`editionRows`), `mobile` shares the engine
- **Change:** the Leagues leaderboards read one file for the competition (all seasons) instead of scanning all 64 player files; the "Reading player files" bar is a single step. A build without the files, or a failed read, falls back to the old scan.
- **Callers:** Leagues, competition pages, the app's league stats.

### 2026-12-11 — iOS feel: materials and shadcn primitives
- **Path:** `site/packages/tokens/tokens.json`, `site/src/index.css`, `site/src/components/ui/*` (button, card, input, textarea, select, switch, checkbox, tabs, dialog, sheet, popover, dropdown-menu)
- **Change:** new colour tokens `material`, `material-border`, `fill-field`, `switch-off`; utilities `material` and `large-title`; squircle corners progressively; primitives restyled to iOS (44 pt filled / tinted / plain buttons with press scale, filled fields, 51x31 switch, round checkbox, segmented tabs, borderless cards, blurred material for menus, alerts and sheets). Audit and roadmap: [IOS_AUDIT.md](IOS_AUDIT.md).
- **Callers:** every shadcn `components/ui/*` consumer; product chrome unchanged until phase 2.

### 2026-12-11 — iOS feel: chrome, titles, segmented tabs, grouped lists, weights
- **Path:** `site/src/components/layout/{Header,Shell}.tsx`, `site/src/lib/header-slot.tsx` (`TabTitle`), `site/src/components/app/{page,pill-group,home-phase-bar}.tsx`, `site/src/components/ui/{tabs,sonner,sheet}.tsx`, `site/src/pages/{Fixtures,Player,Simple}.tsx`, `site/src/index.css`, `site/packages/tokens/tokens.json`, `site/fonts/satoshi/`, `mobile/src/ui/tokens.ts`, `mobile/src/app/_layout.tsx`
- **Change:** emphasis weight 700 → 600 (new Satoshi SemiBold cut; the app loads `Satoshi-SemiBold.ttf`: a native build, not an OTA); Large Title (`large-title`) in `TabTitle` / `PageTitle`; header, dock and sidebar are blurred layers with the hairline only after scroll; `PillGroup sub` and `HomePhaseBar` are segmented controls; `DirectoryList` is an inset grouped card; toasts are capsules; route push / pop; safe-area padding; stronger entity wash. Specs on `/design-system` ("iOS controls").
- **Callers:** every page using these components. Mobile app: only the weight and font change here; its other idioms were already native.

### 2026-12-11 — iOS feel: dynamic page theme and player split
- **Path:** `site/packages/engine/entity-accents.js`, `site/src/lib/{page-tint,crest-color}.ts`, `site/src/components/app/hero-wash.tsx` (`HeroWash side`, `useSideAccent`), `site/src/components/layout/{Shell,Header}.tsx`, `site/src/components/ui/button.tsx`, `site/src/components/app/{chip,date-strip,pill-tabs}.tsx`, `site/packages/tokens/tokens.json` (`action`, `action-foreground`), `site/src/pages/{Player,Markets}.tsx`
- **Change:** player and team pages re-theme as a whole from the side's colour (canvas, card / popover / secondary surfaces, secondary ink, segmented thumb, primary action `bg-action`), after Apple Music album pages. The side's colour is now always found: curated (Australia is kit gold now, New Zealand a lifted slate; "Australia A", "India U19 Women" and other tagged sides wear their national colour), else the dominant colour of the crest or flag, else a fixed tone for the name. Before, 590 of the 663 teams fell back to brand green. The player page uses the Match Fancy split (chart full width, then details and the sticky Lines rail); its Format and Innings controls share one row.
- **Callers:** `HeroWash` (player, team pages, design system); `bg-action` replaces `bg-primary` on the default Button, active Chip, date strip and tab underline (identical off a tinted page). Mobile: `EntityHeroWash` still reads the curated map only; the crest-colour step and the theme are web-only for now.

### 2026-12-11 — iOS feel: page theme in HSL, rounded segmented control, one skeleton per page
- **Path:** `site/src/lib/page-tint.ts`, `site/src/components/layout/Shell.tsx` (`PageWashLayer`), `site/packages/engine/entity-accents.js` (`FRANCHISE`), `site/src/components/app/{pill-group,skeletons}.tsx`, `site/src/components/ui/tabs.tsx`, `site/src/lib/skeleton-routes.ts` (`routeShape`), `site/src/main.tsx`
- **Change:** the page theme is derived in HSL (one deep tone, surfaces a step lighter of the same hue) and the gradient layer that double-tinted the page is gone. Team colour resolves team, then franchise family, then crest or flag, then a fixed tone; "Chennai Super Kings" had a misspelled key and fell back to brand green. The segmented control (`PillGroup sub`, `Tabs`, `HomePhaseBar`) is fully rounded (`--chip-radius`) like the chips beside it. Loading: `RouteSkeleton` is the only page loading state; it is picked from the address, and the cold start (`AppSkeleton`), the lazy page chunk (`PageSkeleton` in the shell) and the history gate all render it, so a page no longer shows a home-shaped skeleton, then a list, then its own. The design host's own pulse blocks use `RowsSkeleton`.
- **Callers:** every page that suspends; segmented controls site-wide.

### 2026-12-20 — Journal: its own news site
- **Path:** `site/src/pages/{Blog.tsx,blog.css,Blog.test.tsx}`, `site/src/lib/blog-host.ts`, `site/src/{App,main}.tsx`, `site/vercel.json`, `site/packages/engine/blog.js` (`[[1.85]]` price chip), `docs/JOURNAL.md`
- **Change:** the Journal is re-laid-out as a separate news site rather than an app section: slim header with one button back to the stats, section pill chips, `Top Stories` and a flat image-led `Latest` grid (relative day times, `blogAgo`), story page with the Key points card, teal price chips, a market-data notice and share links. It can be served from a `blog.` host at the root (host rewrites in `vercel.json`, `isBlogHost` in the app). The page is light (white, soft green-grey surfaces, dark ink) with a dark header and footer; the theme is one variable block under `.fj`. Still scoped under `.fj`; product tokens unchanged; the condensed headings and the editorial masthead are gone.
- **Callers:** `/blog`, `/blog/<slug>` and, once the domain is added, the `blog.` host. No shared component added; `BrandMark` is still imported from `layout/Header`.

### 2026-12-20 — Journal: tipster reports on the app's own system
- **Path:** `site/src/pages/{Blog.tsx,TipsterReport.tsx}`, `site/src/lib/{tip-report-feed.ts,title.ts}`, `site/src/index.css` (`.journal-prose`), `site/packages/engine/tip-report.js`, `site/public/blog/covers/tipster-{week,month}.webp`. The bespoke `blog.css` light theme is removed.
- **Change:** the Journal drops its own palette and uses the app's tokens, `Card`, `Table`, `Section`, `DirectoryList` and `Skeleton`; its frame is a slim header and a footer (no sidebar or tab bar). A weekly and a monthly tipster record, each week and month its own article, as plain blog text and tables with a report skeleton and a date over the cover. A story's share image and description come from the story (`useShare`).
- **Callers:** `/blog`, `/blog/tipster-report-*`, and the `blog.` host. No new shared component; `ReportSkeleton` stays in the report page file.

### 2026-12-21 — Blog reports as articles
- **Path:** `site/src/pages/{Blog.tsx,TipsterReport.tsx,DesignSystem.tsx}`, `site/src/index.css`, `docs/{JOURNAL.md,DESIGN_SYSTEM.md}`.
- **Change:** finished weekly and monthly reports use the compact cricket story teaser in one date-ordered list. Report articles keep selected calls and a supporting timeline table; the archive list and record appendix are removed. The design catalogue describes the slimmer article recipe.
- **Callers:** `/blog`, the Tipster reports category, and weekly and monthly report articles. No shared component API or token changed.

### 2026-12-21 — Reports visible on the Blog home
- **Path:** `site/src/components/app/{blog-editorial.tsx,skeletons.tsx}`, `site/src/pages/{Blog.tsx,DesignSystem.tsx}`, `site/src/index.css`, `docs/{DESIGN_SYSTEM.md,JOURNAL.md}`.
- **Change:** the three seed stories and their covers are removed. The Blog home shows the current reports and every finished period in one list, with no category tabs or view-all link. The shared blog frame footer and loading state now match the reports-only index; the catalogue preview uses the report cover.
- **Callers:** `/blog`, report articles and the design catalogue. No token or new variant.

### 2026-12-24 — Match Fancy: a side only with a positive edge
- **Path:** `site/src/components/app/fancy-lines.tsx`, `mobile/src/ui/fancy-row.tsx`
- **Change:** Match Fancy rows show the chosen O/U side and its line only when the edge is positive; at zero, negative or no edge the row reads `No edge` in muted type and the line/price stay quiet, with no Hit/Miss mark. One market still shows at most one side; different markets and lines can still have different positive sides.
- **Callers:** site `FancyLines` / `OverviewRow` and the mobile `OverviewRow` twin. No token or component API change.

### 2026-12-25 — Match Fancy rows: honest labels, one pick per market, folded rows

- **Components:** `site/src/components/app/fancy-lines.tsx` (`FancyLines`, `FancyLineMeta`), `mobile/src/ui/fancy-row.tsx`, `mobile/src/ui/match-fancy.tsx`.
- **Changed:** a row with no side reads No edge / Limited data / Not rated / Other line; a plain line and its "If bats first" twin show one side; pre-match rows with no side fold behind "N more lines"; cards preview picks only. No new variant or token.
- **Callers:** Match Fancy tab, `/fancy` cards, Home rows (skip the other line), share message and poster.

### 2026-12-26 — TipRun places shared with AdSense

- **Components:** `AdSlot` (new `fallback` prop), `sponsor-banner.tsx` (`SponsorFeed`, `SponsorStory`, `SponsorBanner`).
- **Changed:** each in-content TipRun place may show a Google unit; TipRun stays when none fills. No new placeholder or token.
- **Callers:** unchanged.

### 2026-12-26 — Contact page, legal links, ad units in view

- **Components:** `LegalNav` (moved from `pages/Legal.tsx` to `components/app/legal-nav.tsx`), `ContactPage`, `AdSlot`.
- **Changed:** `/contact` is a page again, in the legal layout and outside the menus; `LegalNav` also sits under the home page and on About, and the blog footer links the same pages. A Google unit holds its place as a blank strip while it loads, then shows or hands over to TipRun. No new variant or token.
- **Callers:** `Shell` (home), `AboutPage`, the legal pages, `BlogLayout`, every `AdSlot` place.

### 2026-12-26 — Home Props mix: in-play lines lead the table

- **Path:** `site/src/lib/hot-lines.ts` (`mixHomeRows`).
- **Changed:** within a fixture's mixed rows, a player or fancy row whose line is in-play now comes before every pre-match row (rule 9a, `inPlayFirst`). The mix had ordered by the match being on, which every row of one fixture shares. Which ten rows are chosen is unchanged. No component or token change.
- **Callers:** HotHome (phone list and desktop table), app Home.

### 2027-01-02 — Player page comparisons as bars; entity colour at the top only

- **Components:** new `compare-bars.tsx` (`CompareBars`, `StackedBars`); `heat-grid.tsx` removed from the web; `PairTable`; `pageTheme` (`lib/page-tint.ts`).
- **Changed:** runs by phase are one stacked bar per innings, newest first; pace/spin, LHB/RHB and phase record are bars measured within their own row, replacing a colour scale that compared unlike measures; named records show runs (balls), outs and strike rate, with dot and boundary shares behind a row tap and small samples folded. Player, team and ground pages carry the colour as a top wash over a near-neutral page, quieter for orange to olive hues.
- **Callers:** Player page, team squad, `/design-system`. The app keeps its heat grids and full tint for now.
