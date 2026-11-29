# Cricket value bets - 2026-11-29 13:00 IST

Decimal odds. Edge = fair probability x odds (after exchange commission) - 1. Stake = quarter-Kelly % of bankroll (capped). Not betting advice; models are rough.

## Sources
- **moviodds_bet365**: ok, 929 prices
- **feedg**: error - HTTPError: HTTP Error 402: {"error": {"code": "402", "message": "Payment required"}}
- **smarkets**: ok, 374 prices
- **feedl**: ok, 418 prices, 13 events
- **feedk**: ok, 124 prices, 4 events
- **feede**: ok, 364 prices, 12 events
- **feedj**: ok, 431 prices, 4 events
- **feedf**: ok, 270 prices, 10 events
- **feedh**: ok, 980 prices, 28 events
- **feedi**: ok, 1071 prices, 34 events

Matches starting in next 168h: **23**, markets priced: **327**, value bets: **3** (new alerts: 0). Min edge 5%.

| Start (IST) | Match | Market | Selection | Odds @ source | Fair | Model p | Edge | Stake | Conf |
|---|---|---|---|---|---|---|---|---|---|
| 11-29 13:45 IST | Australia vs England | 1st innings - Donald, Aneurin to score 50 | Aneurin Donald 50+ yes | 4.75 @ feedf_p | 4.30 | 0.2199 | 10.4% | 0.70% | medium |
| 11-29 13:45 IST | Australia vs England | M13711 batter_sixes | Philip Salt under 0.5 | 2.28 @ feedj_d | 2.09 | 0.4976 | 9.2% | 1.79% | medium |
| 11-29 15:30 IST | Abu Dhabi Knight Riders vs Sharjah Warriorz | Batsman Total Match Sixes | TL Seifert under 0.5 | 2.75 @ moviodds_bet365 | 2.51 | 0.405 | 9.5% | 1.35% | medium |

### Why / notes per bet
- **Australia vs England / 1st innings - Donald, Aneurin to score 50 / Aneurin Donald 50+ yes** - why: Model 22% vs market 24% for 50+ runs; form 30.1 runs/inn recency-weighted T20 (n_eff 35.0; last 5: 32, 85, 10, 13, 21), bats in 98% of games played; vs Australia: 3 inns avg 42.3; weather: high humidity 92%. Notes: 6 market source(s) for fair price; model 0.220 vs market 0.243; milestone: assumes loses if player doesn't bat/bowl (void if not in XI)
- **Australia vs England / M13711 batter_sixes / Philip Salt under 0.5** - why: Model 50% vs market 46% for under 0.5 sixes; form 1.3 sixes/inn recency-weighted T20 (n_eff 90.2; last 5: 0, 4, 0, 0, 0), bats in 96% of games played; vs Australia: 6 inns avg 1.5; context adj: venue environment -10%; weather: high humidity 92%. Notes: 2 market source(s) for fair price; model 0.498 vs market 0.463; assumes bet void if player doesn't bat/bowl - check book rules
- **Abu Dhabi Knight Riders vs Sharjah Warriorz / Batsman Total Match Sixes / TL Seifert under 0.5** - why: Model 41% vs market 39% for under 0.5 sixes; form 1.5 sixes/inn recency-weighted T20 (n_eff 99.1; last 5: 5, 1, 2, 5, 0), bats in 96% of games played; vs Abu Dhabi Knight Riders: 1 inns avg 1.0; context adj: venue environment +25%. Notes: 2 market source(s) for fair price; model 0.405 vs market 0.392; assumes bet void if player doesn't bat/bowl - check book rules; price via unofficial Book A mirror - confirm on Book A before betting

### Suspect edges (> 30%, NOT alerted - likely a pricing/mapping error)
- 11-29 15:30 IST Abu Dhabi Knight Riders vs Sharjah Warriorz / To score at least 50 Runs / James Rew 50+ yes @ 8.00 (feedk_leoal): edge 32.4%, model 0.1395, market 0.1867
- 11-30 03:30 IST New Zealand vs India / G1006 / Tom Blundell @ 12.50 (feedi_d): edge 54.9%, model 0.0813, market 0.1468

Unmatched team names (add to mappings/teams.csv): Danube Titans (W) (female), Dolphins (W) (female), Elite Cricket Academy (male), Fidelity Titans (W) (female), Garden Route Badgers (W) (female), Garden Route Badgers (female), Kowloon Cricket Club (male), Lions (W) (female), Lions (female), Muscat Shaheens (W) (female), Muscat Thunders (W) (female), Nrna (male), Sunny 11 Pratishtan (male), Titans (W) (female), Tribhuwan Army Club (male)

Runtime 122.3s. Snapshot: `odds_20261129T073040Z.jsonl.gz`
