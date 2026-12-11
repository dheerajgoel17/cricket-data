# Sitewide design plan

Measured on the code (site/src/pages + components/app), not guessed. Each phase ships as one PR with tests, the catalogue and DESIGN_SYSTEM_CHANGELOG updated.

## Findings
| Area | Today | Target |
|---|---|---|
| Headings | 7+ classes on h1-h3 (`text-title font-emphasis`, `text-body font-label`, `text-body font-emphasis`, small-caps, ...) | Three roles: **page** (`PageTitle` / `EntityHero`, display), **section** (`Section`, small-caps), **item** (body, label weight). Nothing else. |
| Page wrappers | `gap-stack` 18, `gap-snug` 7, `gap-section` 7 | `gap-stack` between blocks, `gap-snug` inside one block |
| Surfaces | `bg-card` 58, `bg-secondary` 35, ring-hairline 21, border-hairline 21, edge-to-edge hairlines 11 | Lists and tables edge to edge (hairlines); cards only for a self-contained unit (fixture, tip, hero stat); form groups unboxed |
| Radii | full 116, 2xl 32, md 21, chip-radius 16, lg 13, xl 10 | full (chips, avatars), 2xl (cards), md (inputs), `--chip-radius`; lg / xl retired |
| Lists | table of links, card list, marketing cards (fixed: DirectoryList) | `DirectoryList` for every "pick one" page |
| Loading | skeletons on 17 files, plain "Loading..." text on admin pages and Ground weather | Skeleton with the layout of what it replaces; text only for admin |
| Motion | 22 files use motion; durations 0.25 / 0.3 / 0.35 / 0.6 / 0.7 and 150 / 200 ms | Two durations: 150 ms (feedback), 250 ms (enter / layout); one ease; all gated on reduced motion |
| Performance | main chunk 470 kB, DesignSystem 165 kB (own chunk) | no new eager imports; measure before and after each phase |

## Phases
1. **Primitives and headings.** One heading per role; `Panel` title to item size; admin pages on `PageTitle`; retire radius lg / xl on surfaces; form groups unboxed. Catalogue + changelog.
2. **Page migration.** Every page on the shared wrappers: Leagues, Player, Fixture header, Home rail headings, Tips, Markets, result views. Remaining boxed groups to hairline lists.
3. **Loading and motion.** Replace text loaders with skeletons; one motion token pair (150 / 250 ms, one ease) in a shared constant; remove ad hoc durations.
4. **Performance and QA.** Bundle sizes before / after, no layout shift on skeleton to content, phone / tablet / desktop pass, accessibility pass (focus rings, 44 px targets, reduced motion).

## Status
Phases 1 and 3 shipped (PR 547). Phase 2 (boxed groups to hairline blocks, text loaders to skeletons) and phase 4 (focus ring, reduced-motion audit: global `MotionConfig` + CSS already covers every motion use, bundle unchanged) shipped with this change.

Reference pass (marked): flat KPI bands (analytics dashboards), a count beside the section label (property-manager "Waiting on you 3"), loaders without a box. Sticky chip bands now end in a hairline. Review at 390 / 820 / 1280 done (Home, Props, Player, fixture header, Tips, Leagues); Player header spacing fixed. Kept on purpose: the Props day strip, match chips and prop chips (live status on the match chips is primary navigation; Filters already holds the same match choice), and the Tips record card (a self-contained unit).

Apple pass: separators inset to the text on DirectoryList and Props rows (iOS list convention). Already iOS-like and kept: floating tab bar, translucent sticky bands, segmented controls, press scale, 44 px targets.

Loading pass: measured a cold /props at 9.6 MB over 145 requests, ~7 MB of it player files scored for lines the published history had skipped (fixed). Still open: Leagues reads every player file (64) to build a season's leaderboards; it needs a per-edition aggregate from the data builder (a Python change), so it is a phase of its own. The desktop sidebar already tints only the icon of the active item; the phone tab bar tints icon and label, as iOS does.
