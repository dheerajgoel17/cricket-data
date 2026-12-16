# Cricket value bets - 2026-12-17 00:05 IST

Decimal odds. Edge = fair probability x odds (after exchange commission) - 1. Stake = quarter-Kelly % of bankroll (capped). Not betting advice; models are rough.

## Sources
- **moviodds_bet365**: ok, 30 prices
- **feedj**: skipped - Feed J listing HTTP 503
- **smarkets**: ok, 571 prices
- **feedk**: ok, 242 prices, 6 events
- **feedl**: ok, 881 prices, 31 events
- **feedf**: ok, 282 prices, 5 events
- **feedg**: ok, 40 prices, 7 events
- **feede**: ok, 830 prices, 26 events
- **feedh**: ok, 2436 prices, 80 events
- **feedi**: ok, 3136 prices, 50 events

Matches starting in next 168h: **50**, markets priced: **500**, value bets: **5** (new alerts: 3). Min edge 5%.

| Start (IST) | Match | Market | Selection | Odds @ source | Fair | Model p | Edge | Stake | Conf |
|---|---|---|---|---|---|---|---|---|---|
| 12-17 20:00 IST | MI Emirates vs Dubai Capitals | 1st innings - Ahmed, Rehan total | Rehan Ahmed under 16.5 | 1.90 @ feedf_p | 1.80 | 0.623 | 5.5% | 1.53% | medium |
| 12-18 08:45 IST | Nepal vs Namibia | Aasif Sheikh To Score 50 | Aasif Sheikh 50+ yes | 5.00 @ feede_lb | 4.70 | 0.2147 | 6.4% | 0.40% | medium |
| 12-19 14:00 IST | India vs Sri Lanka | Virat Kohli To Score 50 | Virat Kohli 50+ no | 1.80 @ feede_lb | 1.61 | 0.6972 | 11.7% | 2.00% | medium |
| 12-19 14:00 IST | India vs Sri Lanka | Shubman Gill To Score 50 | Shubman Gill 50+ no | 1.73 @ feede_lb | 1.58 | 0.6939 | 9.6% | 2.00% | medium |
| 12-19 14:00 IST | India vs Sri Lanka | Ishan Kishan To Score 50 | Ishan Kishan 50+ no | 1.50 @ feede_lb | 1.37 | 0.8119 | 9.5% | 2.00% | medium |

### Why / notes per bet
- **MI Emirates vs Dubai Capitals / 1st innings - Ahmed, Rehan total / Rehan Ahmed under 16.5** - why: Model 62% vs market 50% for under 16.5 runs; form 18.2 runs/inn recency-weighted T20 (n_eff 43.6; last 5: 11, 1, 19, 92, 31), bats in 84% of games played; at Dubai International Cricket Stadium, Dubai: 6 inns avg 16.3; vs MI Emirates: 1 inns avg 1.0; context adj: team H2H context -2%. Notes: 3 market source(s) for fair price; model 0.623 vs market 0.500; assumes bet void if player doesn't bat/bowl - check book rules
- **Nepal vs Namibia / Aasif Sheikh To Score 50 / Aasif Sheikh 50+ yes** - why: Model 21% vs market 21% for 50+ runs; form 25.8 runs/inn recency-weighted ODI (n_eff 33.3; last 5: 12, 8, 17, 19, 19), bats in 98% of games played; at Tribhuvan University International Cricket Ground, Kirtipur: 31 inns avg 28.3; vs Namibia: 10 inns avg 27.9. Notes: 2 market source(s) for fair price; model 0.215 vs market 0.211; milestone: assumes loses if player doesn't bat/bowl (void if not in XI)
- **India vs Sri Lanka / Virat Kohli To Score 50 / Virat Kohli 50+ no** - why: Model 70% vs market 56% for 50+ runs; form 50.8 runs/inn recency-weighted ODI (n_eff 28.7; last 5: 11, 136, 5, 0, 7), bats in 93% of games played; at Narendra Modi Stadium, Ahmedabad: 6 inns avg 24.7; vs Sri Lanka: 17 inns avg 55.5. Notes: 2 market source(s) for fair price; model 0.697 vs market 0.557; milestone: assumes loses if player doesn't bat/bowl (void if not in XI)
- **India vs Sri Lanka / Shubman Gill To Score 50 / Shubman Gill 50+ no** - why: Model 69% vs market 58% for 50+ runs; form 55.1 runs/inn recency-weighted ODI (n_eff 26.4; last 5: 52, 2, 0, 37, 1), bats in 92% of games played; at Narendra Modi Stadium, Ahmedabad: 3 inns avg 44.0; vs Sri Lanka: 11 inns avg 41.5. Notes: 2 market source(s) for fair price; model 0.694 vs market 0.584; milestone: assumes loses if player doesn't bat/bowl (void if not in XI)
- **India vs Sri Lanka / Ishan Kishan To Score 50 / Ishan Kishan 50+ no** - why: Model 81% vs market 66% for 50+ runs; form 40.6 runs/inn recency-weighted ODI (n_eff 11.3; last 5: 64, 26, 46, 27, 14), bats in 87% of games played; at Narendra Modi Stadium, Ahmedabad: 1 inns avg 28.0; vs Sri Lanka: 6 inns avg 34.3. Notes: 2 market source(s) for fair price; model 0.812 vs market 0.663; milestone: assumes loses if player doesn't bat/bowl (void if not in XI)

### Suspect edges (> 30%, NOT alerted - likely a pricing/mapping error)
- 12-18 03:30 IST New Zealand (Women) vs Bangladesh (Women) / To score 50 - Sharmin Akhter / Sharmin Akhter 50+ yes @ 6.50 (feedi_d): edge 38.0%, model 0.2482, market 0.183

Unmatched team names (add to mappings/teams.csv): Amucc (male), Armed Police Force (W) (female), Boland Paarl Rocks (male), Delhi U23 (male), Giants (male), Maharashtra U23 (male), Melbourne Wolves (male), Mighty Thunder (male), Mountaineers (male), Mumbai U23 (male), New South Wales (W) (female), New South Wales Breakers (W) (female), New South Wales Breakers (Wom) (female), New South Wales Breakers (Women) (female), New South Wales Breakers (female), New South Wales Breakers W (female), Punjab U23 (male), Scorpions (male), Tribhuvan Army Club (W) (female), Victorian Royals (male), Westside Falcons (male)

Runtime 256.6s. Snapshot: `odds_20261216T183547Z.jsonl.gz`
