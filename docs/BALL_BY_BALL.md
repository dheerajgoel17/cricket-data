# Source A ball-by-ball (`data/balls/`)

Base's ball-by-ball is missing things the site needs (and arrives days late), while Source A has every delivery. `cricket-data crex-balls` scrapes Source A's commentary feed into one row per delivery, so the site can move off Base gradually, match by match, for as long as the numbers agree.

```bash
python -m playwright install --with-deps chromium     # once
cricket-data crex-balls --provisional-days 4 --limit 12                    # newest provisional matches without deliveries
cricket-data crex-balls --url <crex match page> --date 2026-10-13          # one match
cricket-data crex-balls --provisional-days 30 --force                      # re-scrape and replace
cricket-data crex-balls --tests 2026-10-01..2026-12-31 --limit 4           # backfill past Tests' days, pages found in the sitemap
```

## How it works
1. `CREXBrowser.capture` opens the match **summary page** (allowed by $LIVE_SOURCE_BASE's robots.txt) in headless Chromium and scrolls to the bottom repeatedly. The page loads its commentary with `getBallFeeds` (newest first, next chunk requested with `lastDocId`); we read the bodies of those responses. A full T20 is ~40 chunks, ~1.5 minutes; a Test needs hundreds (`MAX_PAGES`). We never call the backend ourselves, so the only URLs we request are page URLs, at the browser's own pace (`--min-interval`, default 1.5 s between scrolls). The scroll can stall, leaving a read that begins mid-match: one that does not reach the first over is made once more and the two are put together (`fetch_events`).
2. `crex_balls.parse_balls` turns the events into deliveries. The ball **code** is the source of truth (`0-6`, `W`, `1W` run-out after a run, `WD`/`2wd`, `1lb`, `4b`, `2nb` or `NB2` = 2 off the bat + the no-ball, `4wd` = the wide + 4 more, `1+4` = five off the bat and `0+4` = four, neither of them a boundary, `WDW` / `wd+W` and `NBW` / `nb+W` = a wicket on a wide or no-ball, `4B+NB` / `nbb4` = byes off a no-ball, `5P` = penalty runs, which are no delivery). A code with no rule is never read as a dot ball: it fails the match and is named in the run's output. The feed's running score is stamped a ball late now and then, so it is not used. With the scorecard's batting order the non-striker is exact. Two places in the feed are ambiguous: an over summary usually, not always, holds the scorer's corrections, and two legal balls with one number are usually one ball re-entered, but the feed also numbers two real balls alike (both are kept when the over's summary lists as many balls as there are cards, or when two bowlers bowled them). The end of an over filed under the next one is moved back (`_own_over`). `prove` tries each reading and keeps the one the scorecard confirms (a reading only chooses which of the feed's events count; nothing is filled in).
3. `reconcile` compares every batter's runs/balls/4s/6s, the wicket count and every bowler's balls/runs with Source A's own scorecard (`getSC4`). **A match is stored only if no batter or innings check fails**; bowler differences (Source A's feed and card sometimes disagree by a ball or run) are counted as warnings. **Self-heal:** Source A's feed sometimes credits a ball to the wrong one of the two batters at the crease. When exactly two partners' lines are off by equal and opposite amounts against the scorecard, `crex_balls.heal` moves the fewest balls (at most 4, never a wicket ball) between them until both lines match; the pair, the innings total, extras and partnerships are unchanged by such a move. Anything it cannot prove (a lone line off, three batters, no small fix) is still rejected, so wrong numbers never reach the dataset. In October 2026 testing, 1 of 5 rejected matches healed fully and 1 more went from three bad lines to one; the other three had isolated single-line differences (an extra ball, a missing four) that are Source A's own inconsistencies.

Rejected, feed-less and failed matches are listed at the end of the run and never written.

**Retries** (`data/balls/_tried.json`: attempts, last try, parser version, what stopped it; every read that stores nothing records a reason, including a second read of a stored match). A match gets two tries at once, then one every 12 hours (every 72 for a page with no feed). `PARSER` in `crex_balls.py` is bumped whenever the reading changes, which makes every match an older parser could not store due again. Matches with open tips (`value_bets/out/tips_alerts.json`) take a run's first slots; priced matches go ahead of the rest.

**Stored matches read again.** A stored match whose innings totals are not the scorecard's was stored by an older reading (chiefly a numbered wide counted one run short, which the batter and bowler checks do not fail on). It is due again, once per parser version, taking every other slot with the matches still missing (`suspect_matches`).

**Checking without writing.** Run the *Ball-by-ball update* workflow with `dry_run` ticked and, if wanted, `matches` set to stored match ids (or `cricket-data crex-balls --match <id> --dry-run`). A rejected match then prints a `balls-dump` line: gzip + base64 of its delivery codes and card figures (no commentary text), enough to replay the parser offline.

## Role: bridge, not replacement
Base stays the source for everything it has (history, clean player ids). Source A ball-by-ball covers only the days before Base publishes a match, plus matches it withholds. `.github/workflows/balls-update.yml` runs every 2 hours: `cricket-data crex-balls --prune --provisional-days 3700 --limit 12` (a window back to 2016, newest first. The window covers only matches Base does not publish, so it is exactly the gap list: Base-covered history is never scraped. 12 matches a run is about 144 a day, so the backlog clears in about a week and later runs find nothing to do. A match that fails is parked in `_tried.json` and retried as above). Stored matches whose innings totals differ from the card and ones with nothing stored take turns; an older match whose read does not add up to the card waits 3 days between tries, not 12 hours. Deliveries are kept **only while the match's provisional file exists**; when Base publishes the match the daily update deletes the provisional file and the next ball run (`--prune`) deletes its deliveries (`Store.prune_balls`), so `data/balls/` stays small and nothing is stored twice. Matches Base never publishes (`cricsheet_missing` / `cricsheet_withheld`) keep theirs.

The site builder (`cricket_site.build.load_provisional`) uses a pending match's deliveries when they exist: `cricket_site.crex_doc.balls_doc` turns them into a Base-shaped match and the normal parser gives it innings, batting order, partnerships, extras/over aggregates and a valid `q`, instead of the totals-only rows other provisional matches get.

## Coverage (checked October 2026)
Source A's scorers cover most men's leagues and internationals and the women's internationals we tried (the two Zimbabwe women's ODIs have full feeds). Matches without a feed are reported as `no_feed` and never stored. Rejected matches (a batter's line disagrees with Source A's own scorecard) are listed at the end of each run.

## Schema: `data/balls/YYYY-MM.csv.gz`
| Column | Meaning |
|---|---|
| match_id, date | the provisional match id (`crex-<slug>`) and its date; the month file is the match date's month |
| match_key | Source A's short match id (`13W5`) |
| innings | 1-based; Tests have up to 4 |
| seq | order within the innings, every delivery (wides and no-balls included) |
| over, ball, legal | 0-based over; legal balls in the over **including this one**; `legal=0` for wides/no-balls |
| batting_team, striker, non_striker, bowler | **Source A ids**; the `*_name` columns (`team_name`, `striker_name`, `non_striker_name`, `bowler_name`, `dismissed_name`) carry the scorecard names the site maps to player ids |
| bat_runs, extra_type, extra_runs, total | `extra_type` is `wd`, `nb`, `lb`, `b`, `pen`, `nb+b` or `nb+lb` (byes off a no-ball: `extra_runs` holds both); `total = bat_runs + extra_runs` (a no-ball is 1 extra plus the bat runs). A `pen` row with `legal=0` is penalty runs, not a delivery |
| wicket, dismissed, dismissal | `dismissal`: caught, bowled, lbw, stumped, run out, caught and bowled, hit wicket |
| score, text | Source A's running score stamp (may lag a ball) and the start of the commentary |
| at | the Source A event id as epoch milliseconds: the delivery's timestamp. A day split is read from it (`days.py`); an older row has `""` and cannot be split |
| non_boundary | `1` for a four or six run with overthrows, which is not a boundary; `0` or `""` otherwise |

Rules to remember when this feeds markets: wides do not count as balls faced, no-balls do; byes/leg-byes are not the bowler's runs; run-out runs count to the batter.

## Per-day and per-session totals: `data/days/YYYY-MM.csv.gz`
A Test's day market ("Total 1st Day Runs") is the runs scored on one day of play, both innings together; a day's session market ("Day 3 - 1st Session") is that session's runs. The scorecard has no day, but every delivery above carries `at`, so `cricket_data.days.day_rows` cuts the tape at the overnight gaps (more than 8 hours between deliveries) and again inside each day at lunch, tea and long breaks (more than 15 minutes; drinks and the ten-minute innings change stay inside a session) and sums each period's runs, wickets and legal balls. Every scrape derives both in the same `crex-balls` run that stores the deliveries — there is no separate command. A long rain break reads as a new session, so a rain-hit day's later session numbers are approximate. A day with no deliveries cannot appear in the tape and is not invented; a match stored before `at` existed yields no split rather than a guess. The rows are kept when the deliveries are pruned once Base publishes the match, and the site build joins them to the match by id, or by fixture (date ± one day, both sides) when Base has given it a new id.

| Column | Meaning |
|---|---|
| match_id, date | the match the deliveries belong to (the same ids as `data/balls`) |
| team_a, team_b | the two sides, so a published match keeps the rows after its scraped id is dropped |
| day | 1-based day of play |
| session | 1-based session of that day; empty on the row for the whole day |
| runs, wickets, balls | that period's total (bat runs plus extras), wickets that fell, legal deliveries bowled, both innings together |

## Backfilling a past Test
`cricket-data crex-balls --tests START..END` reads Base's multi-day matches (`Test`, `FC`, `MDM`) in the range that have no `data/days` rows, finds each one's page in Source A's match sitemap by date and side codes, and scrapes it exactly like a live match (scorecard-verified). The rows are stored under the scraped `crex-…` id, and the site build attaches them to the Base match by fixture, so no Base id is needed. A match scraped in one continuous tape gets its days and sessions; a tape with a single day still gets a row because a backfill asks for it. The usual reasons a match is skipped apply: no ball feed, a scorecard it cannot reconcile with, or no sitemap candidate within a day of the date. The sitemap covers roughly the last few years, so older Tests may simply have no page to backfill from.

## Not done yet
* Tests / first innings, follow-ons, retired and substitute batters need more sample matches before they are trusted.
* A `--workers` option for backfilling many matches, once the per-match cost (about 1.5 minutes) is acceptable to Source A.
* Showing which matches on the site came from Source A deliveries rather than Base.

## History of sides with a fixture

Every run also fetches the tape of the last 10 same-format matches of each side playing in the next 3 days (`fixture_history_targets`), with half the run's slots, so over, session and fall-of-wicket markets have a sample for backfilled sides too.
