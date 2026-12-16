# Cricket value bets - 2026-12-16 20:06 IST

Decimal odds. Edge = fair probability x odds (after exchange commission) - 1. Stake = quarter-Kelly % of bankroll (capped). Not betting advice; models are rough.

## Sources
- **moviodds_bet365**: ok, 26 prices
- **smarkets**: ok, 531 prices
- **feedl**: ok, 832 prices, 26 events
- **feedk**: ok, 242 prices, 6 events
- **feedg**: ok, 24 prices, 4 events
- **feedf**: ok, 250 prices, 5 events
- **feede**: ok, 776 prices, 25 events
- **feedh**: ok, 2135 prices, 59 events
- **feedj**: ok, 759 prices, 14 events
- **feedi**: ok, 3071 prices, 38 events

Matches starting in next 168h: **36**, markets priced: **453**, value bets: **3** (new alerts: 0). Min edge 5%.

| Start (IST) | Match | Market | Selection | Odds @ source | Fair | Model p | Edge | Stake | Conf |
|---|---|---|---|---|---|---|---|---|---|
| 12-17 13:45 IST | Hobart Hurricanes vs Brisbane Heat | M13700 batter_runs | Nikhil Chaudhary under 20.5 | 1.82 @ feedj_d | 1.71 | 0.6451 | 6.2% | 1.90% | medium |
| 12-18 03:30 IST | New Zealand (W) vs Bangladesh (W) | New Zealand (W) top batsman (New Zealand Women) | Brooke Halliday | 8.20 @ smarkets | 7.19 | 0.1683 | 11.9% | 0.42% | medium |
| 12-18 10:00 IST | Sri Lanka vs Australia | Vishmi Gunaratne To Score 50 | Vishmi Gunaratne 50+ yes | 5.00 @ feede_lb | 4.16 | 0.221 | 20.2% | 1.26% | medium |

### Why / notes per bet
- **Hobart Hurricanes vs Brisbane Heat / M13700 batter_runs / Nikhil Chaudhary under 20.5** - why: Model 65% vs market 53% for under 20.5 runs; form 21.0 runs/inn recency-weighted T20 (n_eff 34.7; last 5: 3, 12, 19, 45, 66), bats in 91% of games played; at Bellerive Oval, Hobart: 14 inns avg 25.1; vs Brisbane Heat: 3 inns avg 36.7; context adj: team H2H context -4%. Notes: 2 market source(s) for fair price; model 0.645 vs market 0.533; assumes bet void if player doesn't bat/bowl - check book rules
- **New Zealand (W) vs Bangladesh (W) / New Zealand (W) top batsman / Brooke Halliday** - why: Model 17% vs market 12%: Monte Carlo over both XIs from recency-weighted ODI scores, picked 100% of last team games; model re-centred on the market (offset 0.0). Notes: 2 market source(s) for fair price; model 0.168 vs market 0.123
- **Sri Lanka vs Australia / Vishmi Gunaratne To Score 50 / Vishmi Gunaratne 50+ yes** - why: Model 22% vs market 26% for 50+ runs; form 33.4 runs/inn recency-weighted ODI (n_eff 16.0; last 5: 87, 12, 123, 28, 26), bats in 94% of games played; at Rangiri Dambulla International Stadium, Dambulla: 1 inns avg 87.0; vs Australia: 1 inns avg 87.0; weather: rain chance up to 86%, high humidity 90%, cloud cover 100%. Notes: 3 market source(s) for fair price; model 0.221 vs market 0.256; milestone: assumes loses if player doesn't bat/bowl (void if not in XI); RAIN RISK: up to 86% rain chance, 3.6 mm forecast during the match - shortened match or void props possible

### Suspect edges (> 30%, NOT alerted - likely a pricing/mapping error)
- 12-18 03:30 IST New Zealand vs Bangladesh / Top Batsman - New Zealand / Brooke Halliday @ 8.80 (feedh_d): edge 54.4%, model 0.1683, market 0.1792
- 12-17 23:30 IST West Indies (Women) vs Pakistan (Women) / G1007 / Fatima Sana @ 13.00 (feedi_d): edge 39.0%, model 0.1026, market 0.1092
- 12-17 23:30 IST West Indies (Women) vs Pakistan (Women) / G2520 / Fatima Sana @ 13.00 (feedi_d): edge 39.0%, model 0.1026, market 0.1092
- 12-18 03:30 IST New Zealand (Women) vs Bangladesh (Women) / To score 50 - Sharmin Akhter / Sharmin Akhter 50+ yes @ 6.50 (feedi_d): edge 38.0%, model 0.2482, market 0.183

Unmatched team names (add to mappings/teams.csv): Amucc (male), Armed Police Force (W) (female), Boland Paarl Rocks (male), Melbourne Wolves (male), Mountaineers (male), New South Wales (W) (female), New South Wales Breakers (W) (female), New South Wales Breakers (Wom) (female), New South Wales Breakers (Women) (female), New South Wales Breakers (female), New South Wales Breakers W (female), Scorpions (male), Tribhuvan Army Club (W) (female), Victorian Royals (male), Westside Falcons (male)

Runtime 204.1s. Snapshot: `odds_20261216T143657Z.jsonl.gz`
