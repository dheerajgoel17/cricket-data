# Web UI responsive audit (2026-12-17)

A full-width pass over the web app at the phone, tablet and desktop breakpoints. It checks layout, focus, touch size, overlays, contrast and the shared components rather than only the common happy path.

## Coverage

- **Routes (34):** home, Player props, Fancy, Tips, Leagues, Competitions, a league, a player, a team, a ground, the fixture tabs (Props, Match Fancy, Preview, Innings, Toss, Odd/Even, Ground), completed fixture Props / Innings / Scorecard, Trends, Players / Teams / Umpires directories, an umpire, Pair, Odds, Glossary, About, Docs, Privacy and the 404.
- **Widths:** 320, 390, 768, 1024, 1440, 1920. The automated pass runs with a coarse pointer; the earlier fine-pointer pass covered 320–1440 as well.
- **Checks:** document and uncontained horizontal overflow, broken images, clipped controls, touch-target sizes, input font sizes, accessible names, keyboard focus on scrolling regions, `axe-core` WCAG 2 A/AA at 390 and 1280 (31 routes), plus scripted interactions: phase switch, dock collapse/expand, search and sign-in dialogs, Props/Player filter sheets, chart info popover, fixture tab switch and season-bar selection.
- The run used a local snapshot of the published data so results did not depend on network timing. No app data was changed. The browser harness was temporary and adds no runtime dependency.

## Repaired

- **Overlay layer:** dialogs (including global search and sign-in) and popovers were at z 50 while the phone dock was z 60, so the dock sat over the modal — visible and clickable above the scrim. Every portaled surface now uses the shared `overlay-layer` utility at z 70 (header 50, dock 60, sticky band 30).
- **Touch fields:** selects were 13px and some inputs 14px at `md+`, which makes iOS Safari zoom the page on focus. `(pointer: coarse)` fields are now 1rem; mouse-driven desktop controls keep the dense type scale.
- **Contrast:** `miss` moves from `#ff0000` to `#ff6b6b`; heat-grid values use foreground ink on the colour washes (the /45 and /20 green/red fills failed AA on both plain and tinted surfaces); selected segment counts no longer stack muted ink or opacity, and lost scores no longer dim with `opacity-60`. Player game-log marks also use AA ink.
- **Unconditional chip fade:** `PillGroup chips` had a permanent right-edge mask, even at widths where the row did not overflow. It is removed, matching the other horizontally scrolling rows; no last chip is dimmed without a reason.
- **Season chart:** the bar buttons were 17px wide at 390 inside a `role="img"` wrapper with focusable children. The wrapper is now a group, the bars have at least a 24px target and a local horizontal scroller; the active season still selects and the page never overflows.
- **Player phase heat:** last-eight innings were labelled by opponent only; two games against the same side produced duplicate rows and React keys. The label now carries the date.
- **Segmented phase switcher:** Home's In play / Pre-match / Completed control is the shared `PillGroup sub` radio group rather than tabs whose `aria-controls` pointed to panels that never exist. Counts inherit the active segment ink.
- **Accessibility details:** the line-moves scroller is keyboard-focusable; glossary filters have accessible names; inline legal links are underlined; the 404 and Fixture gone states expose real h1 headings and titles, and `EmptyState` accepts `titleAs` for route-level empties.
- Shared tokens, component tests, the design-system guide and the changelog are updated with these changes.

## Result

- **Layout:** 204 route × width runs — 0 document overflow, 0 uncontained overflow, 0 broken images, 0 inputs below 16px under a coarse pointer.
- **Accessibility:** axe reports no product-rule violations after the fixes. One repeated `aria-required-children` finding is an Ionic `ion-tab-bar` shadow-DOM artefact; Chromium's accessibility tree exposes a correct `tablist` with five `tab`s. This is documented rather than worked around in product code.
- **Interactions:** 19/19 scripted checks passed.
- **Tests/build:** `npm test`, `npm run build`, token generation check and the public-safety check pass in the site worktree.

## Not covered

Chromium device emulation only; no physical iOS/Android Safari run was available. Hover-only behaviour and real software-keyboard resize remain device checks.

## Post-deploy live-state follow-up

After merge, a live-data axe pass at 390/1280 found three states that the pre-match snapshot could not render: the selected Home match chip showed red/amber LIVE/session ink on the green action pill (1.52:1), the gold Australia scoreboard half's `text-white/75` "Yet to bat" label was 4.18:1, and the live-batter name links were 16.9px tall. Fixed by switching selected status ink to the action foreground, making the on-air dot follow current ink, raising scoreboard secondary ink to `/85`, and adding a 24px-tall link target. The existing route suite is green again after that targeted follow-up.
