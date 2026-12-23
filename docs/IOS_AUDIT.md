# iOS-feel audit (2026-12-11)

> **2026-12-21 update:** the web `material` glass was removed — web surfaces are solid now (see [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) “Surfaces and chrome”). This audit is the historical record of the 2026-12-11 pass.

Goal: the site and app feel like an iOS app (Apple Music is the reference), without a rebrand (green accent, Satoshi + Barlow Condensed stay unless decided below).

## Reference: a public Apple Music clone, sampled live

| Thing | Value |
| --- | --- |
| Canvas | `#1f1f1f`; sidebar is a material: `rgba(38,38,40,.6)` + `blur(16px) saturate(2.2)` |
| Text | 92% white primary, 64% secondary (two levels only) |
| Selected row | 5% white fill, 8 px radius, accent-coloured icon, no border |
| Section labels | 12 px / 600, secondary colour, sentence case |
| Large title | 34 px / 700, tight tracking |
| Floating player / dock | glass: `blur(60px) saturate(1.8)`, capsule |
| Artwork | 4-ish px radius lists, square-ish cards, round avatars |
| Font (its Android app) | SF Pro, one cut lighter than expected (titles 600, not 700); small sizes tracked looser, large sizes tighter |

### Entity pages (album / artist)

* Album: the whole page takes the artwork's dominant colour, muted and darkened (a green cover gives `rgb(75,80,74)`; a bright yellow one stays yellow), with a 0.3 s `background-color` ease. Foreground flips by luminance (dark text and translucent-black controls on light covers, white on dark). The primary button is a white capsule with black text; secondary round buttons are 6% fills.
* Artist: a full-bleed hero image (about 600 px) fading to the canvas with a gradient (`transparent 45%`, canvas at 70% by 80%, canvas at 100%); a 64 px / 700 name centred over it, a red round play button, pill notices in a 30% black fill.
* Decided and done: player and team pages re-theme the whole page from the side's colour (canvas, surfaces, secondary ink, primary action; curated, else crest or flag, else a fixed tone: `lib/page-tint.ts`, `lib/crest-color.ts`). The note below describes the earlier partial wash.
* Ours already has `HeroWash` + `entity-accents.js` (a partial wash that scrolls away). The difference to decide: tint the full page background on player and team pages (as the album does) or keep the partial wash.

## What was done (this PR, foundation)

* Tokens: `material`, `material-border`, `fill-field` (iOS tertiary fill), `switch-off`; utilities `material`, `large-title`; squircle corners where the browser supports `corner-shape`.
* shadcn primitives restyled (cascades to every use): Button (44 pt, filled / tinted / plain / gray, press scale 0.97, capsule icon buttons), Input / Textarea / Select (filled field, no outline), Switch (51x31), Checkbox (round), Tabs (iOS segmented control), Card (no border or shadow), Dialog / Sheet / Popover / Dropdown / Select menu (material blur, 14-24 px radii).

## Findings still open (ranked)

1. **Hard borders everywhere.** 179 `border-hairline` uses plus full-width header and tab rules. iOS separates with inset hairlines and spacing; headers go translucent and only show a hairline once content scrolls under them.
2. **No Large Title.** Tab pages put a small title in the bar. iOS: 34 pt Large Title under the nav bar that collapses to an inline title on scroll (`large-title` utility now exists; adopt in `PageTitle` / `TabTitle`).
3. **Grouped lists.** Props, Teams, Venues, Saved are flat full-bleed tables. iOS settings-style content uses inset grouped cards (16 px radius, 16 px side inset, inset separators) for non-dense lists; keep the bleed tables for dense stats only.
4. **Phase tabs (In play / Pre-match / Completed)** use an underlined tab strip; the iOS idiom is a segmented control (`Tabs` default is now one).
5. **Weights.** `emphasis` 700 is used for names, scores and prices. Apple Music uses Semibold (600) for titles. Decision needed: move `weight-emphasis` to 600 in `tokens.json` (web and app together).
6. **Font.** Satoshi is a brand choice; iOS devices render SF Pro for free via `-apple-system`. Decision needed: SF first on Apple platforms, Satoshi elsewhere (changes the look on every iPhone / Mac).
7. **Sidebar (desktop)** is solid; iOS / macOS sidebars are a material with a rounded 8 px selected row.
8. **Dock** is `blur(16px)` on a 85% card; align to the `material` recipe (blur 30-60, saturate 1.8) and add the pressed lens.
9. **Toasts (Sonner)** are rectangular cards; iOS is a capsule material.
10. **Motion.** Springs exist; page transitions are not iOS push / pop (slide 30% + dim), sheets lack drag-to-dismiss on web.
11. **Safe areas.** `viewport-fit=cover` and `env(safe-area-inset-*)` are used only by the dock; headers do not pad for the notch.
12. **Haptics / selection** exist in the app only; web has none (acceptable).
13. **Design-system catalogue** (`/design-system`) needs specs for Button variants, Switch, Segmented, Material.

## Method for the rest

Phase 2: header + Large Title + sidebar + dock material. Phase 3: grouped lists and segmented phase tabs per page (Home, Fixtures, Props, Fancy, Tips, Leagues, Player, Team, Venue, Saved). Phase 4: weights and font decisions, then the Expo app twin. Each phase gets screenshots and a changelog entry.
