# Mobile app plan (Android first): design and performance

One item at a time: build, test, install, check on the phone, then the next. An item is `done` only when it has been seen working on a device.
Status: `done` · `check` (built, not yet seen) · `part` · `todo` · `later` (owner asked to wait).

## 1. Every request, and where it stands
| # | Asked for | Status | Plan item |
|---|---|---|---|
| R1 | Feature and design parity with the web's last month | part | D1 to D8 |
| R2 | Android first over wireless debugging; iOS as well | part (iOS not run) | P6 |
| R3 | Bought articles open in an in-app browser; no ads or blog screens | check | T2 |
| R4 | Speed, fonts, design and animation on tabs and subpages | part | D, P |
| R5 | Tokens, spacing, roundness, components, alignment | part | D1 |
| R6 | Blur / glass to current guidance, with fallbacks per version, device and mode | part | D6, P6 |
| R7 | Delightful empty, error and "no book offers odds" states | check | D7 |
| R8 | Full design audit of the whole app | part | D1 to D8 |
| R9 | Smooth, fast scrolling and motion | part | P1 to P5 |
| R10 | Branded loader, no skeletons, centred and sized to its space | check | D5 |
| R11 | Page colour wash as on the web | check | D6 |
| R12 | Colours and fonts look bad | part (direction A colours, app only, with red kept for misses; previous fonts kept) | D2 |
| R13 | Blur and soft edges look bad | check | D6 |
| R14 | Player header: less clutter, better type | check | D3 |
| R15 | Player and props pages: order as in props.cash, fewer tables and dividers | part | D3 |
| R16 | Wrong player opened from Home | done | |
| R17 | App carries the latest web fixes | check (taken at 30 commits behind; re-check before release) | T1 |
| R18 | Wider bar-graph bars | done | |
| R19 | Odd / Even tab cut off | done | |
| R20 | Pre-match switch only when in-play lines exist | done | |
| R21 | Match page scrolling | check | P2 |
| R22 | Match odds and session lines design | check | D4 |
| R23 | Scorecard design and expand animation | todo (animation built, design not) | D4 |
| R24 | Line-moves design | todo | D4 |
| R25 | Bottom sheets, graphs, phase-run colours | check | D8 |
| R26 | Tabs and chips | part | D1 |
| R27 | Push notifications (FCM), full system with controls | later | N |
| R28 | Analytics: installs, builds, updates, active users, traffic, location | later | A |

## 2. Design track
| # | Work | Done when |
|---|---|---|
| D1 | One pass on the system: type scale and weights, spacing, radius, the three tab styles and the chips, row anatomy | Every screen uses them; no one-off sizes; catalogue updated |
| D2 | Type and colour direction: two or three options shown on real screens, owner picks, then applied by token | Owner approves on the phone |
| D3 | Player page and Props list: controls, splits, line ladder, game log; group rows by player; dividers only between groups | No boxed tables where a list or chart reads better |
| D4 | Match page: odds and lines, line moves, scorecard, Match Fancy, Preview, Toss, Odd / Even | Each tab reviewed and approved |
| D5 | Loading: graph loader in every waiting state, centred, sized; no layout jump when content arrives | Seen on a cold start and on each page |
| D6 | Surfaces: header, dock, live pill, Android 3-button bar backing, page wash. Drop blur where it does not help | No content readable through controls; no hard colour seams |
| D7 | Empty, error, offline and unpriced states on every screen | Each forced once and reviewed |
| D8 | Team, league, ground, search, saved, sheets, phase runs | Reviewed and approved |

## 3. Performance track
Measured on a release build on the test phone (Android 16, 120 Hz). Record the figure before and after each change.

| # | Measure | Target | How |
|---|---|---|---|
| P1 | Scroll: Home, Props, Fancy, Player, Match, League | under 1% janky frames, 95th percentile 16 ms or less | `dumpsys gfxinfo` after scripted swipes |
| P2 | Opening a match and a player (cached data) | content in under 1 s, no frozen touch | screen recording |
| P3 | Cold start to usable Home | under 2 s | `am start -W` and recording |
| P4 | Memory after visiting ten pages | no steady growth; under 450 MB | `dumpsys meminfo` |
| P5 | Long lists (Props, match rows) | virtualised or batched | code review |
| P6 | Fallbacks: Android 7 to 11 (no blur), reduce motion, large font, small screen; iOS run | usable everywhere | emulator / simulator |
| P7 | Download size | recorded, not growing without a reason | APK and bundle size |

### Baseline, 2026-12-24
| # | Result | Against target |
|---|---|---|
| P1 | 0% janky by Android's count on 8 screens. 95th percentile frame time: Match 20, Home 25, Team 28, Props 34, Fancy 36, Player 36, Leagues 38, Tips 40 ms | janky met; frame time missed |
| P2 | not timed | |
| P3 | `am start -W`: 1323, 967, 693 ms (first frame, not usable content) | part |
| P4 | 632 MB on Home after a cold start, 760 on a match, 870 to 910 after a player and Props; native heap 112 to 247 MB | missed |
| P7 | APK 44 MB (arm64) | recorded |

**P1, 2026-12-24 (second pass).** 95th percentile frame time on the same scripted swipes: Props 34 to 25 ms, Fancy 36 to 20, Player 36 to 12, Tips 40 to 15; no janky frames before or after. Player and Tips meet the target; Props and Fancy do not yet; Home, Match, Team and Leagues were not re-measured. The causes: the line tape and the live dot animated on every frame through Reanimated, which lays the screen out again each time (they now use React Native's native driver), and the dock's blur was redone on every frame because the tape sat inside the blurred area. Reanimated's `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS` flag was tried and left off: with it, taps on moved views can be checked against the old position.

**P1, 2026-12-24 (third pass).** Props and Fancy were still over. Builds with one thing removed at a time: the row mini-charts cost about 5 ms on Props and nothing on Fancy (caching each as a layer gained nothing, so they are unchanged); the blur under the tab bar and the live pill cost 5 to 9 ms on both. Android now draws those two solid (iOS keeps the blur). The dock fill is now fully opaque. After, three runs of the same swipes: Props 16, 13, 13 ms; Fancy 16, 16, 17 ms (run to run it moves by 2 to 3 ms; Player 13 and Tips 18 on a single earlier run), no janky frames. Holding the line tape still, or drawing the mini-chart rule solid instead of dashed, made no real difference.

**P1, 2026-12-24, the other screens.** Three runs each, no janky frames: Home 17, 15, 14 ms; League list 12, 12, 12; Tips 12, 12, 17; Match (live) 13, 16, 13. No change needed. Seen on the way (P2): a live match's Props tab was still scoring its lines 7 seconds after opening.

**P4, fixed 2026-12-24.** The cause was the on-device store: the data files were kept as MMKV values, and MMKV maps its whole file into memory (253 MB resident from launch). They are now plain files (`lib/body-cache.ts`); the old values are removed and the store trimmed on first launch.

| Page (same phone) | Before | After |
|---|---|---|
| Home, cold start | 632 MB | 304 MB |
| Match | 761 MB | 300 MB |
| Player | 872 MB | 410 MB |
| Props | 909 MB | 483 MB |

Props is still just over the 450 MB target (native heap 150 MB).

### Found while checking
* "Suspended" beside a name cut the name short (fixed, not yet seen with a suspended line).
* Player page matchup and line ladder are boxed tables (D3).
* Tips: the chart covers the last 100 settled and falls, under a positive all-time figure; its zero label overlaps (D8).
* The Android 3-button bar and the live pill sit over rows (D6).

## 4. Order
1. Verify what is built (every `check` above). Baseline recorded. Then P4 memory, the worst miss.
2. D2 (type and colour), because it changes every screen after it.
3. D4 match page, then D3 player and Props, then D1 leftovers, D6, D7, D8.
4. P items that miss their target, then P6.
5. T1 re-sync with main, then review, commit and pull request (only when the owner asks).

## 5. Later (owner asked to wait)
* **N, notifications:** Firebase project owned by the app's owner (config not committed); types for match start, saved lines, line moves and results, each with a switch plus a master off and quiet hours; permission and denied states; channels; tap to open; a server sender.
* **A, analytics:** installs, version and build, updates adopted, active users, screens, errors; location as country or city only with an opt-out; privacy policy and Play data safety form.

## Release checks
* T1: compare with `origin/main` and take code changes.
* T2: a paid article opens in the in-app browser.
* Type check, app tests, site tests, lint, public-safety check, release build.
