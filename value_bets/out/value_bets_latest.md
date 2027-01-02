# Cricket value bets - 2027-01-02 09:00 IST

Decimal odds. Edge = fair probability x odds (after exchange commission) - 1. Stake = quarter-Kelly % of bankroll (capped). Not betting advice; models are rough.

## Sources
- **moviodds_bet365**: ok, 18 prices
- **smarkets**: ok, 197 prices
- **feedl**: ok, 403 prices, 13 events
- **feedk**: ok, 224 prices, 5 events
- **feedg**: ok, 80 prices, 4 events
- **feede**: ok, 272 prices, 8 events
- **feedj**: ok, 390 prices, 4 events
- **feedf**: ok, 342 prices, 7 events
- **feedh**: ok, 1167 prices, 27 events
- **feedi**: ok, 1267 prices, 20 events

Matches starting in next 168h: **17**, markets priced: **257**, value bets: **5** (new alerts: 0). Min edge 5%.

| Start (IST) | Match | Market | Selection | Odds @ source | Fair | Model p | Edge | Stake | Conf |
|---|---|---|---|---|---|---|---|---|---|
| 01-02 13:45 IST | Sydney Thunder vs Perth Scorchers | G9181 batter_sixes | David Warner under 0.5 | 2.30 @ feedi_d | 2.11 | 0.5359 | 8.9% | 1.71% | medium |
| 01-03 14:00 IST | India vs Zimbabwe | G9181 batter_sixes | Rohit Gurunath Sharma under 0.5 | 2.62 @ feedi_d | 2.38 | 0.5006 | 10.4% | 1.60% | low |
| 01-03 14:00 IST | India vs Zimbabwe | Virat Kohli To Score 50 | Virat Kohli 50+ no | 1.80 @ feede_lb | 1.64 | 0.6811 | 9.8% | 2.00% | medium |
| 01-03 14:00 IST | India vs Zimbabwe | To score 50 - Rohit Sharma | Rohit Sharma 50+ no | 1.67 @ feedj_d | 1.59 | 0.6781 | 5.0% | 1.87% | medium |
| 01-04 05:00 IST | Australia vs New Zealand | G9182 batter_fours | Henry Nicholls under 7.5 | 1.91 @ feedi_d | 1.82 | 0.6308 | 5.1% | 1.41% | low |

### Why / notes per bet
- **Sydney Thunder vs Perth Scorchers / G9181 batter_sixes / David Warner under 0.5** - why: Model 54% vs market 42% for under 0.5 sixes; form 1.0 sixes/inn recency-weighted T20 (n_eff 56.8; last 5: 0, 2, 0, 2, 2), bats in 99% of games played; at Sydney Showground Stadium Sydney: 11 inns avg 1.6; vs Perth Scorchers: 5 inns avg 0.6; context adj: venue environment -3%. Notes: 2 market source(s) for fair price; model 0.536 vs market 0.422; assumes bet void if player doesn't bat/bowl - check book rules
- **India vs Zimbabwe / G9181 batter_sixes / Rohit Gurunath Sharma under 0.5** - why: Model 50% vs market 35% for under 0.5 sixes; form 2.2 sixes/inn recency-weighted ODI (n_eff 31.8; last 5: 0, 11, 4, 0, 0), bats in 95% of games played; at Eden Gardens, Kolkata: 3 inns avg 1.0; context adj: venue environment -4%; weather: cloud cover 91%. Notes: 1 market source(s) for fair price; model 0.501 vs market 0.355; assumes bet void if player doesn't bat/bowl - check book rules
- **India vs Zimbabwe / Virat Kohli To Score 50 / Virat Kohli 50+ no** - why: Model 68% vs market 55% for 50+ runs; form 52.7 runs/inn recency-weighted ODI (n_eff 29.1; last 5: 107, 11, 136, 5, 0), bats in 93% of games played; at Eden Gardens, Kolkata: 4 inns avg 63.0; weather: cloud cover 91%. Notes: 5 market source(s) for fair price; model 0.681 vs market 0.551; milestone: assumes loses if player doesn't bat/bowl (void if not in XI)
- **India vs Zimbabwe / To score 50 - Rohit Sharma / Rohit Sharma 50+ no** - why: Model 68% vs market 59% for 50+ runs; form 50.1 runs/inn recency-weighted ODI (n_eff 31.8; last 5: 25, 179, 116, 7, 0), bats in 95% of games played; at Eden Gardens, Kolkata: 3 inns avg 21.3; weather: cloud cover 91%. Notes: 5 market source(s) for fair price; model 0.678 vs market 0.589; milestone: assumes loses if player doesn't bat/bowl (void if not in XI)
- **Australia vs New Zealand / G9182 batter_fours / Henry Nicholls under 7.5** - why: Model 63% vs market 49% for under 7.5 fours; form 8.5 fours/inn recency-weighted MULTI (n_eff 27.5; last 5: 0, 6, 12, 1, 24), bats in 98% of games played; venue unknown/unmatched (venue terms neutral); vs Australia: 7 inns avg 4.3; context adj: opposition strength -5%, vs this opposition -6%. Notes: 1 market source(s) for fair price; model 0.631 vs market 0.485; assumes bet void if player doesn't bat/bowl - check book rules

### Suspect edges (> 30%, NOT alerted - likely a pricing/mapping error)
- 01-02 13:00 IST Sydney Thunder vs Perth Scorchers / To score at least 50 Runs / Cameron Bancroft 50+ yes @ 7.50 (feedk_leoal): edge 33.7%, model 0.1363, market 0.2127

Unmatched team names (add to mappings/teams.csv): Hyderabad Kingsmen Academy (male), Khan Research Laboratories (male), Khan Research Labs (male), Markhor IT Solutions (male), Markhor It Solutions (male), Oil & Gas Development Company Limited (male), Oil And Gas Development Company Limited (male), Pirates (male), State Bank (male), Sui Northern Gas (male), Sui Northern Gas Pipelines Limited (male)

Runtime 121.2s. Snapshot: `odds_20270102T033045Z.jsonl.gz`
