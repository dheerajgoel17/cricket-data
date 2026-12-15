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
