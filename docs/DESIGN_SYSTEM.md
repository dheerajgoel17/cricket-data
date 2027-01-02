# Design system (Web + App)

Fancy.cash has **two design systems** that share one contract: tokens, type roles, spacing roles, and component **jobs**. The web DS lives in `site/` (responsive). The app DS lives in `mobile/src/ui` (React Native). Reuse a web pattern on native only when it works; otherwise ship a **native-designed twin** with the same job and tokens.

No rebrand. No paid UI kit. Dark only — elevated canvas `#0C0C0E` (never true black). Entity pages (player, team) take the side's colour across the whole page, as Apple Music album pages do. The colour comes from the side itself (`useSideAccent`): the curated kit colour (`engine/entity-accents.js`; a tagged second side such as "Australia A" or "India U19 Women" wears its national side's), else the dominant colour of its crest or flag (`engine/dominantColor`, read through a canvas by `lib/crest-color.ts`, kept in localStorage), else a fixed tone for the name (`stableAccent`, not a kit colour). The curated step is team, then its franchise family (`FRANCHISE`: MI Emirates wears Mumbai Indians', Abu Dhabi Knight Riders Kolkata's; owner-confirmed pairs only), then a tagged second side's national colour. `lib/page-tint.ts` turns that colour into one theme in HSL, so the page reads as one deep tone and never as a grey wash over a colour: canvas (`--background`: the colour's hue, saturation held between 30% and 55%, lightness 13.5% or 15.5% for a dark accent; yellows are pulled toward amber so a dark gold is bronze, not olive), every surface the same hue one step lighter (card / muted +4, popover / secondary +8, accent +11 points of lightness), the segmented thumb and input border, secondary ink (`--muted-foreground`, white at 62%, so the tint shows through it), and the primary action (`--action`, white on the tint instead of brand green; `bg-action` on `Button`, `Chip`, `PillGroup`, date strip, tab underline). Hit / miss / amber stay. `PageWashLayer` applies it to `:root` and removes it on leave (300 ms ease); there is no gradient on top of the canvas (it double-tinted the page). The header, sticky bands, sidebar and dock follow with no per-component rule. Tab/list pages keep the plain elevated canvas. Free MIT only. **Icons in product code (`components/app`, `pages`, `components/ui`, `mobile/src`): Heroicons / Ionicons — never Lucide.** `lucide-react` is not a dependency; after `npx shadcn add`, replace any Lucide imports with Heroicons before merge (CI bans Lucide under those trees).

## Foundations (shared)

| Layer | Source | Web | App |
| --- | --- | --- | --- |
| Colours, space, type sizes, motion, breakpoints | `site/packages/tokens/tokens.json` | `npm run tokens` → `site/src/tokens.generated.css` + Tailwind roles | `mobile/src/ui/tokens.ts` derives px from the same JSON (`remPx`); `tint.*` for rgba washes |
| Type pairing | Satoshi UI + Barlow Condensed figures / `label-cap` | `index.css` `@utility label-cap` / `num-cond` | `font`, `cap`, `num`, `numLg` |
| Layout roles | gutter, control, row-min, header-h | CSS vars + utility classes | `space.gutter`, `control`, `HEADER_HEIGHT` |
| Rules | Named roles only on migrated surfaces | `design-tokens.test.ts` GOVERNED list (all product `pages/*` + `components/app|layout/*` enrolled; catalogue/design-host excluded) | Same role names; values from `tokens.ts`. Micro-gaps of 2 px (icon+label) stay literal; 4/6 px prefer `space.hair` / `space.tight` |

Use the shared weight roles from `tokens.json`: editorial (300), copy (400), label (500), emphasis (600, Satoshi SemiBold: Apple's title weight), and brand (900). On web use `font-editorial`, `font-copy`, `font-label`, `font-emphasis`, and `font-display-heavy`. Native text styles resolve to the corresponding bundled Satoshi faces. Text honours the phone's font-size setting up to a per-platform cap (`platform.font-scale-max-*`: 1.3 iOS, 1.2 Android), as the web's `rem` follows the browser setting. Barlow Condensed uses the editorial weight for standard tabular figures and the label weight for caps.

### Scale (one table, both platforms)

| Role | Size (px / pt) | Web | App | Use |
| --- | --- | --- | --- | --- |
| caption | 10 | `text-caption` | `fs.caption` / `type.caption` | Badges, axis labels |
| cap (label) | 11 | `label-cap` | `cap` | Uppercase labels (Barlow Condensed) |
| footnote | 12 | `text-footnote` | `fs.footnote` / `type.footnote` | Table heads, meta |
| callout | 13 | `text-callout` | `fs.callout` / `type.callout` | Secondary text, chips, dense cells |
| body | 15 | `text-body` | `fs.body` / `type.body` | Rows, copy |
| title | 18 | `text-title` | `fs.title` / `type.title` | Section and row titles |
| metric | 20 | `text-metric` | `fs.metric` / `metric` | Row hero line (O/U 29.5) |
| figure | 24 | `text-figure` | `fs.figure` | Stat tiles, score tiles |
| display | 28 | `text-display` | `fs.display` / `type.display` | Page / player name |
| stat | 30 | `text-stat` | `fs.stat` | Hero numbers |

Radii: `radius-sm` 8 · `radius` 12 (`radius.control`) · card 16 · sheet 24 · chip 999 (`radius.sm` / `control` / `card` / `sheet` / `chip` in the app). Spacing: `hair` 4 · `tight` 6 · `snug` 10 · `inset`/`gutter` 14 · `stack` 16 · `group` 20 · `section` 32 (the web widens the gutter at `md` / `lg`; a phone keeps 14). Surfaces and washes come from `color.*` (`control-fill`, `control-ring`, `tile`, `segment-track`, `segment-thumb`, `chrome-solid`, `skeleton`, `ink-soft`, `text-soft`) and `tint.*`; a screen never writes a hex / rgba literal or a numeric `fontSize` (`mobile/src/ui/tokens.test.ts` fails the build, the web has `design-tokens.test.ts`).

### Rhythm, weight, surface (the three rules that make pages look alike)

**Rhythm** (`tokens.json` → `rhythm`; app `rhythm`; web `gap-*`): inside one group `snug` 10; between blocks on a page `stack` 16; between major sections `section` 32 (24 at `lg`); under the header `stack` 16; page side inset `gutter` 14 (wider on web at `md` / `lg`). A page body uses these and never a raw gap, so Home, Props, Fancy, fixture, player, team, league, Saved and Search all breathe the same.

**Weight** (bold where hierarchy needs it, never as default): *emphasis* 600 (Barlow Condensed figures keep their 700 cut) is for identity and the one key figure: team and player names, scores and totals, a row's hero line and its price, status tags, a page's own headline. *label* 500 is for section / card / sheet titles (`type.heading`), secondary numbers (`font.dataLight`), controls and chips. *copy* 400 is body text; *editorial* 300 is for light tabular figures. If everything in a row is bold, nothing is.

**Text roles** (`t.*`, `d.*`, `dStrong.*`, `w.*` in `ui/tokens.ts`): a screen never writes a font family. `t.bodyLabel` / `t.calloutLabel` is a control, chip or row label (Satoshi 500); `t.bodyStrong` a name or the one key line (700); `d.callout` a figure at the label weight (Barlow 500) and `dStrong.callout` the key figure (700); `w.label` is weight only, for a span inside text. Web: `text-*` with `font-label` / `font-emphasis`, `font-condensed tabular-nums`.

**Surface**: a grouped block is `surface.card` (solid card colour, card radius). A table or list that spans the page is flat, full-bleed, with hairlines. There is no third recipe (the old `tonal` wash and ring is gone).Horizontally scrolling rows (chips, tabs, active filters) use `HScroll` (app) / `ScrollRow` + `PillGroup` (web) and run edge to edge: no fade or blur at the sides, the screen edge cuts a chip cleanly.


### iOS feel (web, 2026-12-11; audit in [IOS_AUDIT.md](IOS_AUDIT.md))

* **Surfaces (web, 2026-12-21):** opaque only — the web has no backdrop blur. `overlay-surface` is the one opaque popover tone for menus, alerts, sheets and toasts; `chrome-bar` is the solid canvas for the header and sticky filter band once content scrolls under them; the phone dock uses the opaque `card` tone and the desktop sidebar shows the page canvas. iOS 26 `Glass` stays native-exclusive. Nothing is a bordered box.
* **Large Title:** tab pages (`TabTitle`) and `PageTitle` show the 34 px Large Title in the page; on phones the bar shows the small title only after it scrolls away. Fixtures and Home keep the wordmark.
* **Segmented control:** section / phase switches (`PillGroup sub`, `HomePhaseBar`, shadcn `Tabs`) are the grey-track, raised-thumb control, never an underline. Chips stay for filters.
* **Grouped lists:** a set of navigation rows (`DirectoryList`) is an inset grouped card with separators inset to the text. Dense data (Props rows, stats tables) stays flat and full-bleed.
* **Controls:** 44 pt filled / tinted / gray / plain buttons with press scale 0.97, filled fields with no outline, 51x31 switch, round checkbox, squircle corners where supported.
* **Motion:** a route change pushes in from the right (pop from the left, shorter) on the one content element, no remount; reduced motion skips it. Safe-area insets pad the header and bottom sheets.
* **Entity tint:** the whole player / team page takes the side colour (see Principles above); the player page lays out like Match Fancy: chart full width (`ChartBars` + `HitRateCurve`), then the split (stepper, windows, hit-rate lanes | sticky Lines rail).

## Foundations scorecard (the designer's view)

A design system is more than components. This is every layer a designer would expect, where it lives, and whether it is enforced. Update the row when a layer changes.

| Layer | Where it lives | Web | App | Enforced by |
| --- | --- | --- | --- | --- |
| Principles (dark only, dense stats, free, no LLM numbers, native feel per platform) | this file, `AGENTS.md` | yes | yes | review |
| Colour: roles, status colours | `tokens.json` `color` | CSS vars | `color`, `tint` | no literals (test); **contrast test** (WCAG AA: body text 4.5:1 on every surface, status colours 3:1) |
| Colour states (pressed, disabled, dim) | `tokens.json` `state` | `--pressed-opacity` ... | `state.*` | test |
| Typography: scale, weights, line-height, tracking, roles | `tokens.json` `type`, `weight` | `text-*`, `font-*` | `t`, `d`, `dStrong`, `w`, `fs` | no raw size / family (tests) |
| Spacing and page rhythm | `tokens.json` `space`, `rhythm` | `gap-*` | `space`, `rhythm` | review, rhythm test |
| Layout grid (4 / 8 / 12 columns, margins, gutter) | `tokens.json` `grid`, `packages/tokens/grid.js` | `CardGrid` | `useGrid` | grid + CardGrid tests |
| Radii, surfaces | `tokens.json` `size` | `rounded-*` | `radius`, `surface` | tests |
| Elevation | `tokens.json` `elevation`, `elevation_native` | `--shadow-*` | `elevation.*` (shadow / Android elevation) | test |
| Iconography (Heroicons / Ionicons, sizes 12 / 16 / 20 / 24) | `tokens.json` `icon` | `size-*` | `icon.*` | test |
| Motion: durations, easings, springs, reduce motion | `tokens.json` `motion`, `spring` | `--duration-*`, motion/react | `duration`, `spring`, Reanimated | test; motion map in this file |
| Haptics | `ui/platform.ts`, selection on every choice | n/a | `Haptics.selectionAsync` | review |
| Accessibility: contrast, touch targets, roles / labels, reduce motion, font scaling | tokens + `ui/platform.ts` | yes | yes | contrast test, `hitSlopFor`, review |
| Components and states (empty, loading, error) | catalogue + `PARITY_CHECKLIST.md` | `components/app` | `ui/` | guard tests |
| Patterns (page header kinds, filter bar, sheet, list reflow) | this file | yes | yes | review |
| Platform conventions | `tokens.json` `platform`, `ui/platform.ts` | yes | Android verified, iOS not | docs |
| Design tool handoff | `packages/tokens/tokens.dtcg.json` (W3C Design Tokens, Figma-importable) | n/a | n/a | staleness test |
| Content and voice (sentence case, "Player props", no jargon, empty-state copy pattern: what is missing + what to do) | this section | yes | yes | review |
| Governance (changelog entry per change, parity checklist, guard tests, OTA classification) | `DESIGN_SYSTEM_CHANGELOG.md`, `scripts/ota-check.mjs` | yes | yes | CI |
| Not built | illustration style, sound, a second theme (light), a Figma component library | | | |

### Platform conventions (one design, three native idioms)

Same tokens, same jobs; the idiom of the platform decides the feel. Values live in `tokens.json` → `platform` and `mobile/src/ui/platform.ts`.

| Concern | Web | iOS | Android |
| --- | --- | --- | --- |
| Touch target | 44 px comfortable | 44 pt (HIG) | 48 dp (Material); `hitSlopFor(w, h)` tops a smaller drawing up |
| Press feedback | `:active` scale 0.97, 120 ms; hover tint | `Press` scale 0.97, 120 ms (UI thread) | Same scale on compact controls; full-width rows get Material ripple (`RIPPLE`) |
| Selection feedback | colour / thumb transition | `Haptics.selectionAsync` on chip, tab, segment | Same (system haptic) |
| Text | Satoshi / Barlow Condensed, `rem` zoom | Same faces; width-fit under 375 | Same + `includeFontPadding: false`, greedy line breaking (`ui/text.tsx`) |
| Shadow / elevation | `--shadow-*` | `shadow*` | `elevation` (shadow props are ignored) |
| Chrome | Header + sidebar at `lg`, floating dock on phone | Floating `TabBar` | Same floating `TabBar` |
| Lists | DOM scroll | FlashList | FlashList |
| Motion | `motion/react` springs, CSS transitions | Reanimated 4 springs / CSS transitions on the UI thread | Same; only transform + opacity; no layout animation in list rows |

### Motion map (interaction → implementation)

| Interaction | Web | App |
| --- | --- | --- |
| Chip / tab switch | `PillGroup` `layoutId` spring glide | `Chips` colour fade 150 ms; `LineTabs` underline spring glide (twin) |
| Segmented | thumb spring + drag | `Segmented` thumb springs (`spring.settle`), can be dragged and snaps on release; label brightness follows the thumb (maths in `ui/tab-strip-math`) |
| Chip / capsule strips | sliding pill + auto-centre | `TabStrip` (`ui/tab-strip.tsx`): one accent pill springs between `Chips` / `CapsuleTabs`, the row scrolls to centre the chosen one |
| Page sections | swipe | player page: horizontal swipe on the content moves between Lines / Game log / Splits (`workletSwipeTarget`) |
| Number change | `AnimatedNumber` / `Tick` 450 ms flash | `Tick` roll + 450 ms wash, `CountUp` |
| Press | `:active` scale | `Press` |
| Entrance | `motion` fade-up | `Rise` / `enter` (first rows only), `Appear` over the loader |
| Account | header account button | `AppHeader` (`ui/brand`) round button left of Search: signed out opens the sign-in sheet, signed in opens `AccountSheet` (`ui/account-sheet`: email, Saved lines, Sign out) |
| Live | pulsing dot | `LiveDot` (`ui/live-pulse`; ring schedule in `ui/live-pulse-rings`): two staggered rings spread from the dot and fade, CSS animation on the UI thread, dot alone with reduced motion. Adapted from Solarin Johnson's "Online Pulse" (no licence file; used on the owner's decision, credit comment in the file). Used by `StatusLabel` (fixture card, match header) and the live strip |
| Loading | skeleton pulse | The graph loader (`Working` → `BrandLoader`) for pages and lists; small inline `Spinner` (`Button busy`) and `DotsLoader` |
| Reduce motion | `useReducedMotion` | `useReducedMotion` / `ReduceMotion.System` everywhere |

**Decision rule**

1. Name the **job** once (e.g. “dense numeric stats table”).
2. Implement on **web** with phone / `md` / `lg+` behaviour where it matters.
3. **App:** if RN-compatible (or a thin reimplementation of the same API), add the mirror.
4. If not → design a **native twin**; mark the pair in the compatibility map below.

Reuse → extend → create (and create a native twin when web cannot run on RN).

---

## Web design system

**Home:** `site/packages/tokens` + `site/src/index.css` + shadcn `components/ui/*` + product chrome in `components/app/*` and `components/layout/*`.

### Catalogue (use-when)

| Job | Component | Use when |
| --- | --- | --- |
| Page title / crumbs | `PageTitle`, `Crumbs` | Drill-in and desktop hierarchy |
| Entity hero | `EntityHero` | Player / team / league / venue identity strip |
| Page atmosphere / hero wash | `HeroWash` (+ `engine/entity-accents.js`) | Hero-bound wash on player/team (scrolls with identity); elevated canvas everywhere |
| Page header (shell) | layout `Header` + `TabTitle` | Top chrome; tab pages (except Fixtures) put the title in the bar via `TabTitle` / `HeaderActions` — app twin is `AppHeader title=` |
| Empty section | `EmptyState` | Any list / unknown / error that can be empty — **not** `EmptyNote` (deprecated alias only); `art` picks the ghost drawn above the title, `action` is the one way on; a route-level empty state passes `titleAs="h1"` so the 404 keeps a real heading |
| 404 | `EmptyState` in `App.tsx` | Catch-all `*` route |
| Forms | `LiveForm`, `Field`, `Segmented` (`forms.tsx`) | Pair tool, contact-ish inputs, live filters |
| Metric / stat tile | `Metric`, `StatTile`, `StatGridCards` | Glance figures on Player / Odds / ResultView |
| Sticky filter band | `StickyFilterBand` (+ `useHeaderFlush(true)` when flush) | Web sticky chip recipe. **App does not mirror it 1:1** — Player uses BlurBar; Props filters scroll in FlashList header; Fixture CapsuleTabs scroll (sticky fights absolute BlurBar); Ground sticks only the short section control; Fancy detail keeps MatchHeader + scrolling filters |
| Detail board | `DetailSplit`, `StickyPanel` | Player / Match Fancy / Ground chart + sticky Lines rail at `lg+` (game log stays in bottom tabs) |
| Card directory | `CardGrid` | Fancy list — 1 → 2 (`md`) → 3 (`xl`) |
| Filter rows | `FilterBar` + `ChipRow` (`components/app/filter-bar.tsx`) | The only way to lay out a chip row on a page: gutter, 10 px gaps, the one button at the right, applied filters with Clear all, and `sticky` for the band under the header. A page passes chips and handlers, never spacing. Every chip and button in it is the control height (36 px) |
| Chips / filters | `Chip`, `PillGroup`, `PillTabs`, `ScreenerFilters` | Format, scope, section tabs, screener; `PillTabs` = `PillGroup sub` over panels, same track and thumb, with a `filters` slot for the page's `FilterBar` |
| Active filter chip | screener / ground filter dismissibles | Clearable “on” filters |
| Dense stats table | `DataTable` (`bleed`, `TABLE_HEAD`; `sortValues` = tap-to-sort headers with a turning arrow, `onRowPress`; pure maths `ui/table-sort.ts`) | Player Lines / Splits / When it hits / Research; ResultView |
| Book quotes table | `BookTable` / odds rows | Next-match / priced books; app twin `mobile/src/ui/book-table.tsx` |
| Side book (face price) | `SideBook` + `pricedFromBooks` (`line-ladder.tsx`) | Player / Fancy face Over·Under; app twin `mobile/src/ui/side-book.tsx` |
| Look-back windows | Player L5…ALL row | App `WindowPills` hairline band (same job) |
| Line ladder (priced) | Player sticky table + `LadderRow` | Book-priced player lines |
| Research ladder | `LadderTable` | Unpriced research tab |
| Game log list | bleed `ul` + `min-h-row` | Player game history |
| Heat grid | `GridTable` in `Card` | Fixture grid widget (not full-bleed); the team page uses the squad list instead |
| Motion bits | `useSeen`, `Grow`, `Ring`, `Panel` (`motion-bits.tsx`) | Web: fills that grow and rings that sweep once on screen; the rising chart card. Reduced motion shows the end state. |
| Player charts | `SplitBars`, `LiftChart`, `GameLog` (`player-charts.tsx`), `StackedColumns` (`compare-bars.tsx`) | Web player page: average by split against the line, lift of other props, a bar per game, phase runs per innings. |
| Player panels | `StatCell`, `HitRing`, `PriceList` (`player-panels.tsx`) | Web player page: the figure strip, the cleared-out-of-played ring, and one price row per book and line. |
| Comparison bars | `CompareBars`, `StackedBars` (`compare-bars.tsx`) | Web: phase runs (stacked), pace/spin, LHB/RHB and phase record (per-row bars). Shades of ink, never hit / miss colours; a bar is scaled only against its own row or unit. |
| Phase heat (app) | `mobile/src/ui/heat-grid.tsx` | App only until the bars are ported: 2-D token heat via `relativeHeat`. |
| Squad list | `SquadList` (app) / `Squad` (site) | Team page: role chips with counts (All / Bat / Bowl / AR) over player rows (avatar, name, role); logic in `engine/squad.js` |
| List / competition row | list rows on Competitions / Saved | Directory navigation |
| Scorecard | live board scorecard | Fixture live / final card |
| Charts | `chart.tsx` bars; `HitRateCurve` (`hit-rate-curve.tsx`, engine `hitRateCurve` in `windows.js`) for hit rate across lines from the same entries; app `charts.tsx` adds a scrub crosshair (dashed vertical cursor snapped to the bar, dashed horizontal cursor with value, readout chip; maths in `chart-scrub.ts`, adapted from Candillon's Coinbase Pro chart, MIT; bars glide to a new height on the settle spring, adapted from Enzo Manuel Mangano's Miles bar chart, custom licence); app twin `ui/hit-rate-curve.tsx`; innings Manhattan + worm in `innings-charts.tsx` / app `ui/innings-charts.tsx` (engine `innings-charts.js`); chase `WinProbPlot` in `win-prob.tsx` / app `ui/win-prob.tsx` (engine `chase-state.js`) | Player + ResultView histograms; player hit-rate-by-line curve; fixture Innings tab; fixture Ground win probability |
| Dismissal mix | `DismissalMix` in `viz.tsx` (donut ≥3 slices with every kind named beside it, bars otherwise); app twin `charts.tsx`; maths `engine/how-out.js` | Player how-out / bowler-credited kinds. `k=-1` → “not recorded” |
| Contact mailto | `Contact` Card + mailto CTA | Support surface |
| Legal doc | `Legal` pages | Privacy / terms / disclaimer |
| Cards / panels | `Card`, `Panel`, `FixtureCard` | Match surfaces, reference blocks — **not** around bleed stats tables |
| Skeletons | `skeletons.tsx` | Route-shaped loading |
| Sheets / drawers | shadcn `Sheet` | Filters, game detail — not primary navigation |
| Tab bar / sidebar | `IosTabBar`, `AppSidebar` (sections + matches) | Shell chrome |
| Blog editorial layout | `BlogLayout`, `BlogArticleFrame`, `BlogCover`, `BlogSectionHeading`, `BlogKeyPoints`, `BlogReportList`, `BlogTipCallout`, `BlogDataTable` (`components/app/blog-editorial.tsx`) built on shadcn `Card`, `Button` and `Table`; `BlogPageSkeleton` in `skeletons.tsx`; scoped `.journal*` layout rules in `index.css` | Blog listing and article routes use the shared product dark tokens: green masthead and accents, elevated canvas, current report cards, a title-and-date list of every finished report, attributed tip callouts, flat data tables and a 900px desktop article. Report articles use full period prose, selected calls across tipsters, market context and every tipster's form with one supporting timeline table. Static blog loading shapes match the report index. No sample articles, category tabs, view-all link, sidebar or ads. Catalogue preview under Data. |

See [Floating navigation dock](#floating-navigation-dock) for the shared app and mobile web behavior.
| Star / save | `star.tsx` (Heroicons) | Saved props / players / teams |
| Ads | `AdSlot` | Catalogue cleared; remount when remapped; empty = no layout |
| Direct sponsor | `SponsorBanner` | Sponsor's own brand, scoped to its CSS file; always "Sponsored · 18+"; hidden = no layout |

### Responsive variants

| Breakpoint | Role |
| --- | --- |
| default (phone) | Single column, bottom tab bar, edge bleed on stats tables, sheets for filters |
| `md` (768+) | Wider gutters; some two-column glances |
| `lg` (1024+) | Sidebar nav; `DetailSplit` + `StickyPanel` (asymmetric chart \| Lines rail); Fancy `CardGrid`; Fixture Form two teams; `lg:mx-0` ends table bleed |

Details per surface: [Endpoint matrix (web)](#endpoint-matrix-web).

### Surfaces and chrome (no glass)

The web has one surface rule: **opaque, token-backed layers**. It uses no backdrop blur (`backdrop-filter`, `backdrop-blur-*`, `backdrop-saturate-*`) anywhere; `design-tokens.test.ts` fails on a new one.

| Job | Recipe | Token |
| --- | --- | --- |
| Menus, dialogs, sheets, popovers, toasts, account menu | `overlay-surface` | `--popover` + 0.5px inset `--hairline` |
| Header and `StickyFilterBand` once content is underneath | `chrome-bar` | `--background` (page-tinted on entity pages) |
| Header flush with a card (`useHeaderFlush`) | `bg-card` | `--card` |
| Desktop sidebar | transparent over the canvas | `--background` |
| Phone dock | opaque capsule | `--card` + `--hairline` + shadow |
| Journal header | solid ink | `#0c0c0e` |

Cleared chrome at rest on a tinted entity page is allowed and turns solid on scroll; it is transparency, not blur. Alpha is for tints (chips, heat cells, hover fills), never for a surface that content scrolls under.

### Layer order and responsive guards

Web layers are fixed: sticky filter band `z-30`, header `z-50`, floating dock `z-60`, overlay `z-70`. Every portaled overlay — dialog, sheet, popover, dropdown, select, tooltip — uses the shared `overlay-layer` utility, so it is never behind the dock (this is the bug where the Saved sign-in/search dialog and the tab bar fought for the bottom of the screen). Dialog and sheet overlays use the same layer as their panel.

Fields are at least `1rem` on `(pointer: coarse)` (before: `select` 13px and inputs 14px at `md+`, which made iOS Safari zoom the page on focus). The rule is capability-based, not a width guess, so a mouse-driven narrow window keeps the denser desktop controls. Pages must not disable zoom.

Heat cells put the token-colour wash in the background and the number in `text-foreground`. A tinted fill such as `bg-primary/45` or `bg-miss/45` must not also colour the value: the stronger the wash, the lower that contrast becomes (and a page tint changes the surface underneath). `miss` is `#ff6b6b` (7.0:1 on the canvas, 6.1:1 on card); solid miss fills keep dark ink.

### Stats-table headers and bleed

| Recipe | Classes | Use when |
| --- | --- | --- |
| `TABLE_HEAD` | `label-cap text-footnote` | Props, ResultView, Markets/Simple, Match Fancy ladder, team ladders, ground ladders |
| `BOARD_HEAD` | `label-cap text-caption` | League leaderboards inside cards ([tournament-stats.tsx](../site/src/components/app/tournament-stats.tsx)) — denser, **not** full-bleed |

Phone bleed: `-mx-gutter border-y border-hairline`. From `lg`: `lg:mx-0`. Constants in `components/app/page.tsx` (`TABLE_HEAD` / `TABLE_BLEED`). See docs/SITE.md “Stats tables”.

---

## App design system

**Home:** `mobile/src/ui/*` + Expo Router screens in `mobile/src/app`. Tokens from the same `tokens.json` (colours as-is; space / type / radius / control derived; `tint` for heat / chip washes).

### Catalogue

| Job | Component | Kind |
| --- | --- | --- |
| Empty state | `ui/empty-state` | Mirror — required on unknown / error / empty drill-ins |
| Chips / filters | `Chips`, `ActiveChip`, `ChoiceChip`, `CapsuleTabs` | Compatible contract |
| Dense DataTable | `ui/data-table` (`bleed`, head = `type.footnote` + `cap`) | **Native twin** (flex rows, not HTML table) |
| Phase heat | `ui/heat-grid` (`HeatGrid`) | Twin of web `HeatGrid` — 2-D token heat via `rateStep` / `tint` |
| Game log list | `Bleed` + press rows | Twin of web list |
| Page loading | `ui/brand-loader` | Native-exclusive: the graph loader, no skeletons |
| Segmented control | `Segmented` (JS twin; the thumb is system glass on iOS 26; draggable, spring thumb, idea from Enzo Manuel Mangano's Custom Segmented Control, credit in file) | **Native-exclusive** |
| Toast | `ToastHost` (`mobile/src/ui/toast.tsx`) + `showToast` (`mobile/src/lib/toast-store.ts`): one transient message above the dock, on the card surface, polite live region | **Native-exclusive** (the site has no twin) |
| Glass surface | `Glass` / `GlassFill` / `useGlass` (`mobile/src/ui/glass.tsx`): iOS 26 system glass, solid `control-fill` + `control-ring` elsewhere | **Native-exclusive** (the site has no twin) |
| Frosted chrome | `Frost` / `FrostTarget` / `DockTarget` (`mobile/src/ui/frost.tsx`, `expo-blur`): behind the dock, the live pill and scrolled headers only, never behind rows of data. Solid on Android below 12 and in builds without the module | **Native-exclusive** |
| Brand loader | `BrandLoader` (`mobile/src/ui/brand-loader.tsx`): four green bars rising in turn, every page, list and pending score | Native-exclusive |
| Unpriced notice | `Unpriced` (`mobile/src/ui/unpriced.tsx`): no book has this stat; offers the stats that are priced | **Native-exclusive** |
| Page tint | `PageAtmosphere accent` + `ui/page-tint.ts` (maths imported from `site/src/lib/page-tint.ts`): player and team pages with a curated side colour; no gradient on top | Twin of the site |
| Line wheel | `LineStepper` `onSet` → `PickerSheet` + `Wheel` (`ui/sheet.tsx`, `ui/wheel.tsx`, `lib/line-options.ts`) | Tap the line to pick any line on a snapping wheel (tick on every row); the sheet is the Filters sheet's head, padding and one full-width action. **Native-exclusive** |
| Bottom sheet | `Sheet`, `SheetHead`, `FilterSheet`, `PickerSheet` (`ui/sheet.tsx`) | One panel: `card` surface, continuous corners, hairline ring, visible grabber (drag down to close), centred title with round close (`SheetHead`, also the full-screen screener sheet's head). Mechanics adapted from Enzo Manuel Mangano's scrollable and stacked bottom sheets (credited in the file). A sheet opened inside another stacks: the lower one steps back 5% and leaves a 35 pt strip, the upper has no extra scrim. **Native-exclusive** |
| Live strip | `LiveStrip` (`mobile/src/ui/live-strip.tsx`, model `lib/live-strip.ts`) over `MiniPlayer` (`mobile/src/ui/mini-player.tsx`, maths `mini-player-math.ts`) | Pill above the dock with the first live match and both scores (`+N` for the rest); a tap morphs it into a compact panel listing every match in play (rows open the fixture), a drag down or a tap outside folds it back. One shared progress value, after Enzo Manuel Mangano's Expandable Mini Player. Glass on iOS 26, card surface elsewhere; absent when nothing is in play. **Native-exclusive** |
| Tab quick actions | `TabPopover` (`mobile/src/ui/tab-popover.tsx`, actions in `lib/quick-actions.ts`) | Long-press a tab: a small panel rises out of the dock (Fixtures: In play / Pre-match; Player props: Today); picking one opens the tab and sets its phase or day. Glass on iOS 26, card surface elsewhere. **Native-exclusive** |
| Back history menu | `BackHistoryHost` (`mobile/src/ui/back-history-menu.tsx`, registry `mobile/src/lib/back-history.ts`) on `RoundButton` `onLongPress`, drawn with `TabPopover` | Hold the round back button on a drill-in page (player, match, team, league, ground): a small panel under it lists the pages behind this one (titles the pages give `PageHeader`; a tab starts the list afresh; at most 8); picking one goes back that many pages in one move. A tap is the ordinary back. Nothing behind it, nothing opens. **Native-exclusive** |
| Tab bar | Floating `TabBar` (`mobile/src/components/tab-bar.tsx`); its surface is system Liquid Glass on iOS 26 (`ui/glass.tsx`), solid tint elsewhere; a sliding lens (clear glass on iOS 26, primary tint elsewhere) marks the active tab; folding into the icon scales strip and icon with the crossfade (`ui/tab-morph`, idea from Ritesh's Expandable Bottom Tabs) | **Native-exclusive** (web preview uses the same floating bar, solid) |
| Long lists | FlashList | **Native-exclusive** |
| Sticky chrome | `BlurBar merge` + `useChromeScrim` / `ChromeScrim` (clear at rest; frosted over the content on Android 12+ and iOS, solid page colour elsewhere; fades out below instead of a hairline) | **Native-exclusive** |
| Page header | `PageHeader` | Native chrome (unfilled; sits on `PageAtmosphere`) |
| Page header title motion | `useHeaderTitleFx` / `useHeaderSubFx` (`header-title-motion.ts`) | Bar title rises, scales 0.9 → 1 and fades in as the hero name scrolls away (y 40–120); subtitle trails (after arunabhverma/expo-header-animation) |
| Sticky bar surface | `ChromeScrim` (`ui/blur-bar`; progress in `header-title-motion.ts` `chromeProgress`) | **Native-exclusive**: clear at rest, filled after 36 pt of scroll with `Frost` (or the solid page colour), with a short fade below |
| Page atmosphere | `ui/page-atmosphere` | Elevated canvas on stack pages + `EntityHeroWash` in scroll hero (web `HeroWash` twin) |
| Accordion | `ui/accordion` (motion maths in `ui/accordion-motion`) | Twin of filters/splits. App motion adapted from William Candillon's Accordion (MIT): springs open (`spring.settle`), eases shut, chevron turns on the UI thread. Player page also collapses "Matchup history" (flush, closed) |
| Bottom sheet | `ui/sheet` (`Sheet`, `SheetBackdrop`, `Grabber`, `FilterSheet`, `FilterSection`) | **Native-exclusive**: the one sheet shell (filters), drag-down to close via `sheet-rule.ts`; never a hand-built `Modal` |
| Toast | `ui/toast` (`ToastProvider` mounted once in the root layout, `toast("Saved")` / `useToast()`); queue, dedupe and timing in `lib/toast-queue.ts` | **Native-exclusive**: one solid card above the tab bar, newest in front, swipe to dismiss, `spring.settle`; adapted from Enzo Manuel Mangano's Toast (credit in the file). Used for saving / removing a line; never a hand-built banner or `Modal` |
| Button | `ui/button` (`Button`: primary / secondary, md at the platform touch height, sm at the control height) | Web twin: `components/ui/button.tsx`; never style a `Press` into a button |
| Search box | `ui/search-field` (`SearchField`) | One box for Search and Competitions |
| Header search | `ui/header-search` (`HeaderSearch`, geometry in `search-expand.ts`) | **Native-exclusive**: the header's round search button grows into a field with Cancel, the title fades, the keyboard opens; submit opens `/search?q=` (results stay on the Search screen). Shape after Konstantinos Efkarpidis' iOS Search Bar (MIT) |
| Filters button | `ui/chips` (`FilterButton`: icon, label, active-count badge) | Web twin: `FilterButton` in `components/app/chip.tsx`; one per page, beside the chip row. Fixture Props, Match Fancy, Player props and Grid use the shared `filterBar` styles with flush chips |
| Choice latency | `lib/use-choice` (`useChoice`) | Every chip, tab and segmented control highlights in the tap's own frame and runs the real change as a transition |
| List reflow | `ui/motion` (`Reflow`) | Short lists whose order or membership changes (Saved, market overview): rows glide, a removed row fades. Web twin: `ReflowGroup` / `ReflowItem`. Not for virtualized lists |
| Round icon button | `ui/round-button` (`RoundButton`) | Native chrome: back, search, account, share, close; web twin is the header icon button |
| Swipe to save | `ui/swipe-save-row` (`SwipeSave`; pure thresholds in `ui/swipe-save`) | **Native-exclusive**: wraps the one `PropRow` (Props tab, fixture Props, Hot); Gesture Handler `ReanimatedSwipeable`, left swipe reveals Save, release past 55% saves via `addSaved` and snaps back with a haptic. The icon grows in with the swipe and pops at the threshold (`iconScale`, `POP_SCALE`). Adapted from Hewad Mubariz's "Swipeable Rows" and "Micro Swipe Actions" (credit comment in the file). Web has the star |
| Holo tilt | `ui/holo-tilt-card` (`HoloTilt`; pure maths in `ui/holo-tilt`) | **Native-exclusive**, opt-in via `FixtureCard holo`: only the first card of the In play rail. Hold ~220 ms then drag: the card leans up to 7° (perspective + rotateX/rotateY) and a diagonal `expo-linear-gradient` sheen slides across, springing flat with `spring.settle` on release. The pan activates only after the hold, so the rail still scrolls and a tap still opens the match. Off with reduced motion. Adapted from Enzo Manuel Mangano's "Threads Holo Ticket" (credit comment in the file); no Skia, blur or sensors |
| Fluid rail | `ui/fluid-rail` (`useFluidScroll`, `FluidItem`; pure maths in `ui/fluid-carousel`) | **Native-exclusive**, the Fixtures tab rail: one shared scroll offset on the UI thread, each card reads its own slot distance from it; the neighbours of the focused card ease to 0.94 scale / 0.62 opacity and drift 4% of a slot toward it (transform + opacity only, the `FixtureCard` and its `HoloTilt` are untouched, order and snap unchanged). Off with reduced motion. Adapted from William Candillon's "Fluid" carousel (MIT, credit comment in the file): his per-slide `progress` from the scroll offset; he morphs an SVG blob, we ease the card |
| Animated toolbar | `ui/animated-toolbar` (`AnimatedToolbar`; pure maths in `ui/toolbar-slots`) | **Native-exclusive**, the player page header's two actions (save, share) as one row of `RoundButton`s. Tap works as before; hold ~200 ms then slide and the button under the finger opens leftwards into a labelled primary pill (scale 1.2, icon back to 0.8, title fades in, `spring.settle` / `duration.base`), a haptic tick on each new button, and lifting the finger on one runs its action. Static with reduced motion. Adapted from Aashu Dubey's "Animated Toolbar" (MIT, credit comment in the file); his list scrolling and iOS rubber-banding are left out |
| Expandable FAB | `ui/expandable-fab` (`ExpandableFab`, actions as `FabAction[]`; sizing and share text in `ui/expandable-fab-layout`) | **Native-exclusive**, Saved lines page only (Share list / Clear all), bottom-right above the safe area, hidden while the list is empty. A round `color.primary` button grows (width, height, corner radius together, `spring.settle`) into a card of rows and folds back; a transparent backdrop closes it, reduced motion snaps. Not a global FAB: other pages keep their own controls. Adapted from Hewad Mubariz's "Expandable FAB" (credit comment in the file; no upstream licence file) |
| One line chart | `ui/line-plot` (`LinePlot`); web twin `components/app/line-plot.tsx`; maths in engine `smooth-line.js` (tested) | **Shared look, web and app.** Odds / session / run-line movement (`MoveChart`) and the Tips units curve (`PnlCurve`): a smooth monotone cubic (never overshoots) through real points with a gradient fill, faint rails with left/right captions when labeled (`MoveChart`: high, mean, low; units: zero when the curve reaches it, else the level the latest 100 tips started from), reveal left to right; touch snaps to the nearest point with a ringed dot, and the card's own figures read that moment. Any new line graph uses it. |
| Card stack | `ui/wallet-stack` (`WalletStack`; layout maths in `ui/wallet-layout`) | **Native-exclusive**: the Saved lines page (`app/saved.tsx`, from the star in the Props header). Cards overlap with a strip of each showing; tap opens one to the top with its actions, cards above fade behind, cards below drop off; tap or drag down closes. Adapted from Maxim Kachurin's Apple Wallet screen (no licence file; used with the owner's decision and a credit comment). Every card is mounted, so it is for tens of cards. Web keeps its Saved list |
| Shimmer text | `ui/shimmer-text` (`ShimmerText`; pure maths in `ui/shimmer-band.ts`), used by `Working caption` | **Native-exclusive.** The caption of a long wait ("Scoring the day's lines…", "Scoring more lines…", "Reading the players' games…") with light sweeping across its letters, above the unchanged skeleton rows. The text is drawn three times (muted, mid, bright), the last two inside clipping windows that slide while the copy slides the other way: one shared value on the UI thread, transform only, no shader, no mask, no blur. Plain muted caption with reduce motion on. Adapted from "AI Shimmer" by Blazej Kustra (MIT, react-native-effects; the credit is at the top of the file). |
| Grouped / stacked bars | `ui/stack-bars` (`StackBars`; layout maths in `ui/stack-bars-layout`) | **Native-exclusive**: the player page Splits tab, above each split's table (first 8 rows with an Over share). One set of bars, Over (`hit`) and Under (`miss`), moves between grouped (a pair per row) and stacked (one bar per row) on a `Segmented` Group / Stack switch. Same numbers as the table (`pOver`, under = 1 - over). Adapted from Konstantinos Efkarpidis's "Group Stack Charts" (no licence file; used with the owner's decision and a credit comment). Web keeps the table |

Screens declare which app-DS pieces they use; never import DOM/shadcn into Expo.

**Discarded:** `coming-soon.tsx` removed (unused). Do not reintroduce.

---

## Status marks (one recipe)

Every LIVE / In play line / session / VOID / Not in XI / Hit / Miss / Open mark is `StatusLabel` (web `components/app/status-label.tsx`, app `mobile/src/ui/status-label.tsx`). Never hand-write a coloured span or Text, and do not use `Badge` for a status. Pick a **tone** (meaning) and a **surface** (how it is drawn):

| Tone | Colour | Typical copy |
| --- | --- | --- |
| `live` | red | LIVE / Live |
| `inPlay` | red | In play line |
| `session`, `pending` | amber | Stumps, Lunch, Drinks, Innings break · Open |
| `void` | grey ("did not play"); its grid cell gets a grey wash | VOID |
| `hit`, `miss` | primary, red | Won / Hit, Lost / Miss |
| `muted` | grey | Final, Started, Upcoming, Not in XI, DNP |

| Surface | Use |
| --- | --- |
| `plain` | caption text |
| `soft` | coloured caption beside a name or in a header (`InPlayBadge`, tip status, scoreboard LIVE) — no background or border |
| `outline` | coloured caption in a table / graph slot (VOID, Not in XI) — no background or border |
| `dot` | pulse + text on a card / rail |

A new status = a new tone (or surface) here, with the web + app twins, the `/design-system` matrix and a changelog line in the same PR — not a one-off component.

## Compatibility map

| Job | Web | App |
| --- | --- | --- |
| Empty state | `EmptyState` | `mobile/src/ui/empty-state` (compatible) |
| Failed load with retry | `ErrorState` (app) | `mobile/src/ui/empty-state`: `EmptyState` plus a "Try again" button; web uses the page's own retry |
| Day filter | `DateStrip` | `DateStrip` (shared calendar labels, native press and selection feedback) |
| Chips / filters | `Chip` / `PillGroup` / `PillTabs` | `Chips` / `ActiveChip` / `ChoiceChip` / Capsule |
| Sticky filter band | `StickyFilterBand` (+ flush header) | **Native-designed** — `BlurBar merge` (Player + Fixture); list/header scroll (Props / Fancy); short sticky section only (Ground); no blind web sticky under BlurBar |
| Fixture scoreboard shell | `-mx-gutter bg-card border-b` | `scoreShell` + flush accordion / live strip — **twin** |
| Dense DataTable | `DataTable` (DOM) | Native `DataTable` flex rows — **twin** |
| Game log | bleed list | bleed list — **twin** |
| Loading | CSS skeleton shapes | graph loader | Different by choice |
| Segmented control | PillGroup / Tabs | **Native-exclusive** JS `Segmented` |
| Tab bar | IosTabBar / sidebar | Floating `TabBar` |
| Lists (long) | DOM scroll | **Native-exclusive** FlashList |
| Sticky chrome | `BlurBar merge` + `useChromeScrim` / `ChromeScrim` (clear at rest; frosted over the content on Android 12+ and iOS, solid page colour elsewhere; fades out below instead of a hairline) | **Native-exclusive** |
| Sheets | Radix Sheet | Native form sheet / RN modal |
| Entity hero / header | `EntityHero` / `PageTitle` | `PageHeader` on `PageAtmosphere` |
| Page atmosphere | `HeroWash` | `PageAtmosphere` + `EntityHeroWash` — twin |
| Forms | `LiveForm` / Field | Accordion + ChoiceChip / sheets |
| Metric / StatTile | `Metric` / `StatTile` | `Metric` in `data-table` |
| Contact | `/contact` (legal layout; linked by `SiteFooter`, not in the menus) | removed |
| Page footer | `SiteFooter` (every page but admin and sign-in return; columns in `FOOTER_NAV`) | — (web-only) |
| Legal / Tools / Odds / Glossary | web-only | **Web-only on purpose** (no twins yet) |
| Ask LLM UI | removed (`/ask` → `/`) | — |
| ResultView | `/pair`, team markets | — (web-only) |
| Ads | `AdSlot` | — (web-only; catalogue cleared) |
| Direct sponsor | `SponsorBanner` | — (web-only) |

When adding a web-only widget the app also needs, design the twin here first; do not force the web component into Metro.

**Filled:** dense `DataTable` + `Bleed` / `TABLE_BLEED` across Player, ResultView, Markets, Simple, team/league/ground/fancy; space/type/radius/control via `remPx`. Segmented, FlashList and BlurBar stay native-exclusive.

---

## Endpoint matrix (web)

Full `App.tsx` route checklist:

| Route | Status | Notes |
| --- | --- | --- |
| `/` | Aligned | Home rail |
| `/fixture/*` (+ fancy / ground / scorecard) | Aligned | Props / Fancy / Grid / Trends |
| `/leagues`, `/league/:id` | Aligned | Boards + markets |
| `/props`, `/fancy` | Aligned | Screener lists |
| `/player/:id` | Aligned | Bleed tables + EmptyState |
| `/umpire/:id` · `/umpires` | Aligned | StatTile strip + honest DRS EmptyState (app `umpire/[id]`) |
| `/teams`, `/team/:id` | Aligned | Directory bleed; detail uses EntityHero, section tabs (Squad / Markets / Top batter), format chips only when the team has more than one format, and the squad list |
| `/venue/:id` | Aligned | Ground |
| `/competitions` | Aligned | Shared directory search, result rows and EmptyState |
| `/pair` | Aligned | ResultView host (not Ask); EmptyState idle; GOVERNED |
| `/tools`, `/odds`, `/glossary`, `/about`, `/players` | Secondary | Simple hub; tokens + EmptyState + PillGroup |
| `/trends` | Secondary | Tools-adjacent GridFilterBar |
| `/privacy-policy`, `/terms-of-use`, `/docs`, `/contact` | Secondary | Legal; GOVERNED |
| `/admin/ads` | Secondary | Admin; GOVERNED |
| `/auth/callback` | Infra | Auth only |
| `/design-system` | Catalogue | Living DS page; noindex |
| `*` | Aligned | EmptyState 404 |
| `/ask`, `/saved` | Redirect | → `/` — removed from chrome |

| Surface | Phone | `md` | `lg+` | Stats tables |
| --- | --- | --- | --- | --- |
| Home rail | Snap cards, tab bar | Same | Sidebar + rail above full-width props | — |
| Player stats | Chart-first; `HitRateCurve` under ChartBars; O/U meters + `SideBook`/`BookTable`; quiet `WindowPills`; Lines \| Game log \| Splits \| When it hits; no Alt lines / At a glance / phone gauge | Same | `DetailSplit` + sticky Lines; Game log / Splits / When it hits tabs | `TABLE_HEAD` + bleed |
| ResultView (`/pair`, team markets) | Bleed ladders / corr / log / splits | Same | Same | `TABLE_HEAD` + bleed |
| Markets (competition) | Bleed overview / teams / results | Same | Same | `TABLE_HEAD` + bleed |
| Directories (players, teams, venues, competitions) | Shared title, search and empty state | Same | Same | `TABLE_HEAD` + bleed where tabular |
| Team / venue | Grid + ResultView markets | Same | Same | ResultView bleed |
| Competitions / Leagues | Tournament boards in cards | Same | Multi-col boards | `BOARD_HEAD` inset |
| Screener / filters | Sheet | Sheet | Drawer-friendly width | — |
| Fancy / props lists | `PropLines` / `FancyLines` compact (`auto`) | Fancy `CardGrid`: phone edge-to-edge hairlines (`-mx-gutter` section); `md` FixtureCard panels; always compact | `/props` + fixture props dense from 54rem of row width; fixture Match Fancy from `lg` | — |
| Fixture | Scorecard card + chips | Same | Form two teams side-by-side; desktop back + crumbs | — |
| Match Fancy detail | Edge ladder + `TABLE_HEAD` | Same | `DetailSplit` + `StickyPanel` | `TABLE_HEAD` + bleed layout |
| Ground | Ladder / rates | Same | `DetailSplit` markets; matches stay stacked FixtureCards | bleed |
| Tools / Odds / Glossary / About / Players | Tokens + EmptyState | Same | Same | Odds StatTile; Teams PillGroup |
| Legal | PageTitle + prose | Same | Same | — |
| 404 | EmptyState | Same | Same | — |

---

## Screen matrix (app)

| Screen | App DS pieces |
| --- | --- |
| Home | FlashList / snap cards, EmptyState, graph loader, native tabs |
| Props / Fancy tabs | FlashList, EmptyState, prop / fancy row chrome |
| Leagues | EmptyState, league selector, tournament boards; schedule-only tournament shows its fixtures |
| Search | EmptyState |
| Competitions | EmptyState on search miss |
| Player | EmptyState unknown/error/filter miss; Segmented; DataTable `bleed`; `Bleed` game log; ChoiceChip filters; PageHeader |
| Fixture | EmptyState gone / FC / no props / grid miss; Match header; Segmented |
| Fancy market drill-in | PageHeader only (no extra crumb); MatchFancy; EmptyState if gone |
| Team | EmptyState unknown / market errors; DataTable `bleed`; GridFilters |
| League | EmptyState unknown; TournamentStats (or the schedule's fixtures when the data has no event yet); DataTable `bleed` |
| Ground / Venue | EmptyState; DataTable `bleed` |
| Info sheet | EmptyState when topic missing |
| Next match (on player) | DataTable `bleed` books; ChoiceChip NextFilters |

---

## Floating navigation dock

The phone dock groups Fixtures, Player props, Fancy and Leagues in a centered floating capsule. Tap a destination to open it, or swipe horizontally on the expanded dock to move one tab. When you scroll down past the first part of a screen, the dock collapses to the current tab’s icon at the bottom-left. Tap that icon, scroll back up, or return to the top to bring the full dock back. Desktop web uses the sidebar.

### Layout, input and motion

- Reserve the expanded dock’s clearance, including the bottom safe area, in both states. The last row can scroll above the dock, and changing the dock’s state leaves the list viewport steady.
- Keep the hidden controls out of touch, keyboard and screen-reader navigation. The compact button announces the current section and that it opens the tab list.
- The web animates the capsule’s CSS clip path. The app animates the position and width of a single SVG surface on Reanimated’s UI thread. Tab controls fade between states while the capsule stays visible. Reduced motion switches the capsule shape immediately and keeps a short fade for the controls.
- Apply collapse only to screens with an active destination. The design host shows the expanded dock as part of the sample product chrome. App detail pages render outside the tab navigator.

### Implementation and release

The web renders [IosTabBar](../site/src/components/layout/IosTabBar.tsx). The app renders [TabBar](../mobile/src/components/tab-bar.tsx) and observes the existing scroll stream through [the tab dock scroll hook](../mobile/src/components/tab-dock-scroll.tsx). Both use the same [scroll thresholds](../site/src/lib/tab-dock.ts). The app’s list recycling and pull-to-refresh continue to receive their scroll events.

To review a change, scroll a long list down and back up, reopen the compact icon by tapping it, switch tabs, and check that the last row clears the dock. Check reduced motion and the bottom safe area on both iOS and Android. This release uses the normal site deploy and the Expo production OTA channel for matching installed runtimes. The change shipped through [PR #350](https://github.com/dheerajgoel17/cricket-data/pull/350).

## Living catalogue (web)

**`/design-system`** (`site/src/pages/DesignSystem.tsx`) is the in-product reference: colour / type / space / motion swatches and live variants of buttons, chips, PillGroup / PillTabs, EmptyState, Note, StatTile, DataTable bleed, TeamBadge sizes, BookTable, LadderRow, forms, and icons. Opened at `/design-system` (catalogue host). `noindex` (UNLISTED); no ads; loads without waiting on `matches.json`.

When you add a product component job, show a Spec on that page and update the catalogue tables above.

## Links

* Tokens edit: `site/packages/tokens/tokens.json` → `cd site && npm run tokens`
* Living page: `/design-system`
* Component / token history: [DESIGN_SYSTEM_CHANGELOG.md](DESIGN_SYSTEM_CHANGELOG.md) (append on every shared UI change)
* Centralization (DS ↔ product, variants, merge checklist): `.cursor/rules/design-system-centralization.mdc`
* Site UI rules: docs/SITE.md (structure, type/spacing, ads)
* App rules: docs/MOBILE.md, `mobile/AGENTS.md`
* Agents index: AGENTS.md “Where to look”
* Enforcement: `site/src/lib/design-tokens.test.ts` (GOVERNED + EmptyNote/lucide bans); mobile empty-contract tests under `mobile/src/ui/`

### Standalone catalogue hosting

The catalogue boots independently on `design.fancy.cash` and uses a light documentation palette. Attach that hostname to the web deployment and configure its DNS using the deployment provider's records. Set `VITE_DESIGN_SYSTEM_HOST` at build time to use a different hostname. The legacy `/design-system` URL redirects to the public hostname and preserves section anchors. The token reference still describes the product's shared tokens.

**Layout:** catalogue chrome reuses the **product** shell — `Header` (GlobalSearch, Auth/Sign-in, Saved), shadcn `Sidebar*` (same recipe as `layout/Shell.tsx`), and `IosTabBar`. Docs content uses a wider inset (`px-6` → `lg:px-12`) than product phone gutters so stages are not flush to the rail. The design host boots `AuthProvider` + `DataProvider` + feed prefetch so search has matches/players. Catalogue paths (`/`, `/docs/*`, `/search`) stay local; Saved, tab destinations, and search entity hits hand off to the product origin (`VITE_SITE_URL` or `https://fancy.cash`) via `lib/design-host.ts`. Home hides the docs sidebar but keeps Header + tab bar. `design-light` sets `--sidebar*` for the light rail. Data & metrics includes a live `ChartBars` stage.

**Content column (docs article):** right pane is a shadcn / Atlaskit-style article, not a product drill-in. `DocsArticle` (`docs-article.tsx`) provides `DocsPageHeader` (H1 + lead + source chip), optional **When to use**, body stages, sticky **On this page** TOC (`xl+`), and `DocsPager` prev/next cards. Live demos use `PreviewFrame` (H2 anchor, Preview toolbar, tall centered canvas); `ExampleStage` remains an alias. Reference blocks use `DocPanel`. Search and 404 use `EmptyState`.

**Navigation:** topic tree in `SidebarGroup`s; Foundations / Components / Patterns / Resources via `NAV_LINKS`. Components lands on `/docs/components`.

**Motion page:** `/docs/motion` — live curve demos + PillGroup spring (500 / 38); reduced motion zeroes duration.


## Motion and headings (see docs/DESIGN_PLAN.md)
- Motion: import `EASE`, `T_FAST` (0.15 s), `T_ENTER` (0.25 s) from `site/src/lib/motion.ts`; never write a new duration or curve in a component; gate on reduced motion.
- Headings: page = `PageTitle` / `EntityHero` (display); section = `Section` (small-caps); item = body size, label weight. No other heading classes.
- Radii: `rounded-full` chips and avatars, `rounded-2xl` cards, `rounded-md` inputs, `--chip-radius` filter chips. `rounded-lg` / `rounded-xl` are retired.
