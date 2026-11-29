# Cricket value bets - 2026-11-29 19:00 IST

Decimal odds. Edge = fair probability x odds (after exchange commission) - 1. Stake = quarter-Kelly % of bankroll (capped). Not betting advice; models are rough.

## Sources
- **moviodds_bet365**: ok, 617 prices
- **smarkets**: ok, 370 prices
- **feedg**: error - HTTPError: HTTP Error 402: {"error": {"code": "402", "message": "Payment required"}}
- **feedk**: ok, 36 prices, 2 events
- **feedl**: ok, 219 prices, 11 events
- **feedf**: ok, 70 prices, 5 events
- **feede**: ok, 344 prices, 10 events
- **feedj**: ok, 460 prices, 8 events
- **feedh**: ok, 855 prices, 28 events
- **feedi**: ok, 907 prices, 29 events

Matches starting in next 168h: **23**, markets priced: **255**, value bets: **5** (new alerts: 2). Min edge 5%.

| Start (IST) | Match | Market | Selection | Odds @ source | Fair | Model p | Edge | Stake | Conf |
|---|---|---|---|---|---|---|---|---|---|
| 11-29 20:00 IST | Desert Vipers vs Gulf Giants | Batsman Total Match Sixes | Azmatullah Omarzai under 0.5 | 2.50 @ moviodds_bet365 | 2.31 | 0.5028 | 8.1% | 1.35% | low |
| 11-29 20:00 IST | Desert Vipers vs Gulf Giants | Batter Total Match Fours | Ibrahim Zadran under 2.5 | 1.83 @ moviodds_bet365 | 1.72 | 0.6111 | 6.7% | 2.00% | medium |
| 12-02 13:45 IST | Australia vs England | Aneurin Donald To Score 50 | Aneurin Donald 50+ yes | 5.00 @ feede_lb | 4.24 | 0.2165 | 18.0% | 1.13% | medium |
| 12-02 13:45 IST | Australia vs England | G9182 batter_fours | Philip Salt under 2.5 | 2.00 @ feedi_d | 1.89 | 0.6091 | 5.8% | 1.45% | medium |
| 12-02 13:45 IST | Australia vs England | Batter Total Match Fours | PD Salt under 2.5 | 2.00 @ moviodds_bet365 | 1.89 | 0.6091 | 5.8% | 1.45% | medium |

### Why / notes per bet
- **Desert Vipers vs Gulf Giants / Batsman Total Match Sixes / Azmatullah Omarzai under 0.5** - why: Model 50% vs market 38% for under 0.5 sixes; form 1.4 sixes/inn recency-weighted T20 (n_eff 55.8; last 5: 0, 1, 1, 0, 1), bats in 86% of games played; at Dubai International Cricket Stadium, Dubai: 10 inns avg 1.1; vs Desert Vipers: 2 inns avg 0.5; context adj: venue environment -3%. Notes: 1 market source(s) for fair price; model 0.503 vs market 0.375; assumes bet void if player doesn't bat/bowl - check book rules; price via unofficial Book A mirror - confirm on Book A before betting
- **Desert Vipers vs Gulf Giants / Batter Total Match Fours / Ibrahim Zadran under 2.5** - why: Model 61% vs market 56% for under 2.5 fours; form 2.9 fours/inn recency-weighted T20 (n_eff 38.1; last 5: 0, 5, 4, 4, 0), bats in 96% of games played; at Dubai International Cricket Stadium, Dubai: 9 inns avg 3.4; context adj: at this venue +4%. Notes: 2 market source(s) for fair price; model 0.611 vs market 0.558; assumes bet void if player doesn't bat/bowl - check book rules; price via unofficial Book A mirror - confirm on Book A before betting
- **Australia vs England / Aneurin Donald To Score 50 / Aneurin Donald 50+ yes** - why: Model 22% vs market 25% for 50+ runs; form 29.5 runs/inn recency-weighted T20 (n_eff 36.0; last 5: 7, 32, 85, 10, 13), bats in 98% of games played; vs Australia: 4 inns avg 33.5. Notes: 4 market source(s) for fair price; model 0.216 vs market 0.252; milestone: assumes loses if player doesn't bat/bowl (void if not in XI)
- **Australia vs England / G9182 batter_fours / Philip Salt under 2.5** - why: Model 61% vs market 46% for under 2.5 fours; form 2.7 fours/inn recency-weighted T20 (n_eff 91.2; last 5: 1, 0, 5, 0, 3), bats in 96% of games played; at Manuka Oval, Canberra: 1 inns avg 0.0; vs Australia: 7 inns avg 2.3; context adj: venue environment +3%, at this venue -4%. Notes: 2 market source(s) for fair price; model 0.609 vs market 0.463; assumes bet void if player doesn't bat/bowl - check book rules
- **Australia vs England / Batter Total Match Fours / PD Salt under 2.5** - why: Model 61% vs market 46% for under 2.5 fours; form 2.7 fours/inn recency-weighted T20 (n_eff 91.2; last 5: 1, 0, 5, 0, 3), bats in 96% of games played; at Manuka Oval, Canberra: 1 inns avg 0.0; vs Australia: 7 inns avg 2.3; context adj: venue environment +3%, at this venue -4%. Notes: 2 market source(s) for fair price; model 0.609 vs market 0.463; assumes bet void if player doesn't bat/bowl - check book rules; price via unofficial Book A mirror - confirm on Book A before betting

### Suspect edges (> 30%, NOT alerted - likely a pricing/mapping error)
- 11-30 03:30 IST New Zealand vs India / G1006 / Tom Blundell @ 12.50 (feedi_d): edge 54.6%, model 0.0806, market 0.1468

Unmatched team names (add to mappings/teams.csv): Central Zone (W) (female), Central Zone (Women) (female), Central Zone (male), Danube Titans (W) (female), East Zone (W) (female), Muscat Shaheens (W) (female), Muscat Thunders (W) (female), North East Zone (W) (female), North Zone (W) (female), North Zone (Women) (female), North Zone (male), Nrna (male), South Zone (W) (female), South Zone (Women) (female), South Zone (male), Tribhuwan Army Club (male), West Zone (W) (female), West Zone (Women) (female), West Zone (male)

Runtime 384.4s. Snapshot: `odds_20261129T133041Z.jsonl.gz`
