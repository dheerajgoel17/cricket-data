# Cricket value bets - 2026-12-16 23:00 IST

Decimal odds. Edge = fair probability x odds (after exchange commission) - 1. Stake = quarter-Kelly % of bankroll (capped). Not betting advice; models are rough.

## Sources
- **moviodds_bet365**: ok, 28 prices
- **smarkets**: ok, 563 prices
- **feedk**: ok, 242 prices, 6 events
- **feedl**: ok, 890 prices, 31 events
- **feedf**: ok, 282 prices, 5 events
- **feedg**: ok, 40 prices, 7 events
- **feede**: ok, 830 prices, 26 events
- **feedh**: ok, 2436 prices, 77 events
- **feedj**: ok, 731 prices, 15 events
- **feedi**: ok, 3125 prices, 45 events

Matches starting in next 168h: **47**, markets priced: **501**, value bets: **4** (new alerts: 1). Min edge 5%.

| Start (IST) | Match | Market | Selection | Odds @ source | Fair | Model p | Edge | Stake | Conf |
|---|---|---|---|---|---|---|---|---|---|
| 12-17 13:45 IST | Hobart Hurricanes vs Brisbane Heat | M13700 batter_runs | Nikhil Chaudhary under 20.5 | 1.82 @ feedj_d | 1.71 | 0.6451 | 6.2% | 1.90% | medium |
| 12-17 20:00 IST | MI Emirates vs Dubai Capitals | 1st innings - Ahmed, Rehan total | Rehan Ahmed under 16.5 | 1.90 @ feedf_p | 1.80 | 0.623 | 5.5% | 1.53% | medium |
| 12-18 03:30 IST | New Zealand (W) vs Bangladesh (W) | New Zealand (W) top batsman (New Zealand Women) | Brooke Halliday | 8.20 @ smarkets | 7.19 | 0.1682 | 11.9% | 0.42% | medium |
| 12-18 08:45 IST | Nepal vs Namibia | Aasif Sheikh To Score 50 | Aasif Sheikh 50+ yes | 5.00 @ feede_lb | 4.70 | 0.2147 | 6.4% | 0.40% | medium |

### Why / notes per bet
- **Hobart Hurricanes vs Brisbane Heat / M13700 batter_runs / Nikhil Chaudhary under 20.5** - why: Model 65% vs market 53% for under 20.5 runs; form 21.0 runs/inn recency-weighted T20 (n_eff 34.7; last 5: 3, 12, 19, 45, 66), bats in 91% of games played; at Bellerive Oval, Hobart: 14 inns avg 25.1; vs Brisbane Heat: 3 inns avg 36.7; context adj: team H2H context -4%. Notes: 2 market source(s) for fair price; model 0.645 vs market 0.533; assumes bet void if player doesn't bat/bowl - check book rules
- **MI Emirates vs Dubai Capitals / 1st innings - Ahmed, Rehan total / Rehan Ahmed under 16.5** - why: Model 62% vs market 50% for under 16.5 runs; form 18.2 runs/inn recency-weighted T20 (n_eff 43.6; last 5: 11, 1, 19, 92, 31), bats in 84% of games played; at Dubai International Cricket Stadium, Dubai: 6 inns avg 16.3; vs MI Emirates: 1 inns avg 1.0; context adj: team H2H context -2%. Notes: 3 market source(s) for fair price; model 0.623 vs market 0.500; assumes bet void if player doesn't bat/bowl - check book rules
- **New Zealand (W) vs Bangladesh (W) / New Zealand (W) top batsman / Brooke Halliday** - why: Model 17% vs market 12%: Monte Carlo over both XIs from recency-weighted ODI scores, picked 100% of last team games; model re-centred on the market (offset 0.0). Notes: 2 market source(s) for fair price; model 0.168 vs market 0.123
- **Nepal vs Namibia / Aasif Sheikh To Score 50 / Aasif Sheikh 50+ yes** - why: Model 21% vs market 21% for 50+ runs; form 25.8 runs/inn recency-weighted ODI (n_eff 33.3; last 5: 12, 8, 17, 19, 19), bats in 98% of games played; at Tribhuvan University International Cricket Ground, Kirtipur: 31 inns avg 28.3; vs Namibia: 10 inns avg 27.9. Notes: 2 market source(s) for fair price; model 0.215 vs market 0.211; milestone: assumes loses if player doesn't bat/bowl (void if not in XI)

### Suspect edges (> 30%, NOT alerted - likely a pricing/mapping error)
- 12-18 03:30 IST New Zealand vs Bangladesh / Top Batsman - New Zealand / Brooke Halliday @ 8.80 (feedh_d): edge 54.3%, model 0.1682, market 0.1792
- 12-18 03:30 IST New Zealand (Women) vs Bangladesh (Women) / To score 50 - Sharmin Akhter / Sharmin Akhter 50+ yes @ 6.50 (feedi_d): edge 38.0%, model 0.2482, market 0.183

Unmatched team names (add to mappings/teams.csv): Amucc (male), Armed Police Force (W) (female), Boland Paarl Rocks (male), Delhi U23 (male), Maharashtra U23 (male), Melbourne Wolves (male), Mighty Thunder (male), Mountaineers (male), Mumbai U23 (male), New South Wales (W) (female), New South Wales Breakers (W) (female), New South Wales Breakers (Wom) (female), New South Wales Breakers (Women) (female), New South Wales Breakers (female), New South Wales Breakers W (female), Punjab U23 (male), Tribhuvan Army Club (W) (female), Victorian Royals (male), Westside Falcons (male)

Runtime 254.4s. Snapshot: `odds_20261216T173043Z.jsonl.gz`
