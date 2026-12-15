# Data audit: rich stats, graphs and heatmaps (StatsHub-parity features)

What this is: a data audit, not a build. For each feature on the StatsHub comparison list it records what the repo already
stores, what the sources we already use would give us free, what is missing, and a verdict. Nothing here changes the app or the
pipeline.

Everything below was measured on **15 December 2026** against this checkout plus a fresh full Base archive
(`all_json.zip`, 23,605 match files, 2001-12-19 to 2026-12-14) and a fresh site data build
(`python -m cricket_site.build --zip all_json.zip --data data --out /tmp/siteout`, 24,760 matches). Sample responses from the
live source were taken that day.

Labels used throughout:

* **[verified]** — I fetched or computed it, this session. The command, field path or sample count is in the evidence line.
* **[estimate]** — my own arithmetic from a measured figure, not measured itself (e.g. a projected file size).
* **[unverified]** — plausible from the schema but not sampled, or inferred rather than checked. A reader should confirm it
  before relying on it.

The rule I applied: a verdict never rests on an unverified claim. Where the sources could not be checked I say so in the text
and the feature is called blocked or the caveat is stated, rather than assumed to work.

Rules obeyed here: no host names (the sources are "Base", "the live source / Source A", "the price feeds", per `AGENTS.md` hard
rule 4), no large data files committed, no app or pipeline changes.

---

## 1. Summary table

| # | Feature | Data we have today | Free source available | Gaps | Verdict | Effort |
|---|---|---|---|---|---|---|
| 1 | Batter vs pace/spin, batter vs bowler, bowler vs LHB/RHB | Per-player match totals only. **No** ball-level pair table in `data/` or the built site. Base has 11.88M deliveries and 686,082 batter-bowler pairs, 414,841 of them ≥6 balls [verified] | Base ball-by-ball (already downloaded every build and thrown away after parsing); bowling style + batting hand in the source's player page via `data/profiles/profiles.csv` | Style known for 67–77% of deliveries, hand for 66–79%; nothing published; profile fetch covers 6,473 of ~16k players | **Buildable with pipeline work** | New builder pass over the zip + a published pair/split file + engine + UI. Central: one new engine module, called from the player page and the fixture page |
| 2 | Phase splits (PP / middle / death) for teams + stat heatmaps | **Teams: yes on Base**, `matches.json` `ov` (over tape, 96.0% of matches) and `inn` [verified] — but only **31% of recent matches still on the live source's copy** have a tape (§2.4). **Players: no** — no per-phase breakdown anywhere | Base ball-by-ball for player phases (powerplays blocks in 100% of T20 and 92.6% of ODI innings [verified]); the live source's `S` 5-over checkpoints for teams in play | Player phase split needs a builder pass. Tape missing for the last 3–4 days unless filled from the live source | **Team: buildable now for Base matches; needs pipeline work to cover the live window. Player: buildable with pipeline work** | Engine-only for team phases (read `ov` at over 6/15/20); builder pass + shard column for players; + a live-window tape source |
| 3 | Manhattan (runs per over) and worm (cumulative + wicket markers) | Fully derivable: `ov` + `fow`, 23,737 matches have both [verified] — **but on 31% of the matches in the last 30 days** (§2.4) | Nothing extra for Manhattan on Base. The live source's `S` checkpoints give 5-over runs for the current match (populated on 3 of 14 sampled pages). Exact wicket **over** needs a builder pass | `fow` is runs only — no ball/over. From the tape alone the wicket's over is right within one over 97.5% of the time but exact only 44.4% [verified]; cumulative partnership balls give an exact match in 300/315 innings (95%) [verified]. Blank for the live window | **Manhattan: buildable now (Base), with a live-window gap. Worm with exact markers: buildable with pipeline work** | Manhattan: one UI component over `ov`. Worm: +1 builder column, or accept ±1 over. Live window: needs the tape on the provisional copy |
| 4 | Dismissal profile (batter how-out, bowler wicket types) | Batter: `p/NN.json` `bat.k` — caught 46.3%, bowled 16.0%, lbw 9.1%, run out 5.3%, stumped 2.2%, c&b 2.4% of 446,923 Base innings [verified]. Bowler: **nothing** (`bowl` carries only `w c n`) | Both are in Base `wickets[].kind`, keyed to the bowler on the same delivery [verified] | `k = -1` for all 14,635 provisional batting innings (17.1% have a position only) [verified]; bowler-type split needs a builder pass | **Batter: buildable now. Bowler: buildable with pipeline work** | Batter: engine + small component. Bowler: builder column on the bowl row |
| 5 | Expected runs / expected wickets ("cricket xG") next to lines | A fitted NB model already produces `expected` (μ) and `model_prob` per priced selection — but only in `value_bets_latest.json` / `value_bets/out/` alerts, **not** in `book_lines.json` and **not** on the site [verified] | The existing model (`propmodel.py`, walk-forward, `docs/MODEL_BACKTEST.md`) | Nothing published per line; no ball-level / shot-quality xR is possible without spatial data; 12 model fits only (runs/sixes/fours/wkts × T20/ODI/MULTI) | **Publish the existing expectation: buildable with small pipeline work. Ball-level xG: blocked** | Pipeline: add `expected`/`prob` to each `book_lines.json` row (already computed upstream). Site: one column/panel. Blocked part: needs a paid spatial feed |
| 6 | Umpire pages (matches, LBW share, wides/no-balls, DRS + overturns) | **Nothing published.** Base carries `info.officials` (umpires 95.5%, tv 49.4%, referees 81.4% of matches) with registry ids, and 17,622 `review` records in 4,987 matches (21.1%) [verified]. The live source has **no** official field on any page sampled [verified] | All of it from Base, free | Builder drops `officials` and `review` entirely (`parse.py` reads neither). Reviews exist only in T20 (21.9% of matches), ODI (35.5%) and Test (64.2%) — none in MDM/ODM/IT20 [verified] | **Buildable with pipeline work** | Parser + builder + a new `um/` shard set + route + engine module. Largest genuinely-new dataset of the list |
| 7 | Role, batting position, hand, bowling style on player/squad views | Position: 100% of Base batting innings [verified]. Role/hand/style: `data/profiles/profiles.csv` — 6,473 players, role 6,472, hand 6,469, style 5,689; built `profiles.json` = 404 players offline (4.6% of squad rows) and 38.9% with production name matching [verified] | The source's player page (§5.9), already scraped politely | Fetch order is "priced, then most matches" with `PROFILES_LIMIT=250`/run: coverage is thin exactly on the squad and associate pages a heatmap needs (SMAT 59% style, IPL 74% [verified]) | **Buildable with pipeline work** (raise the fetch budget; no new source) | Widen `cricket_site.profiles` (limit + a bulk-by-competition order), no schema change |
| 8 | Venue and pitch stats, toss impact | Venue page already ships KPI strip (`groundSummary` in `site/src/lib/ground.ts`: 1st/2nd innings, powerplay, chase/defend, boundaries, extras, highest first innings). Toss recorded for 99.9% of matches; toss decision × result can be computed today [verified] | Venue + toss: the existing data. Pitch: only prose (captains' quotes in the source's post-match payload) [verified] | No structured pitch report anywhere free; venue lat/lon only 21.9% (177/809); `dd` day/session rows for 2 matches only [verified] | **Venue + toss: buildable now. Pitch characteristics: blocked** | Toss-impact table: engine-only. Venue: already there — extend the KPI strip |
| 9 | Form graphs and prop hit-rate charts, head-to-head | **Already built**: `ChartBars` (line + side, DNP/VOID/N-A), `windows.js` L5–L50, `hot-props.tsx` L5/L10/season/H2H/venue rates, `engine/preview.js` H2H [verified] | n/a | No new data needed; the gap is presentation (e.g. a hit-rate curve by line rather than one bar) | **Buildable now** | Low — UI/engine only, mostly re-arranging what exists |
| 10 | Win-probability graph | Ingredients: over tape + fow + result for 14,926 T20, 5,509 ODI, 765 Test matches with a 2nd innings [verified]. **The chase target is not published** (`matches.json` has no target field; `parse.py` reads only `target.overs` to flag DLS) [verified] | Our own model over the tape (no free off-the-shelf win-probability feed) | Target, wickets-left-at-over-n and DLS state must be added; then a model must be fitted and backtested like `MODEL_BACKTEST.md` | **Buildable with pipeline work** (own model) | Pipeline (target + state features) then a modelling task of the same size as the existing backtest |
| 11 | Wagon wheels and pitch maps (real spatial) | **Nothing.** No shot-coordinate field in Base (delivery keys are `batter/bowler/non_striker/runs/extras/wickets/review/replacements/actual_delivery`) [verified]; none in the live source's page state or its 4 lazy JS chunks [verified] | Commentary text only, as a weak proxy: a field region appears in 63.7% of *real* commentary (32.5% of all deliveries) and 47.7% of real commentary names both a length and a line [verified] | Real coordinates need a paid provider (ball-tracking / shot-data). Text mining gives an approximate region+zone wheel, not a heatmap | **Blocked** (text-proxy variant is buildable but must be labelled "derived from commentary") | Proxy: parser + builder column + a new component; real: paid |

---

## 2. What we actually hold (the three layers)

The repo has three data layers and features differ by which one they can reach.

### 2.1 Base ball-by-ball (the zip) — downloaded on every build, then discarded

`scripts/download_base_archive.py` → `cricket_site/build.py` parses it and keeps only per-player match aggregates.
**23,605 match files, 11,877,036 deliveries** [verified — counted every file].

| Field | Coverage | Notes |
|---|---|---|
| `info.officials.umpires` | 22,543 / 23,605 = **95.5%** | names also resolve to registry people ids (3,862/3,862 sampled) |
| `info.officials.tv_umpires` | 11,670 = **49.4%** | |
| `info.officials.match_referees` | 19,222 = **81.4%** | |
| `info.officials.reserve_umpires` | 15,000 = **63.5%** | |
| delivery `review` | 17,622 reviews in **4,987 matches (21.1%)** | keys `by batter decision umpire type umpires_call`; decision struck down 12,789 / upheld 4,831 / technical failure 2 |
| innings `powerplays` | T20 **100%**, ODI **92.6%**, IT20 99.8%, ODM 98.6%, Test/FC **0%** | explicit `from`/`to`/`type` blocks |
| `wickets[].kind` | 364,275 wicket records | bowled/caught/lbw/stumped/hit wicket/run out/caught and bowled |
| `wickets[].fielders` | 236,332 of 364,275 | the rest are bowled/lbw |
| delivery `replacements` | 229 matches | injury substitutes, out of scope here |
| shot coordinates / speed / pitch | **absent** | no such key exists in any file |

Formats: T20 14,728 · ODI 3,268 · MDM 2,260 · ODM 2,097 · Test 932 · IT20 320. Gender: male 18,799 / female 4,806.
Club 12,627 / international 10,978.

### 2.2 The committed dataset (`data/`) — per-player totals, no deliveries

| Path | Content | Volume |
|---|---|---|
| `data/matches/*.csv.gz` | one row per match, 17 columns (`DATA_DICTIONARY.md`) | 23,605 |
| `data/players/*.csv.gz` | one row per player per match, 17 columns | ~11 MB |
| `data/balls/*.csv.gz` | **27 columns, one row per delivery** — Source A only | **288 matches, 91,306 deliveries**, 2022-01-26→2026-12-15, 2.9 MB |
| `data/provisional/*.json` | scraped scorecards (totals + `innings`) | 1,343 |
| `data/days/*.csv.gz` | day and session totals from delivery timestamps | 21 rows (2026-12 only) |
| `data/profiles/profiles.csv` | `source_id,role,bat,bowl,checked` | 6,473 |
| `data/mappings/player_identity.csv` | hand-checked id links | 498 lines |

`data/balls` by type: T20 203, ODI 61, ODM 18, MDM 6 — i.e. it is a *bridge for matches Base has not published*, not a
historical corpus (`docs/BALL_BY_BALL.md`, "Role: bridge, not replacement").

### 2.3 The built site data (`site/public/data/`, generated)

24,760 matches · 16,096 players · 668 teams · 809 venues · 1,249 named competitions · 1,155 provisional [verified, fresh build].

| Column | Coverage | Relevant to |
|---|---|---|
| `inn` (per-innings aggregates) | 99.7% | phases, venue |
| `ov` (cumulative runs after each completed over) | **96.0%** | Manhattan, worm, team phases, win prob |
| `fow` (runs at each wicket) | **95.9%** | worm, win prob |
| `tw` / `td` (toss) | **99.9%** | toss impact |
| `xq` (reliable XI) | 98.9% | roles, DNP |
| `dd` (day/session split) | **2 matches** | multi-day only |
| `p/NN.json` `bat` `{p m i t q o r b f s k tb mt}` | 464,574 innings; `k` known for 96.8% (all 14,635 unknowns are provisional) | dismissal profile, position |
| `p/NN.json` `bowl` `{p m i t q w c n}` | 320,866 spells; **no wicket kinds** | — |
| `p/NN.json` `pt` (partnerships, with balls per stand) | 51,958 innings | wicket timing, stands |
| `pp/NN.json` (runs after 10/20/30/50/75/100/150 balls) | 64 shards | batting position in an innings |
| `profiles.json` | 404 players offline / ~4,646 linkable | roles, hand, style |

Size: 110 MB total (`matches.json` 13.5 MB, `p/` 50 MB, `ev/` 33 MB, `pp/` 13 MB) — relevant to any new published column.

### 2.4 The two sources are one match at two ages — and the handoff is not seamless

This is the constraint that governs every feature below, so it goes before them.

Base publishes a match **3–4 days** after it is played. Until then the site shows the live source's scraped copy
(`data/provisional/*.json`), and when Base lands, `reconcile` deletes the provisional file and the site's numbers silently
switch source. So a match has two versions of the same game, and a user can look at it on both sides of the swap.

How much of the recent past is still on the live source's copy [verified, fresh build]:

| Date (2026) | matches | provisional | share |
|---|---|---|---|
| 12-15 | 10 | 10 | **100%** |
| 12-14 | 26 | 22 | **85%** |
| 12-13 | 19 | 10 | 53% |
| 12-12 | 14 | 6 | 43% |
| 12-11 | 9 | 5 | 56% |
| 12-10 | 11 | 4 | 36% |
| last 30 days | 480 | 193 | **40%** |

**The two copies do not carry the same fields.** Comparing the last 30 days' matches by which source holds them [verified]:

| Source of that match | matches | `ov` over tape | `fow` | `inn` |
|---|---|---|---|---|
| Base | 287 | **287 (100%)** | 287 (100%) | 287 (100%) |
| live source (provisional) | 193 | **59 (31%)** | 59 (31%) | 175 (91%) |

Consequence, stated plainly: **Manhattan, worm, team phase splits and any win-probability history are empty for the last
3–4 days** and appear when Base lands — i.e. they work for the matches nobody is betting on and fail for the ones they are.
The same asymmetry hits the batter dismissal profile (`k = -1` on 14,635 provisional innings), batting position (17.1% on
provisional vs 100% on Base) and therefore every matchup split.

**And the swap check is weaker than "the two sources match".** `data/reconcile_log.csv` records 286 provisional→Base pairs
[verified]: **only 1,871 player rows were compared in total** (about 6.5 per match, of which 9 disagreed) and **27 pairs
compared zero players**; the only other test is a single winner flag per match. `docs/BALL_BY_BALL.md` is stricter for the
delivery feed (a match is stored only if every batter and innings check reconciles), but the plain scorecard swap — the one
that moves the site's headline numbers — is not held to that standard.

**Checked directly on 14 matches both sources have published** (2026-12-12/13 fixtures that Base has since landed, compared
live source → Base, [verified]):

| Compared | Result |
|---|---|
| player rows matched by name across the two sources | 117 |
| disagreements on runs, balls, fours, sixes, wickets, balls bowled, runs conceded, catches, stumpings | **0** |
| players the live copy has and Base does not | ~14 per match |
| players Base has and the live copy does not | ~14 per match, same names |

So on the fields the site prices, the two sources do agree — player totals are identical. The mismatches are structural, not
numeric: each source lists a different roster (a full squad of 20+ vs a card of 10–12 who actually batted or bowled), so any
per-player feature that counts "players" rather than "players with a row" will differ across the swap for reasons that are not
about the cricket.

**The scorecard endpoint changed shape on 2026-12-15 and broke the pipeline — confirmed live, fixed in the companion
`state_at` PR.** The live source began keying the scorecard as `.../api/v3/getSC4?key=<matchId>` instead of
`.../api/v3/getSC4`. `state_at` compared a strict suffix, so `parse_scorecard` returned `None` on every page [verified]:
18 of 18 sampled scorecard pages, with the production user agent too. That is not theoretical — it is visible in CI the same
day [verified]:

| Run (UTC, 2026-12-15) | Result |
|---|---|
| 10:47 | `1 saved … 0 failed` — healthy |
| 12:33 | `0 saved … 4 failed`, 4 × "scorecard unavailable, cannot verify" |
| 12:52 | `0 saved … 7 failed`, 7 × "scorecard unavailable, cannot verify" |

and in the recent-match job: `provisional: 0 written`, `Matches scraped: 0`, `reconcile: {'pending': 1343, 'stale': 872}` — so
**no new match was being saved from either path**, while both workflows still reported `success`. The unit tests did not catch
it because the scorecard fixture keys the card with the **bare** path, which can never exercise the query shape
(`tests/fixtures/crex/ind_wi_1st_t20_2026_scorecard.html`).

The fix is one line in `state_at` (`src/cricket_data/hosts.py`): drop the query before comparing the suffix, so a key that
starts carrying `?key=…` keeps matching. Verified: the same URL that returned `None` now parses 2 innings and 22 player rows,
and `tests/test_source_state_keys.py` pins both key shapes for the scorecard and the schedule.

This is the sharpest illustration of the section's point. The relay between the two sources is the single most fragile part of
the data layer: an undocumented change on one endpoint silently stopped **both** the live-data path and the Base verification
path, and neither the health checks nor the fixtures noticed, because both were written against the shape the source used to
have.

What this means for the features in section 3:

* A feature built only from Base is **correct but absent for the live window**.
* A feature built from both copies must be **source-invariant**, or it will change under the user at the swap.
* Any figure whose inputs exist on Base but not on the live copy (tape, `fow`, dismissal kind, position) must say so on the
  page rather than show a zero.

**Verified gap in the tests:** the scorecard parser's tests pass against a fixture whose state key is host-relative
(`tests/fixtures/crex/ind_wi_1st_t20_2026_scorecard.html` keys the card as `/api/v3/getSC4`), while live pages key it with a
query string (`.../api/v3/getSC4?key=<matchKey>`). `parse_scorecard` matched a strict `"/v3/getSC4"` suffix, so it returned
`None` on 18 of 18 live scorecard pages and on a real Chromium capture [verified]. This was a **live pipeline outage on
2026-12-15** (§2.4 has the CI evidence); the fixture's key shape could not detect the difference, which is the durable lesson.
Fixed in `state_at`, with `tests/test_source_state_keys.py` covering both shapes.

---

## 3. Per-feature detail

### Feature 1 — Batter vs pace/spin, batter vs specific bowler, bowler vs LHB/RHB

**(a) What we have.** Nothing ball-level. `data/players` is per-player per-match (`runs, balls, fours, sixes, wickets,
balls_bowled, runs_conceded, catches, stumpings, run_outs, points`). The built `bat` row has no opponent-bowler dimension. The
only matchup-adjacent figure already on the site is head-to-head **team vs team** (`hot-props.tsx` `h2h` = the player's rate
against this *opposition team*). `src/value_bets/context.py` says so explicitly in its docstring: "there is no batting position
and no batter-vs-bowler data".

**(b) What the sources give free.** All of it, from Base, which we already download:

* 11,877,036 deliveries → **686,082 batter-bowler pairs**; 414,841 with ≥6 balls, 245,642 with ≥12, 126,542 with ≥24, 40,249
  with ≥60 [verified]. Top pair: 112 balls (CH Gayle / SP Narine).
* Bowler type needs `profiles.csv` `bowl` (`RF RFM RM LF LFM LM OB LB SLA SLC`), which `norm_bowl` already reduces from the
  source's player page. Delivery-weighted coverage since 2024 [verified, joined through `crex_assets.match_players` exactly as
  the build does]:

| Format | deliveries | batter hand known | bowler style known | spin share of balls |
|---|---|---|---|---|
| T20 | 1,253,339 | **66.3%** | **67.3%** | 27.2% |
| ODI | 672,055 | 75.1% | 77.3% | 34.0% |
| Test / FC | 1,332,909 | 79.3% | 76.6% | 26.2% |

By T20 competition (since 2023) the spread is wide: BBL 91%/91%, SA20 90%/86%, Vitality Blast 87%/86%, WBBL 86%/89%,
CPL 85%/84%, PSL 80%/85%, IPL **74%/80%**, Syed Mushtaq Ali **59%/63%** [verified].

Sample sizes for a player-facing split are workable but thin at the tail — T20 batter-innings since 2024 [verified]:

| Threshold | vs spin | vs pace | both |
|---|---|---|---|
| ≥6 balls | 22,892 | 32,528 | 13,937 |
| ≥12 balls | 9,179 | 14,581 | 4,033 |
| ≥24 balls | 1,164 | 2,780 | 155 |

Bowler side, T20 spells since 2024: **15,950** with ≥6 balls vs left-handers, **43,358** vs right-handers; ≥12 balls 4,406 /
25,919 [verified]. Left-handers face **24.5%** of T20 balls (203,463 of 830,489 with a known hand) [verified], so a "vs LHB"
split needs a small-sample note (the repo already has the idiom: `MIN_SAMPLE` in `engine/inplay.js`, `wilson` in
`engine/stats.js`).

Not in the free sources: the *reason* a style is missing (a player the source has no page for, an associate, or a name the
matcher refused). That is a queue problem, not a data problem — `identity_review.json` and `profiles.py`'s `--limit` govern it.

**(c) Gap and recommendation.** Do it in the builder: one pass over the zip (which the build already opens) emitting, per
player, a compact `{vs: pace/spin, opp bowler, balls, runs, outs, dots, boundaries}` table into the existing shards. Two
options on shape, and the choice matters for size:

1. **Per-player file** (in `p/NN.json` or a sibling `mw/NN.json`): each player's own matchup rows. Small (a few hundred rows for
   a heavy international), answers every player-page question, cannot answer "who bowls best to left-handers" league-wide.
2. **Global pair table** filtered to ≥12 balls: ~245,642 rows, which at 20 bytes a row columnar is ~5 MB [estimate] — on top
   of a 110 MB build.

Recommend (1) plus a precomputed leaderboard for the league-wide question. Markup must state the split is *style from the
source's player page*, not ball-tracking.

**Verdict: buildable with pipeline work.**

---

### Feature 2 — Phase splits (players and teams) and stat heatmaps

**(a) What we have.** Team phases are **already in the data** and unused: `ov` gives cumulative runs at the end of every
completed over, so powerplay (overs 1–6), middle (7–15) and death (16–20) are three subtractions. Coverage [verified]:

| Format | innings | tape ≥6 overs | ≥10 overs | exactly 20 |
|---|---|---|---|---|
| T20 | 30,246 | 28,867 (95.4%) | 28,159 | 16,785 |
| ODI | 11,320 | 10,660 | 10,594 | 70 |
| FC | 8,236 | 7,958 | 7,901 | 19 |
| Test | 3,509 | 3,430 | 3,413 | 5 |
| Hundred | 772 | 766 | 760 | 487 |
| T10 | 86 | 34 | 23 | 0 |

`site/src/lib/ground.ts` already reads exactly this for the venue powerplay KPI (`oversScore(M.ov[m][0], inn[0], ppN)`) — so
the plumbing is proven; only the presentation is missing.

Player phases: **absent**. A `bat` row has totals only (`r b f s`), with no ball-range or over-range attribution.

**(b) What the sources give free.** Base's deliveries carry `over` and the innings' explicit `powerplays` blocks, so a batter's
runs/balls/dismissals inside overs 0–5, 6–14 and 15–19 are a group-by and no rule of ours. Two real blocks [verified]:
a T20 `[{from: 0.1, to: 5.6, type: mandatory}]` (the mandatory six) and an ODI
`[{from: 0.1, to: 9.6}, {from: 10.1, to: 39.6}, {from: 40.1, to: 49.6}, all type: mandatory]` (file `1000887.json`). T20 blocks
end at `5.6` or `5.7` depending on a wide in the sixth over — another reason to split on the over number, not the block's last
ball. Test / FC innings have no block, but "powerplay" is meaningless there; a 0–20 / 21–80 / 80+ overs split is the convention
if it is ever wanted.

The live source also carries team checkpoints in `getSV3` field `S`, one group per 5 overs, pipe-separated per innings, and the
**third** number in each group is that side's runs at that over. From the match above:
`S = 6.47.34.35.47,10.66.68.66.75,15.113.101.103.126,20.147.160.147.163|6.44.41.35.44,…` — against our own deliveries for the
same innings the run figures agree exactly (6 ov 34, 10 ov 68, 15 ov 101, 20 ov 160) [verified]. The other numbers in the group
are not documented anywhere and are not used by the repo. But `S` was populated on only **3 of 14** sampled T20/ODI pages
[verified], so it is a bonus for in-play display, never a data source.

**(c) Gap and recommendation.** Team phases: ship from `ov` now (an engine helper `phaseSplits(store, m)` in the style of
`groundSummary`, plus a component). Player phases: add two or three numbers per batting row in the builder (`pp`-style, a small
fixed-length array so the column stays cheap), then a batter × phase heat grid. The repo's existing heat primitive is 1-D
(`RateHeatStrip` in `components/app/viz.tsx`, requires ≥5 rows) — a batter × phase matrix is a new shared component, so per the
design-system rule it lands in `components/app/` + a `/design-system` stage + a changelog entry, not in a page.

**Verdict: teams buildable now; players buildable with pipeline work.**

---

### Feature 3 — Manhattan (runs per over) and worm (cumulative, with wickets)

**(a) What we have.** Better than any other feature on this list — the shape is already published.

* `matches.json` `ov[m][inn]` = cumulative runs at the end of each completed over. 23,777 matches (96.0%) have at least one
  innings with a tape.
* `matches.json` `fow[m][inn]` = a list of **runs** at each fall of wicket. 23,737 matches have both an `ov` and a `fow`
  [verified]. Example (fresh build, match id `66283`, an ODI, first innings): `fow[0] = [39, 47, 103, 104, 199, 283]` against
  `ov[0] = [4, 5, 7, 21, 30, 39, 42, 47, 52, …]` — the 6th over ended on 39 and the 8th on 47, exactly the first two
  fall-of-wicket scores, so those two wickets are ambiguous by one over; the third (103) sits between the 18th over's 101 and the
  19th's 104, so it is inside the 19th. That ambiguity is the whole accuracy question for worm markers, and it is why the count
  below is "within one over, exactly one candidate only 44% of the time".
* `pt` (partnerships) carries `n` = balls in the stand, which is what makes the wicket's *timing* derivable.

**(b) What the sources give free.** Manhattan needs nothing more. For the worm's wicket markers the missing piece is the **over**
(or ball) at which each wicket fell. Measured three ways on our own deliveries [verified]:

| Method | Result |
|---|---|
| Wicket's over from the over tape alone | placeable to within one over in **3,670/3,763 = 97.5%**; exactly one candidate over in only **1,672/3,763 = 44.4%** |
| Wicket ball from cumulative partnership balls, vs the stored deliveries | positions identical in **300/315 innings (95%)**; 2,129/2,145 wickets within 2 balls (99.3%) |
| `fow` runs vs cumulative partnership runs | equal in 51,551/51,958 innings (99.2%) — the 407 exceptions are a run or two |

So a worm that places each wicket at `(over, runs)` where `over` is chosen by "first completed over whose cumulative total
reaches the fow score" is **visually right to within one over** — good enough for a chart, not good enough to label "wicket
in over 14.3".

**(c) Gap and recommendation.** Ship the Manhattan from `ov` and the worm from `ov` + `fow` immediately (a single component
consuming two published arrays). If exact markers matter, add one small builder column — the wicket's over, or better the
wicket's ball, derived from cumulative partnership balls (the 95% figure above). The remaining 5% are innings where the card
and the partnerships disagree; those should fall back to the tape-derived over and be flagged internally, never guessed.

Caution for multi-day formats: a Test's `ov` is per innings, and a first-class innings can run 150+ overs — the chart needs a
window or it becomes unreadable (the same problem `inplay.js` solves with `checkpoints`).

**Verdict: Manhattan buildable now; worm buildable now (±1 over markers) or with pipeline work (exact markers).**

---

### Feature 4 — Dismissal profile

**(a) What we have.** Batter side is published. `p/NN.json` `bat.k` is a code into `index.json` `kinds`
(`["", bowled, caught, caught and bowled, lbw, stumped, hit wicket, run out, retired out, obstructing the field, other, retired hurt]`).
Distribution over **446,923 Base batting innings** [verified]:

| Kind | Innings | Share |
|---|---|---|
| caught | 206,785 | 46.3% |
| not out (`k = 0`) | 83,356 | 18.7% |
| bowled | 71,729 | 16.0% |
| lbw | 40,597 | 9.1% |
| run out | 23,495 | 5.3% |
| caught and bowled | 10,574 | 2.4% |
| stumped | 9,930 | 2.2% |
| hit wicket | 289 | 0.1% |
| retired out / obstructing / other | 168 | 0.04% |

Provisional matches are the hole: **14,635 innings carry `k = -1`** (unknown — the totals-only card does not say how a batter
got out), and only 17.1% of provisional batting innings have a position at all, versus 100% for Base [verified]. `engine/tournament.js`
already handles `k < 0` as "unknown" (`x.unk++`), so the plumbing for "we don't know" exists.

Bowler side: **nothing**. A `bowl` row is `{p m i t q w c n}` — wickets, runs conceded, balls. There is no bowled/lbw/caught
breakdown, so "how does this bowler take wickets" cannot be answered from the built data at all.

**(b) What the sources give free.** Both from Base, on the same delivery: `wickets[].kind` plus the bowler of that delivery.
Verified census of 800 files: 2,938 distinct (bowler, wicket-kind) cells [verified]. The source's scorecard also encodes the
kind in the batter row (index 7: 1 bowled, 2 caught, 3 c&b, 4 run out, 5 lbw, 8 stumped —
`src/cricket_data/crex_scorecard.py`), and `getWD` on the scorecard page gives the **prose** description per wicket
("Hurls it fuller at the pads line… Finds Tariq at short fine") — that is new information for a dismissal *profile* (which
fielder, how far, what shot).

**(c) Gap and recommendation.** Batter profile: ship now from `k`, with the provisional hole shown as "not recorded" rather
than folded into "caught". Bowler profile: add one small column to the `bowl` row in the builder (a 6-length array of wicket
kinds), which is cheap because the loop already sees `wickets`. Fielding-credit detail (who took the catch) is already in `fld`.

**Verdict: batter buildable now; bowler buildable with pipeline work.**

---

### Feature 5 — Expected runs and expected wickets ("cricket xG") next to prop lines

**(a) What we have.** A fitted negative-binomial GLM, not a heuristic:

* `src/value_bets/propmodel.py` — NB2, log link, leakage-free context terms (`docs/MODEL_BACKTEST.md`: out-of-sample log loss
  0.68–0.69 on a 50/50 line, ECE 0.6–4%).
* Fitted state: `value_bets/state/prop_model.json`, 12 models — `runs|sixes|fours|wkts` × `T20|ODI|MULTI`, trained through
  2026-10-14 [verified].
* For each priced selection the pipeline computes `expected` (μ) and `model_prob`, e.g. Shubman Gill runs:
  `{"n_eff": 25.5, "expected": 48.75, "nb_alpha": 1.313, "p_bats_or_bowls": 0.948}` [verified].
* Coverage right now: `selections_with_model = 2,651` of `rows_in_window = 6,660`; 9 published alerts [verified].

**But it does not reach the site.** `value_bets/out/book_lines.json` rows are
`{pid, player, book_name, team, fmt, stat, line, inn, match, competition, start_utc, books[]}` — **no `expected`, no `prob`**
[verified]. `value_bets_latest.json` (the Prop Hunter snapshot) carries them only for the handful of alerted selections. The
site's "model" column is actually `sideEdge(hits, played, prior, over)` over the *hit rate* (`engine/props-view.js`), where
`prior` is the market's no-vig chance — i.e. the site shows an edge against the price, never the projection.

**(b) What the sources give free.** Nothing new is needed for "expected runs next to the line": it is our own model and our own
data. What is *not* available free is anything ball-level (expected runs per shot, shot quality, xThreat). No free feed carries
pitch maps or wagon-wheel coordinates (Feature 11), which is exactly what a football-style xG is built on.

**(c) Gap and recommendation.** Two separable pieces:

1. **Publish what we already compute.** Add `expected` and `prob` to each `book_lines.json` row where the model has a figure.
   It is a formatting change in `booklines.book_lines` (`src/value_bets/booklines.py`) — the numbers already exist in
   `model_info[k]` / `model[k]` in `pipeline.py`. Then one line next to the price in the tables (`hot-props.tsx`, `prop-table`).
   This is the cheapest genuine StatsHub-parity win on the list.
2. **A ball-level model** is blocked: it needs spatial data. A weaker middle option — an over-phase expected-runs model from
   `ov` + `fow` (feature 2/3 outputs) — is possible but is a modelling project, not a data project, and must be backtested in
   the `MODEL_BACKTEST.md` style before it is shown as a number.

Caveat to state on the page: the projection is format-pure and history-only (`cross-format weight 0`), and `MULTI` is the
multi-day fit, not a Test-specific one.

**Verdict: publishing the existing expectation is buildable with small pipeline work; a real ball-level xG is blocked.**

---

### Feature 6 — Umpire pages

**(a) What we have.** **Nothing.** `src/cricket_site/parse.py` never reads `info.officials`, and no built file carries an
umpire, a referee or a review. `docs/PROJECT_GUIDE.md` §10 already lists "umpire/match-referee stats (Base officials)" as a
roadmap idea — this audit confirms the data is there and quantifies it.

**(b) What the sources give free — the strongest new dataset on the list.** Base, for every match we already download [verified]:

| Datum | Coverage |
|---|---|
| on-field umpires | 22,543 matches (95.5%), 1,069 distinct officials; 141 have ≥100 matches |
| TV umpires | 11,670 (49.4%) |
| match referees | 19,222 (81.4%) |
| reserve umpires | 15,000 (63.5%) |
| reviews (`review.by`, `.batter`, `.decision`, `.umpire`, `.umpires_call`, `.type`) | 17,622 in 4,987 matches (21.1%) |
| — of which the reviewed umpire is **named** | 17,319 (98.3%) of all review records |
| — reviews that were "umpire's call" | 2,167 (12.3%) of review records |
| per-delivery wides / no-balls (for the umpire's match) | every delivery in every match |

Per-match rates are computable today for the whole history. Illustrative rows, straight from a full-zip pass [verified]:

| Umpire | Matches | LBW share of wickets | Wides / 100 balls | No-balls / 1,000 balls |
|---|---|---|---|---|
| DJ Millns | 429 | 14.6% | 0.91 | 5.67 |
| MJ Saggers | 433 | 13.9% | 0.92 | 4.73 |
| RA Kettleborough | 387 | 13.7% | 0.67 | 3.90 |
| NJ Llong | 500 | 13.6% | 0.91 | 5.01 |
| RK Illingworth | 476 | 13.3% | 0.98 | 4.50 |
| Aleem Dar | 531 | 12.5% | 1.06 | 5.81 |
| BF Bowden | 447 | 10.6% | 1.19 | 6.79 |

Review outcomes per umpire (named reviewed umpire, full zip) [verified] — 323 umpires have at least one:

| Umpire | Reviews | Upheld | Upheld % |
|---|---|---|---|
| JS Wilson | 489 | 160 | 33% |
| PR Reiffel | 539 | 163 | 30% |
| AT Holdstock | 289 | 84 | 29% |
| RK Illingworth | 602 | 168 | 28% |
| Sharfuddoula | 328 | 88 | 27% |
| MA Gough | 438 | 87 | 20% |

Where the data is thin, and it matters for what page you promise:

* **Reviews are only in `T20` (21.9% of those matches), `ODI` (35.5%) and `Test` (64.2%).** Zero in first-class (`MDM`), zero
  in List A (`ODM`), and **zero in `IT20`** (320 matches) [verified]. The `IT20` set is almost entirely old cricket (5 from 2010,
  57 from 2013, 127 from 2018, one from 2024) [verified], and modern T20Is are filed as `T20` instead — `data/matches` holds
  the 2026-11-01 India–New Zealand T20I as `match_type=T20, team_type=international` [verified] — so that is a labelling
  artefact, not a source gap. The first-class and List A zeros are the one place I would not over-claim: **Base records no review
  at all in 2,260 `MDM` or 2,097 `ODM` matches** [verified], and whether that is because DRS is not used in those competitions or
  because nobody records it is **[unverified]** — so an umpire page must show the format and the sample beside a DRS figure, or
  show nothing for that format rather than a 0%.
* Reviews start in 2008 (3 matches), reach 30% of matches in 2011, and sit at 25–32% since 2022 [verified by year].
* There is no field for *what* was reviewed (the `type` key, when present, is `"wicket"` — 7,094 records) and no field for
  the batter/bowler review split beyond `by` (the team).
* The live source carries **no** official data on any page I sampled — summary, scorecard, `/stats/...`, `/news` — and none of
  its 4 lazy JS chunks mention umpires [verified]. So live "who is standing today" is not available free; it would be a new
  scrape of an unverified page.

**(c) Gap and recommendation.** This is a pipeline feature end to end: parse `officials` + `review` into the match record
(new columns on `data/matches`, or a side table keyed by match id), aggregate per official in the builder into a new
`um/NN.json` (umpire shard, sharded like players), then an engine module + the route. Design notes worth settling first: an
umpire is a person like a player (the same identity/minted-id machinery applies), and "LBW share" is confounded by format and
era — the page must filter to a format and show the sample, exactly as the player pages do.

**Verdict: buildable with pipeline work. No new source required.**

---

### Feature 7 — Role, batting position, hand, bowling style

**(a) What we have.**

* **Batting position**: `bat.o`, from the order of first appearance at the crease — **100% of Base innings** (446,923),
  **17.1% of provisional innings** (3,016 of 17,651) [verified].
* **Role / hand / style**: `data/profiles/profiles.csv` → `profiles.json` `{r, b, w}` with labels in `profiles.json.l`.
  Coverage [verified]: 6,473 rows; role 6,472; hand 6,469 (RHB 5,141 / LHB 1,328); style 5,689 (RM 1,640, OB 1,203, RFM 1,025,
  LB 598, SLA 612, RF 236, LFM 180, LM 142, LF 35, SLC 18). A player with any value is never re-fetched.
* **What is actually on the site**: my offline build produced `profiles.json` with **404 players** because the identity table
  needs the source's player sitemap. With the build's production name matching (`crex_assets.match_players`, no hand overrides,
  no book names) **5,653** of 16,096 Base players link to a source id, and **4,646** of those have a `profiles.csv` row (4,645 a
  batting hand, 4,122 a bowling style) [verified].

Consequences measured on real views [verified]:

* T20 squads ("players seen in the team's last 10 T20s", `engine/squad.js`): 526 squads, 6,969 squad rows — **4.6% have a
  role** offline, **38.9%** with name matching; only 3 (offline) or 46 (with matching) squads are fully profiled. So today the
  `Bat / Bowl / AR` filter chips on a team page mostly say "unknown".
* Priced players (the ones the tables show): 399 priced ids, 305 linkable (76.4%), 305 with role and hand, 261 with a style —
  and all 305 already have a `profiles.csv` row, i.e. the *fetcher* is not the bottleneck for priced players, only for squads.

**(b) What the sources give free.** `src/cricket_site/profiles.py` already scrapes the source's player page for exactly these
three rows ("Role", "Bats", "Bowls"), politely (`PoliteFetcher`, robots-allowed, one page per player). The page also has
`Popular Shot`, `Height`, `Birth`, career tables and a `#3 Batter in ODI` style ranking line [verified on a sample player page] —
not needed here, but free.

**(c) Gap and recommendation.** No new source; change the *order and budget* of the existing fetch. Today
`profiles.order()` is "priced first, then by matches played", capped at `--limit 250` per run. To make phase/matchup heatmaps
useful the fetch needs to be competition-driven (all players in the leagues the site features), and the page should say
"unknown" rather than infer a role. The alternative — deriving style from how a bowler bowls (no free bowler-type classification
exists) — is worse than fetching the page.

**Verdict: buildable with pipeline work (fetch budget only).**

---

### Feature 8 — Venue and pitch stats, toss impact

**(a) What we have.** Venue stats are **already built and shipped**: `site/src/lib/ground.ts` `groundSummary()` returns
`counted, avgFirst, avgSecond, avgPowerplay (via the over tape), chaseWinPct, defendWinPct, foursPerInns, sixesPerInns,
boundaryRunPct, avgExtras, highestFirst` for the filtered match list, and `fixture-ground.tsx` renders it. 809 venues, 240 with
≥20 matches, 134 with ≥50 [verified].

Toss is recorded for **99.9%** of matches (`tw`, `td`, 24,730/24,760) and already displayed on the fixture's Toss tab
(`engine/toss.js` — toss winner's price, each side's last-10 toss marks, `vsOpp`, `atGround`). What is **not** anywhere is the
toss's *effect on the result*. That is a one-table computation from `tw`/`td`/`w`, and it is available today [verified]:

| Format | Toss winner chose | n | Won | % |
|---|---|---|---|---|
| T20 | bat | 5,992 | 2,915 | 48.6% |
| T20 | field | 8,791 | 4,606 | **52.4%** |
| ODI | bat | 2,487 | 1,168 | 47.0% |
| ODI | field | 2,984 | 1,554 | **52.1%** |
| Test | bat | 514 | 294 | **57.2%** |
| Test | field | 251 | 126 | 50.2% |
| Hundred | field | 275 | 145 | 52.7% |
| FC | bat | 570 | 283 | 49.6% |
| FC | field | 886 | 466 | 52.6% |

Bat-first win % (decided matches): T20 48.0% (14,776), ODI 47.5% (5,459), Test 54.8% (765), FC 48.3%, Hundred 46.4%,
T10 52.4% [verified].

**(b) What the sources give free.** Pitch: **nothing structured**. Base has only `venue` and `city`; the live source's match
page has venue and weather prose but no pitch report, and its post-match payload contains pitch talk only inside captains'
quotes ("the pitch was gripping quite a bit") [verified]. Weather is already free and in use for the model
(`src/value_bets/weather.py`: precipitation, temperature, humidity, dew point, wind, cloud, daily archive + live forecast), and
venue coordinates exist for 177 of 809 venues (21.9%) in `value_bets/mappings/venue_geo.csv` [verified] — that is the limit on
any map or weather-on-venue view.

**(c) Gap and recommendation.** Split the feature. **Toss impact** is an engine table plus a row on the Toss tab — build it now.
**Venue/pitch** is largely done; extend the KPI strip with score *distributions* (percentiles, not just means — a mean first-innings
hides the 240s) and a per-over scoring profile from `ov`. **A real pitch report** (soil, seam movement, spin by session) is
blocked: it needs a paid feed or a human report, and a caption from a quote is not a statistic.

**Verdict: venue and toss impact buildable now; pitch characteristics blocked.**

---

### Feature 9 — Form graphs, prop hit-rate charts, head-to-head

**(a) What we have.** This is the one feature that is essentially done [verified]:

* `site/src/components/app/chart.tsx` `ChartBars` — last-N bars against a dashed line, colour by hit/miss/push, grey stubs for
  DNP / VOID / N-A, sideways scroll past 20 bars.
* `site/packages/engine/windows.js` — `WINDOWS = [5, 10, 20, 30, 0]`, `windowRate`, `windowRates`, `barState`, `gameOfMatch`.
* `site/src/components/app/hot-props.tsx` — L5 / L10 / season / **H2H** / venue hit rates per row, sortable.
* `site/packages/engine/preview.js` — team head-to-head for the Preview tab (plus the live source's `hth` sheet field).
* `pp/NN.json` — runs after 10/20/30/50/75/100/150 balls, which is a *within-innings* form curve nobody is drawing yet.
* `site/scripts/hot-rows.mjs` publishes `hot-rows.json` with `l5, l10, season, h2h, ven, last[10], max, settled` for every
  priced line, so the phone does not re-score.

**(b) What the sources give free.** Nothing further needed. The price feeds' archive adds the one thing that makes a
hit-rate chart honest over time: `value_bets/archive` holds 2,718 match files and **14,197 player lines**, of which **400 files
carry `results`, 6,037 settled rows for 1,040 distinct players, 2026-10-27 → 2026-12-15** [verified].

**(c) Gap and recommendation.** Presentational: a hit-rate *curve* across lines (0.5 → 100.5) rather than one bar per window;
a batter's `pp` progression drawn as a curve; and, once the archive is a few months deep, "how often did this line hit *after
the books moved it*". Do not build a skill model on 6,037 rows over seven weeks — that is a sample-size trap the repo has
already documented once (`MODEL_BACKTEST.md`: "31 settled alerts… a tiny sample").

**Verdict: buildable now (mostly already built).**

---

### Feature 10 — Win-probability graph

**(a) What we have.** The state ingredients, not the probability:

* `ov` + `fow` per innings (96% / 95.9% of matches) — runs and wickets at every over.
* `w` / `r` / `fi` — result, winner, who batted first.
* Chase sample sizes: **T20 14,926 matches** with a second innings and a decided result (14,236 of them market-valid, `q = 1`);
  **ODI 5,509**; **Test 765** [verified].
* A live-state reader that already knows the current score, overs, wickets, target and required rate — `engine/score-feed.js`
  parses `target`, `comment1` ("need X runs in Y balls"), CRR and RRR from the live source [verified].

**(b) What is missing — one field, but a load-bearing one.** `matches.json` has **no target**. `parse.py` reads
`innings[].target` only to set the `dls` flag (`target.overs < info.overs`) and throws the runs away [verified]. Historical
targets *are* in Base (`innings[].target` on 4,567 innings of the 6,000 files sampled [verified]), and the live source gives
them (`SV3.target`, e.g. 123 and 292 [verified]) — so the gap is the builder, not the sources. And the field is nearly
redundant anyway: across the whole archive the second innings' target equals the first innings' runs **+1 in 17,877 of 18,882
chases**, and of the 1,005 exceptions **943 carry a D/L method, 4 VJD, and 58 carry no method at all** [verified] — so the
builder should read the field rather than compute it, and exactly those 58 are the ones worth a look before trusting a
win-probability model that assumes "target = first innings + 1".

There is no free win-probability feed; every public cricket win-probability chart is somebody's model. Ours would be built from
the 20k+ decided matches above, in the same walk-forward discipline as `docs/MODEL_BACKTEST.md` (train on years before, predict
after, report log loss and calibration before showing it next to a price).

**(c) Gap and recommendation.** Order of work: (1) publish `target` per innings; (2) publish the state vector a chart needs
(over, wickets, runs, target) from `ov` + `fow` — and note the wicket-over caveat from Feature 3, which is the accuracy ceiling on
any historical chart; (3) fit and backtest the model; (4) only then the graph, on the fixture page's live card and on finished
matches. Until step 3 is validated, a fake win-probability line would violate the repo's "all numbers come from the data, never
from an LLM/guess" rule more seriously than most things on this list.

**Verdict: buildable with pipeline work (publish `target` + a state vector, then our own model).**

---

### Feature 11 — Wagon wheels and pitch maps (real spatial heatmaps)

**(a) What we have.** Nothing spatial, at any layer. Verified absences:

* Base delivery keys are exactly `actual_delivery, batter, bowler, non_striker, runs, extras, wickets, review, replacements`
  — no shot angle, no pitch coordinate, no speed [verified across 3,000 files and again across 1,500 newest files].
* The live source's match page state has no wagon/pitch/manhattan/worm/beehive key, and its 4 lazy JS chunks
  (`12-`, `5-`, `15-`, `19-es2015…js`, 652 KB total) contain none of those words [verified]. `/match-stats`, `/commentary`,
  `/squads`, `/match-info`, `/graphs`, `/wagon-wheel`, `/pitch-map` all return **403**; only the summary page,
  `/match-scorecard`, `/stats/...` and `/news` return 200 [verified].
* No published built file has a coordinates field.

**(b) What the sources give free (as a proxy, from commentary).** The stored commentary (`data/balls` `text`, 200-char cap) does
describe region, length and line. Measured on the 91,306 stored deliveries [verified]:

| Signal | Deliveries | Share |
|---|---|---|
| *real* commentary (not just "Bowler to Batter", ≥30 chars) | 46,560 | 51.0% of all |
| … of those, a field region named | 29,672 | **63.7%** of real |
| … of those, both a length and a line | 22,229 | 47.7% of real |
| fours with a field region | 3,891 / 8,161 | 47.7% |
| sixes with a field region | 979 / 2,881 | 34.0% |
| ball speed in kph/mph | 8,599 | 9.4% of all (18.5% of real) |
| any DRS / third-umpire / ball-tracking mention | 60 / 25 / 15 | 0.07% / 0.03% / 0.02% |

Region vocabulary that actually appears: cover 7,318 · point 5,781 · mid wicket 4,984 · square leg 2,838 · long on 2,612 ·
mid off 1,849 · long off 1,610 · mid on 1,388 · fine leg 1,319 · deep square 1,122 · third man 775 · slip 414 · sweeper cover 373 ·
gully 135 · cow corner 85. Shot verbs: drive 11.0%, defend 14.3%, cut 5.8%, flick 5.8%, pull 5.5%, sweep 3.7%, edge 8.3% [verified].

Two hard limits on the proxy:

1. **Half the matches have no real text at all.** **120 of 288** stored matches carry nothing but the "Bowler to Batter" title line
   on every delivery; **128** have no delivery with real commentary by the ≥30-character test [verified]. Whole months are 0%
   (2025-04, 2025-08, 2026-07, 2026-09; December 2026 is 11.7%) [verified]. A wagon wheel built on text would exist for some
   matches and be empty for others — a worse experience than not having the tab.
2. **It is text, not tracking.** "Works it in front of mid wicket" cannot give a distance, a bat-to-ball contact point or an
   angle; a heatmap would be a count of words per region. The stored `text` is cut at 200 characters and **7,231 of 91,306 rows
   sit exactly at that cap** [verified], so a longer description may lose its field region — I cannot measure how many, because
   the cut happens at scrape time (`crex_balls.parse_balls`: `[:200]`). Any text-mined wheel should raise the cap first and
   re-scrape, which costs a second pass over the archive.

Ball speed: only 23 of 288 stored matches have a speed on more than half their deliveries, and the page state of the three
match pages I inspected contained no `speed` key at all [verified]. A speed distribution is not viable.

**(c) Gap and recommendation.** A **real** wagon wheel or pitch map needs a paid provider (ball-tracking or shot-data licensed
product). Recommend not promising it. If a visual is wanted in the meantime, build a clearly-labelled **"shot regions, from
commentary text"** summary — a 6–8 sector ring of boundaries/run-scoring by named region, per batter, with the coverage
percentage on the card and matches without text excluded — and never call it a wagon wheel. That needs a parser pass (one new
column on the ball row, or a per-batter aggregate in the builder) plus a new shared component; it is real work for a degraded
feature, so it is a product decision, not a data one.

**Verdict: blocked (real spatial data). Text-proxy variant buildable, but degraded — recommend against for now.**

---

## 4. Other rich stats, graphs and heatmaps the existing data unlocks

Not on the list, but cheap given what we hold. Each is one engine function plus a component.

1. **Toss-impact table by venue and format** — `tw`/`td`/`w`/`v`. Directly answers "is this a bat-first ground?" (Feature 8
   data, computed above). No pipeline work.
2. **Over-scoring profiles ("Manhattan by bowler")** — `ov` + the bowling card. Which bowler bowls which over and what it
   costs: a real differentiator, needs the bowler-per-over join from the zip.
3. **Fall-of-wicket distribution curves** — `fow` across 23,737 matches: "how often is the 3rd wicket down before 60?" A
   `checkpoints`-style histogram, already the shape of `engine/inplay.js`.
4. **Score-percentile profiles per venue** — replace the venue mean with p10/p50/p90 first-innings and chase totals from `inn`.
   Better than an average in every way and no new data.
5. **Collapse / partnership-depth index** — `pt` has every stand's runs and balls: longest unbroken stand, mean stand by wicket
   number, and the rate at which a side loses two wickets inside one over (that last one wants the wicket-over column from
   Feature 3; the other two are available now).
6. **Player innings-progression curves** — `pp/NN.json` already stores runs after 10/20/30/50/75/100/150 balls for every
   ball-by-ball innings. A curve of "how a batter's runs arrive" exists and is drawn nowhere.
7. **Phase leaderboards per competition** — `engine/tournament.js` already builds per-edition leaderboards and season tables
   from `ev/E.json`; adding a phase selector is a filter over the tape.
8. **Extras profile per bowler and keeper** — wides, no-balls and byes are in the deliveries; `match_extras` is already a
   priced fancy market (`book_lines.json` `fancy`), so a bowler's extras rate is directly bettable context.
9. **Bowling matchup matrix for a fixture** — with Feature 1's splits: each of the named XI vs the opposing attack's pace/spin
   mix. The one that makes the fixture page feel like a betting product rather than a stats dump.
10. **In-play line vs score heatmap** — the append-only `inplay_log` (PROJECT_GUIDE 5.10) stores every in-play line with
    runs/wickets/overs at the moment it was offered. No job reads it for a verdict by design, but a *descriptive* heatmap of
    "where lines were offered at this score" is exactly what it was built for.
11. **Settled-line calibration over time** — the archive now has 6,037 settled rows over 7 weeks. Too early for a model, but a
    "how our shown rates compare with what settled" chart is the honest first use of it.
12. **Umpire × venue / × team views** — once Feature 6 lands, the same table sliced by ground is the genuinely novel one (the
    StatsHub referee analogue): "LBW share at this ground, for this umpire".

---

## 5. Cross-cutting findings worth acting on

1. **The sources do agree on player totals — verified, and the swap is safe on that one axis.** On the 14 matches both sources
   have published, 117 matched player rows disagree on **zero** of runs, balls, fours, sixes, wickets, balls bowled, runs
   conceded, catches and stumpings (§2.4). What differs is *coverage*, not correctness: **40% of the last 30 days' matches are
   still the live source's copy**, and that copy has an over tape on **31%** of them against Base's **100%**. So the relay is
   sound for the numbers every existing prop market uses, and unsound for the stats this audit is about.
   **Recommendation: make source parity a build invariant, not a hope.** The cheapest form is one guard check — for every
   match both sources hold, the player totals must be identical (they are, today), and every published per-player series must
   declare which source it came from and whether both copies were available. That is exactly the `guard.py` pattern the repo
   already uses (a `check_*` function, a row in `run`, a test that feeds it deliberately wrong data).
2. **The relay is the most fragile part of the data layer, and it failed today.** One undocumented query string on one endpoint
   silently stopped both the live-score path and the Base verification path; both workflows still reported `success`. Health
   checks and fixtures were built against the old shape, so nothing noticed (§2.4). Any feature built on this relay inherits
   that fragility, which is an argument for the parity guard above rather than for more per-feature handling.
3. **The biggest gap is not a missing source; it is a discarded one.** Base carries officials, reviews, powerplays, dismissal
   kinds per bowler and every batter-bowler pair, and the build throws all of it away because `data/` was designed for
   per-player prop pricing. Features 1, 2 (player side), 4 (bowler side), 6 and 10 are held back by that one decision, not by
   anything the sources lack.
4. **One live-source finding is a genuine free win.** The scorecard's batter rows carry, in two fields the parser skips, the
   **side's balls and runs at the fall of that wicket**. `crex_scorecard._batter` reads indices 0–4 and the dismissal code at
   index 7; indices 5 and 6 are read by nobody:

   ```
   index:  0     1    2     3   4   5           6         7     8      9
   row:    id    R    B     4s  6s  <balls>     <runs>    code  bowler fielder
   QJA.40.25.8.0.39.58.2.8KW.NUD   -> 40 (25), 8 fours, out with the side on 58/1 after 39 balls (code 2 = caught)
   ```

   Note the module docstring in `crex_scorecard.py` already names these two fields `fowScore`/`fowBalls` in that order, i.e.
   score first — **the cards put balls first**. Verified against our own deliveries, on two independent samples: **103/114**
   wickets (8 random matches) and **125/148** (format-stratified: T20/ODI/ODM/MDM) reproduce the derived (runs, balls) exactly
   under the reading **index 6 = runs at fall, index 5 = balls at fall**; the reversed reading matched 2 coincidences in 114 and
   0 in 148. On a third, 12-match sample the per-wicket error is 0 for 122 of 138, −1 for 9, −2 for 4, −4 for 3 — the card
   occasionally carries a run or two less than the ball-by-ball total (a scorer's rounding of a boundary or a no-ball), so the
   figure is right to within a couple of runs and never a guess. That means **a scraped match can carry real fall-of-wicket
   timing with no ball-by-ball scrape at all** — the cheapest fix for the Feature 3 accuracy caveat and for worm markers in the
   1,343 provisional matches that have no tape. It is one line in `_batter` plus a field in the provisional file (and the
   docstring's two field names want swapping at the same time).
   The scorecard page also serves `getWD`: a prose description per wicket ("fuller at the pads line… finds Tariq at short fine").
5. **`fow` is a half-built field.** It holds runs only. Adding the ball (or over) is one column and unblocks exact worm markers
   and a better win-probability history.
6. **Two published-data gaps block otherwise-ready features:** the chase `target` (Feature 10) and the model's `expected`
   (Feature 5). Both numbers are already computed somewhere in the repo; neither is published.
7. **`profiles.csv` is the throttle on every matchup and heatmap feature.** 4.6% of squad rows offline, 38.9% with name
   matching, 74% of IPL balls with a known bowler style. The fetcher works and is polite; the budget and the ordering are what
   to change.
8. **Provisional matches are a second-class citizen in exactly the stats the list asks for**: `k = -1` (unknown dismissal) for
   14,635 innings, position for 17.1%, days/sessions for 2 matches. Any new per-player column should state its provisional
   coverage rather than showing a 0.
9. **Design-system note for whoever builds these:** three of the visualisations (batter × phase grid, batter × bowler-type
   grid, worm) are new *shared* chart primitives, not page-local code. Per
   `.cursor/rules/design-system-centralization.mdc` they belong in `site/src/components/app/`, need a `/design-system` stage
   and a `docs/DESIGN_SYSTEM_CHANGELOG.md` entry, and the same job in the app.

---

## 6. What to build first (dependency order, not a schedule)

1. **Manhattan + worm from `ov`/`fow`** (no pipeline work, biggest visible win per unit of change).
2. **Toss-impact table** and the venue percentile strip (engine-only).
3. **Publish `expected` on every priced line** (one formatter change; makes the existing model visible).
4. **Batter × phase and team phase splits** (builder column + the two heat components, which then serve Feature 1 too).
5. **Bowler dismissal profile + ball-level FOW column** (one builder pass over deliveries).
6. **Umpire pages** (largest new dataset, entirely free, needs parser → builder → route).
7. **Matchup splits** (needs the two heat grids from step 4, plus the profile fetch widened).
8. **Win probability** last, and only after its model is backtested like `MODEL_BACKTEST.md`.

Blocked regardless of effort: real wagon wheels / pitch maps (paid), structured pitch reports (paid or human), ball-level
expected runs (paid spatial data).
