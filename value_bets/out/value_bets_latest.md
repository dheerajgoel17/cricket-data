# Cricket value bets - 2026-11-29 20:00 IST

Decimal odds. Edge = fair probability x odds (after exchange commission) - 1. Stake = quarter-Kelly % of bankroll (capped). Not betting advice; models are rough.

## Sources
- **moviodds_bet365**: ok, 354 prices
- **feedg**: error - HTTPError: HTTP Error 402: {"error": {"code": "402", "message": "Payment required"}}
- **smarkets**: ok, 336 prices
- **feedk**: ok, 4 prices, 1 events
- **feedl**: ok, 94 prices, 12 events
- **feedf**: ok, 0 prices, 4 events
- **feede**: ok, 352 prices, 10 events
- **feedj**: ok, 324 prices, 7 events
- **feedh**: ok, 869 prices, 28 events
- **feedi**: ok, 909 prices, 28 events

Matches starting in next 168h: **24**, markets priced: **224**, value bets: **3** (new alerts: 0). Min edge 5%.

| Start (IST) | Match | Market | Selection | Odds @ source | Fair | Model p | Edge | Stake | Conf |
|---|---|---|---|---|---|---|---|---|---|
| 12-02 13:45 IST | Australia vs England | Aneurin Donald To Score 50 | Aneurin Donald 50+ yes | 5.00 @ feede_lb | 4.24 | 0.2165 | 18.0% | 1.13% | medium |
| 12-02 13:45 IST | Australia vs England | G9182 batter_fours | Philip Salt under 2.5 | 2.00 @ feedi_d | 1.89 | 0.6091 | 5.8% | 1.45% | medium |
| 12-02 13:45 IST | Australia vs England | Batter Total Match Fours | PD Salt under 2.5 | 2.00 @ moviodds_bet365 | 1.89 | 0.6091 | 5.8% | 1.45% | medium |

### Why / notes per bet
- **Australia vs England / Aneurin Donald To Score 50 / Aneurin Donald 50+ yes** - why: Model 22% vs market 25% for 50+ runs; form 29.5 runs/inn recency-weighted T20 (n_eff 36.0; last 5: 7, 32, 85, 10, 13), bats in 98% of games played; vs Australia: 4 inns avg 33.5. Notes: 4 market source(s) for fair price; model 0.216 vs market 0.252; milestone: assumes loses if player doesn't bat/bowl (void if not in XI)
- **Australia vs England / G9182 batter_fours / Philip Salt under 2.5** - why: Model 61% vs market 46% for under 2.5 fours; form 2.7 fours/inn recency-weighted T20 (n_eff 91.2; last 5: 1, 0, 5, 0, 3), bats in 96% of games played; at Manuka Oval, Canberra: 1 inns avg 0.0; vs Australia: 7 inns avg 2.3; context adj: venue environment +3%, at this venue -4%. Notes: 2 market source(s) for fair price; model 0.609 vs market 0.463; assumes bet void if player doesn't bat/bowl - check book rules
- **Australia vs England / Batter Total Match Fours / PD Salt under 2.5** - why: Model 61% vs market 46% for under 2.5 fours; form 2.7 fours/inn recency-weighted T20 (n_eff 91.2; last 5: 1, 0, 5, 0, 3), bats in 96% of games played; at Manuka Oval, Canberra: 1 inns avg 0.0; vs Australia: 7 inns avg 2.3; context adj: venue environment +3%, at this venue -4%. Notes: 2 market source(s) for fair price; model 0.609 vs market 0.463; assumes bet void if player doesn't bat/bowl - check book rules; price via unofficial Book A mirror - confirm on Book A before betting

### Suspect edges (> 30%, NOT alerted - likely a pricing/mapping error)
- 11-30 03:30 IST New Zealand vs India / G1006 / Tom Blundell @ 12.50 (feedi_d): edge 54.6%, model 0.0806, market 0.1468

Unmatched team names (add to mappings/teams.csv): Bagmati Province (male), Central Zone (W) (female), Central Zone (Women) (female), Central Zone (male), Danube Titans (W) (female), East Zone (W) (female), Muscat Shaheens (W) (female), Muscat Thunders (W) (female), North East Zone (W) (female), North Zone (W) (female), North Zone (Women) (female), North Zone (male), Nrna (male), South Zone (W) (female), South Zone (Women) (female), South Zone (male), Tribhuwan Army Club (male), West Zone (W) (female), West Zone (Women) (female), West Zone (male)

Runtime 131.3s. Snapshot: `odds_20261129T143041Z.jsonl.gz`
