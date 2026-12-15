# Cricket value bets - 2026-12-15 21:00 IST

Decimal odds. Edge = fair probability x odds (after exchange commission) - 1. Stake = quarter-Kelly % of bankroll (capped). Not betting advice; models are rough.

## Sources
- **moviodds_bet365**: ok, 34 prices
- **smarkets**: ok, 457 prices
- **feedl**: ok, 719 prices, 29 events
- **feedk**: ok, 330 prices, 7 events
- **feedg**: ok, 48 prices, 6 events
- **feedj**: error - TimeoutError: The read operation timed out
- **feedf**: ok, 460 prices, 8 events
- **feedh**: ok, 2504 prices, 64 events
- **feede**: ok, 1324 prices, 28 events
- **feedi**: ok, 2332 prices, 34 events

Matches starting in next 168h: **46**, markets priced: **578**, value bets: **9** (new alerts: 2). Min edge 5%.

| Start (IST) | Match | Market | Selection | Odds @ source | Fair | Model p | Edge | Stake | Conf |
|---|---|---|---|---|---|---|---|---|---|
| 12-16 13:30 IST | India vs Sri Lanka | To score 50 - Shubman Gill | Shubman Gill 50+ no | 1.83 @ feedi_d | 1.67 | 0.673 | 9.7% | 2.00% | medium |
| 12-16 13:30 IST | India vs Sri Lanka | To score 50 - Virat Kohli | Virat Kohli 50+ no | 1.80 @ feedi_d | 1.67 | 0.6722 | 7.6% | 2.00% | medium |
| 12-16 13:30 IST | South Africa (W) vs India (W) | To score a Half-Century | Shafali Verma 50+ no | 1.38 @ feedk_leoal | 1.30 | 0.7851 | 6.0% | 2.00% | medium |
| 12-16 13:30 IST | South Africa W vs India W | 1st innings - Brits, Tazmin to score 50 | Tazmin Brits 50+ yes | 3.95 @ feedf_p | 3.75 | 0.26 | 5.2% | 0.44% | medium |
| 12-16 13:45 IST | Sydney Thunder vs Adelaide Strikers | 1st innings - Gilkes, Matthew total | Matthew Gilkes under 18.5 | 1.90 @ feedf_p | 1.80 | 0.6255 | 5.7% | 1.59% | medium |
| 12-16 14:00 IST | India vs Sri Lanka | G9181 batter_sixes | Virat Kohli under 0.5 | 2.50 @ feedi_d | 2.26 | 0.5239 | 10.5% | 1.75% | low |
| 12-16 14:00 IST | India vs Sri Lanka | 1st innings - Iyer, Shreyas total | Shreyas Iyer under 33.5 | 1.90 @ feedf_p | 1.77 | 0.6463 | 7.5% | 2.00% | medium |
| 12-16 14:00 IST | India vs Sri Lanka | 1st innings - Kohli, Virat total | Virat Kohli under 43.5 | 1.90 @ feedf_p | 1.79 | 0.6178 | 6.0% | 1.65% | medium |
| 12-18 03:30 IST | New Zealand (Women) vs Bangladesh (Women) | To score 50 - Sharmin Akhter | Sharmin Akhter 50+ yes | 4.90 @ feedi_d | 4.62 | 0.2483 | 6.0% | 0.38% | low |

### Why / notes per bet
- **India vs Sri Lanka / To score 50 - Shubman Gill / Shubman Gill 50+ no** - why: Model 67% vs market 54% for 50+ runs; form 55.2 runs/inn recency-weighted ODI (n_eff 25.5; last 5: 2, 0, 37, 1, 223), bats in 95% of games played; at M. Chinnaswamy Stadium, Bengaluru: 1 inns avg 51.0; vs Sri Lanka: 10 inns avg 40.4. Notes: 5 market source(s) for fair price; model 0.673 vs market 0.538; milestone: assumes loses if player doesn't bat/bowl (void if not in XI)
- **India vs Sri Lanka / To score 50 - Virat Kohli / Virat Kohli 50+ no** - why: Model 67% vs market 54% for 50+ runs; form 52.2 runs/inn recency-weighted ODI (n_eff 27.8; last 5: 136, 5, 0, 7, 74), bats in 96% of games played; at M. Chinnaswamy Stadium, Bengaluru: 3 inns avg 53.7; vs Sri Lanka: 16 inns avg 58.2. Notes: 5 market source(s) for fair price; model 0.672 vs market 0.537; milestone: assumes loses if player doesn't bat/bowl (void if not in XI)
- **South Africa (W) vs India (W) / To score a Half-Century / Shafali Verma 50+ no** - why: Model 79% vs market 75% for 50+ runs; form 30.9 runs/inn recency-weighted ODI (n_eff 11.6; last 5: 51, 8, 64, 4, 87), bats in 96% of games played. Notes: 4 market source(s) for fair price; model 0.785 vs market 0.755; milestone: assumes loses if player doesn't bat/bowl (void if not in XI)
- **South Africa W vs India W / 1st innings - Brits, Tazmin to score 50 / Tazmin Brits 50+ yes** - why: Model 26% vs market 27% for 50+ runs; form 34.9 runs/inn recency-weighted ODI (n_eff 23.0; last 5: 25, 9, 0, 4, 77), bats in 96% of games played. Notes: 4 market source(s) for fair price; model 0.260 vs market 0.271; milestone: assumes loses if player doesn't bat/bowl (void if not in XI)
- **Sydney Thunder vs Adelaide Strikers / 1st innings - Gilkes, Matthew total / Matthew Gilkes under 18.5** - why: Model 63% vs market 50% for under 18.5 runs; form 20.1 runs/inn recency-weighted T20 (n_eff 14.7; last 5: 12, 2, 10, 43, 0), bats in 93% of games played; at Manuka Oval, Canberra: 9 inns avg 24.1; vs Adelaide Strikers: 7 inns avg 24.3; context adj: team H2H context -3%. Notes: 3 market source(s) for fair price; model 0.625 vs market 0.500; assumes bet void if player doesn't bat/bowl - check book rules
- **India vs Sri Lanka / G9181 batter_sixes / Virat Kohli under 0.5** - why: Model 52% vs market 38% for under 0.5 sixes; form 1.3 sixes/inn recency-weighted ODI (n_eff 27.8; last 5: 6, 0, 0, 0, 1), bats in 96% of games played; at M. Chinnaswamy Stadium, Bengaluru: 3 inns avg 0.3; vs Sri Lanka: 16 inns avg 1.1; context adj: venue environment +34%. Notes: 1 market source(s) for fair price; model 0.524 vs market 0.375; assumes bet void if player doesn't bat/bowl - check book rules
- **India vs Sri Lanka / 1st innings - Iyer, Shreyas total / Shreyas Iyer under 33.5** - why: Model 65% vs market 50% for under 33.5 runs; form 33.9 runs/inn recency-weighted ODI (n_eff 23.0; last 5: 22, 0, 30, 15, 0), bats in 93% of games played; at M. Chinnaswamy Stadium, Bengaluru: 2 inns avg 86.0; vs Sri Lanka: 10 inns avg 37.6. Notes: 4 market source(s) for fair price; model 0.646 vs market 0.500; assumes bet void if player doesn't bat/bowl - check book rules
- **India vs Sri Lanka / 1st innings - Kohli, Virat total / Virat Kohli under 43.5** - why: Model 62% vs market 51% for under 43.5 runs; form 52.2 runs/inn recency-weighted ODI (n_eff 27.8; last 5: 136, 5, 0, 7, 74), bats in 96% of games played; at M. Chinnaswamy Stadium, Bengaluru: 3 inns avg 53.7; vs Sri Lanka: 16 inns avg 58.2. Notes: 5 market source(s) for fair price; model 0.618 vs market 0.508; assumes bet void if player doesn't bat/bowl - check book rules
- **New Zealand (Women) vs Bangladesh (Women) / To score 50 - Sharmin Akhter / Sharmin Akhter 50+ yes** - why: Model 25% vs market 19% for 50+ runs; form 35.8 runs/inn recency-weighted ODI (n_eff 15.5; last 5: 50, 0, 24, 25, 0), bats in 97% of games played; venue unknown/unmatched (venue terms neutral). Notes: 1 market source(s) for fair price; model 0.248 vs market 0.190; milestone: assumes loses if player doesn't bat/bowl (void if not in XI)

Unmatched team names (add to mappings/teams.csv): Amucc (male), Melbourne Pirates (male), Melbourne Wolves (male), New South Wales Breakers (W) (female), New South Wales Breakers (Women) (female), Pondicherry (male), South Australia (W) (female), South Australia W (female), South Australian (Women) (female), South Australian Scorpions (W) (female), South Australian Scorpions (Wom) (female), South Australian Scorpions (female), Victorian Royals (male), Western Fury (Wom) (female), Westside Falcons (male)

Runtime 222.1s. Snapshot: `odds_20261215T153054Z.jsonl.gz`
