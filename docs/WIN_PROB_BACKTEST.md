# Chase win-probability backtest

Walk-forward empirical cells on Base limited-overs chases (train years before the holdout,
test from 2024). Features: format, overs-left bucket, wickets, required-rate bucket.
D/L matches excluded. Target from Base `innings[].target.runs`, else first-innings + 1.

- Train checkpoints: **291,224** · test: **128,407** · fitted cells (≥30): **399**
- Train prior (chase win rate): **0.491**

## Holdout metrics (lower log loss / Brier / ECE is better)

| model | n | log loss | Brier | ECE |
|---|---:|---:|---:|---:|
| empirical cells | 128,407 | 0.4859 | 0.1512 | 0.0220 |
| RRR heuristic | 128,407 | 0.4725 | 0.1572 | 0.0547 |
| coin (0.5) | 128,407 | 0.6931 | 0.2500 | 0.0055 |

### By format

**T20**
| model | n | log loss | Brier |
|---|---:|---:|---:|
| empirical | 82,971 | 0.4173 | 0.1348 |
| heuristic | 82,971 | 0.4450 | 0.1474 |
| coin | 82,971 | 0.6931 | 0.2500 |

**ODI**
| model | n | log loss | Brier |
|---|---:|---:|---:|
| empirical | 42,029 | 0.5215 | 0.1740 |
| heuristic | 42,029 | 0.5184 | 0.1734 |
| coin | 42,029 | 0.6931 | 0.2500 |

## The Hundred

The site counted 120 balls for a 100-ball innings. Counting 100 while keeping the even-money rate at 7.5 per six balls made the
estimate worse, because The Hundred scores faster, so the rate was refitted on chases before 2025 and checked on 2025-26
(133 matches, 2,359 set-by-set states, weather-decided matches left out; December 2026).

| even-money rate, balls | log loss | Brier |
|---|---:|---:|
| 7.5, 120 balls (before) | 0.418 | 0.133 |
| 7.5, 100 balls | 0.477 | 0.159 |
| 8.8, 100 balls (now) | 0.408 | 0.131 |

## Rain-cut chases

Checked in December 2026 on every decided limited-overs chase in the official archive that rain shortened (`--rain` re-runs it).

**Which are drawn.** The archive gives only the final target, not when it was set. The opening powerplay tells: a side that knows of the
cut plays a shorter one. A full or over-long powerplay was bowled before the cut, so the earlier overs were played against another
target and nothing is drawn (the same when it cannot be told). Where both sides had been cut to one length before the first innings
ended, the rule wrongly withholds a curve in 2.5% of T20 and 7.5% of one-day cases; a cut made during the powerplay itself cannot be seen.
Drawn: 537 T20 and 328 one-day chases. Not drawn: 280 and 343.

**The rate.** Shorter chases are scored faster. Even money is the format's rate times (full overs / chase overs) to the power 0.4 in T20
and 0.6 in one-day, fitted on chases before 2023. Held-out chases of 2023 on:

| 2023 on | matches | log loss | Brier | ECE | mean chance drawn | chases won |
|---|---:|---:|---:|---:|---:|---:|
| T20, over the full 20 overs | 253 | 0.789 | 0.269 | 0.268 | 0.72 | 0.45 |
| T20, over its own length | 253 | 0.468 | 0.155 | 0.109 | 0.34 | 0.45 |
| T20, own length, raised rate | 253 | 0.409 | 0.133 | 0.024 | 0.43 | 0.45 |
| ODI, over the full 50 overs | 115 | 0.639 | 0.222 | 0.162 | 0.68 | 0.52 |
| ODI, over its own length | 115 | 0.518 | 0.175 | 0.104 | 0.41 | 0.52 |
| ODI, own length, raised rate | 115 | 0.489 | 0.161 | 0.080 | 0.53 | 0.52 |

Over the same matches the raised rate's gain in log loss is clear for T20 (95% of resamples 0.033 to 0.101) and not on its own for
one-day (0.027 worse to 0.078 better); there it mainly removes a ten-point lean against the chasing side.

## Ship decision

**Ship win-probability graph on the site:** yes.

Empirical cells beat coin by ≥0.02 log loss with ECE ~2.2%. The RRR heuristic
has slightly better overall holdout log loss (0.473 vs 0.486) and no baked
artifact, so the site chart uses that heuristic and labels it clearly
(not a book price). T20 still favours empirical cells on log loss — a later
pass can ship the cell table if we want the tighter T20 fit.

Pipeline: `matches.json` column `tg` (chase target runs),
`site/packages/engine/chase-state.js`, fixture Ground `FixtureWinProb`
(+ mobile twin). Re-run:
`PYTHONPATH=src python scripts/chase_winprob_backtest.py --zip all_json.zip --write-doc`.
