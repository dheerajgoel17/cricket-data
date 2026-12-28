# Cricket value bets - 2026-12-28 08:36 IST

Decimal odds. Edge = fair probability x odds (after exchange commission) - 1. Stake = quarter-Kelly % of bankroll (capped). Not betting advice; models are rough.

## Sources
- **moviodds_bet365**: ok, 10 prices
- **smarkets**: ok, 387 prices
- **feedl**: ok, 434 prices, 16 events
- **feedf**: ok, 24 prices, 1 events, stopped URLError
- **feedg**: ok, 32 prices, 4 events
- **feede**: ok, 188 prices, 8 events
- **feedk**: ok, 240 prices, 8 events
- **feedj**: ok, 573 prices, 7 events
- **feedh**: ok, 1579 prices, 39 events
- **feedi**: ok, 1488 prices, 25 events

Matches starting in next 168h: **21**, markets priced: **263**, value bets: **5** (new alerts: 0). Min edge 5%.

| Start (IST) | Match | Market | Selection | Odds @ source | Fair | Model p | Edge | Stake | Conf |
|---|---|---|---|---|---|---|---|---|---|
| 12-28 13:45 IST | Brisbane Heat vs Adelaide Strikers | Batsman Runs - Harvey, Mackenzie | Mackenzie Harvey under 17.5 | 1.85 @ feedh_d | 1.74 | 0.6524 | 6.3% | 1.86% | medium |
| 12-28 13:45 IST | Brisbane Heat vs Adelaide Strikers | G9182 batter_fours | Tim Robinson under 1.5 | 2.10 @ feedi_d | 1.99 | 0.5788 | 5.7% | 1.30% | medium |
| 12-28 17:30 IST | Fortune vs Seven Rings Cement | To score 50 - Najmul Hossain Shanto | Najmul Hossain Shanto 50+ no | 1.26 @ feedj_d | 1.18 | 0.887 | 6.6% | 2.00% | medium |
| 12-29 13:45 IST | Hobart Hurricanes vs Melbourne Stars | G9182 batter_fours | Shai Hope under 2.5 | 1.91 @ feedi_d | 1.77 | 0.647 | 8.1% | 2.00% | medium |
| 12-29 21:30 IST | South Africa (Women) vs India (Women) | To score 50 - Tazmin Brits | Tazmin Brits 50+ no | 1.30 @ feedi_d | 1.22 | 0.853 | 6.7% | 2.00% | medium |

### Why / notes per bet
- **Brisbane Heat vs Adelaide Strikers / Batsman Runs - Harvey, Mackenzie / Mackenzie Harvey under 17.5** - why: Model 65% vs market 51% for under 17.5 runs; form 15.9 runs/inn recency-weighted T20 (n_eff 11.4; last 5: 14, 48, 14, 1, 0), bats in 85% of games played; vs Brisbane Heat: 8 inns avg 16.2; context adj: opposition strength +4%; weather: high humidity 92%. Notes: 4 market source(s) for fair price; model 0.652 vs market 0.511; assumes bet void if player doesn't bat/bowl - check book rules
- **Brisbane Heat vs Adelaide Strikers / G9182 batter_fours / Tim Robinson under 1.5** - why: Model 58% vs market 44% for under 1.5 fours; form 2.0 fours/inn recency-weighted T20 (n_eff 35.4; last 5: 0, 1, 2, 3, 0), bats in 90% of games played; context adj: team H2H context -7%; weather: high humidity 92%. Notes: 2 market source(s) for fair price; model 0.579 vs market 0.442; assumes bet void if player doesn't bat/bowl - check book rules
- **Fortune vs Seven Rings Cement / To score 50 - Najmul Hossain Shanto / Najmul Hossain Shanto 50+ no** - why: Model 89% vs market 81% for 50+ runs; form 24.5 runs/inn recency-weighted T20 (n_eff 29.5; last 5: 47, 63, 11, 7, 8), bats in 93% of games played; at Sher-e-Bangla National Stadium, Mirpur, Dhaka: 2 inns avg 55.0; context adj: opposition strength -7%; weather: high humidity 85%, cloud cover 74%. Notes: 2 market source(s) for fair price; model 0.887 vs market 0.813; milestone: assumes loses if player doesn't bat/bowl (void if not in XI)
- **Hobart Hurricanes vs Melbourne Stars / G9182 batter_fours / Shai Hope under 2.5** - why: Model 65% vs market 50% for under 2.5 fours; form 2.2 fours/inn recency-weighted T20 (n_eff 81.1; last 5: 4, 3, 1, 4, 1), bats in 98% of games played; at Bellerive Oval, Hobart: 5 inns avg 1.8; context adj: venue environment +6%, team H2H context -5%, at this venue -2%. Notes: 2 market source(s) for fair price; model 0.647 vs market 0.500; assumes bet void if player doesn't bat/bowl - check book rules
- **South Africa (Women) vs India (Women) / To score 50 - Tazmin Brits / Tazmin Brits 50+ no** - why: Model 85% vs market 79% for 50+ runs; form 28.0 runs/inn recency-weighted T20 (n_eff 30.0; last 5: 51, 22, 35, 46, 15), bats in 94% of games played; at JB Marks Oval, Potchefstroom: 2 inns avg 11.5; vs India Women: 1 inns avg 51.0; context adj: opposition strength +2%; weather: rain chance up to 71%, high humidity 88%, cloud cover 75%. Notes: 4 market source(s) for fair price; model 0.853 vs market 0.795; milestone: assumes loses if player doesn't bat/bowl (void if not in XI); RAIN RISK: up to 71% rain chance, 1.3 mm forecast during the match - shortened match or void props possible

### Suspect edges (> 30%, NOT alerted - likely a pricing/mapping error)
- 12-30 13:46 IST Perth Scorchers vs Sydney Thunder / To score at least 50 Runs / Aneurin Donald 50+ yes @ 7.00 (feedk_leoal): edge 35.9%, model 0.1937, market 0.1945

Unmatched team names (add to mappings/teams.csv): Ghani Glass (male), Ghani Value Glass (male), Hyderabad Kingsmen Academy (male), Khan Research Laboratories (male), Khan Research Labs (male), Kingsmen Academy (male), Markhor IT Solutions (male), Markhor It Solutions (male), Oil & Gas Development Company Limited (male), Oil And Gas Development Company Limited (male), State Bank (male), Sui Northern Gas (male), Sui Northern Gas Pipelines Limited (male), Z Sports (male)

Runtime 149.6s. Snapshot: `odds_20261228T030659Z.jsonl.gz`
