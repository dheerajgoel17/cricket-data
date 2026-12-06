# Licence review of adopted app code (PR 476)

Status of every file in `mobile/src` that credits another author. "Code" means the file contains their code adapted; "idea" means only the idea is used and the code is ours. This repository is public, so putting someone's code in it is redistributing it.

## Safe with the credit kept (MIT)
Keep the credit; add each author's MIT notice to a `THIRD_PARTY_NOTICES.md` (copyright line from their repo).
| Author | Files | Use |
|---|---|---|
| William Candillon | `ui/accordion.tsx`, `ui/fluid-rail.tsx` (+ `fluid-carousel.ts`) | code |
| Blazej Kustra | `ui/shimmer-text.tsx`, `ui/spoiler.tsx` | code |
| Aashu Dubey | `ui/animated-toolbar.tsx`, `ui/toolbar-slots.ts` | code |
| Konstantinos Efkarpidis | `ui/header-search.tsx` (iOS Search Bar) | code |
| Ritesh (reacticx) | `ui/loader.tsx` (Spinner Arc, Pulsing Loader) | code |

## No licence file upstream (all rights reserved by default; needs the author's permission)
| Author | Files | Use |
|---|---|---|
| Hewad Mubariz | `ui/expandable-fab.tsx`, `ui/swipe-save-row.tsx` (+ micro swipe pop) | code |
| Solarin Johnson | `ui/live-pulse.tsx`, `ui/back-history-menu.tsx` | code |
| Arunabh Verma | `ui/header-title-motion.ts` | code |
| Maxim Kachurin | `ui/wallet-stack.tsx`, `ui/wallet-layout.ts` | code (choreography) |
| Konstantinos Efkarpidis | `ui/stack-bars.tsx` (Group Stack Charts) | code |
| Ritesh | `components/tab-bar.tsx` (strip/icon morph), `ui/tab-morph.ts` | adapted |
| Enzo Mangano (animate-with-reanimated) | `ui/segmented.tsx`, `ui/tab-strip.tsx`, `ui/tab-strip-math.ts` | idea only, code ours |

## Custom licence (Enzo Mangano, `enzomanuelmangano/demos`)
His LICENSE allows using and modifying components in apps but forbids redistributing the code or extracting components. A public repo redistributes the source, so these are the real risk:
`ui/steddy-line.tsx` / `.ts`, `ui/charts.tsx` (Miles bars), `ui/holo-tilt-card.tsx`, `ui/toast.tsx`, `ui/sheet.tsx`, `ui/mini-player.tsx`, `ui/wheel.tsx`, `ui/chart-scrub.ts`. (Check each file's own credit for whether it is code or idea.)

## Options per group
1. **Ask the author** (GitHub issue or email) for written permission, then record it in the file credit.
2. **Rewrite from the idea** (clean-room: describe the behaviour, write our own code), keep the credit as inspiration only.
3. **Remove** the component.

Recommended: MIT group stays; ask the no-licence authors (one message each) and rewrite the ones that do not answer before merge; rewrite or remove the Enzo group, since a public repo breaks his terms. The two components not mounted anywhere yet (Steddy graph, spoiler) are the cheapest to drop.
