# Cricket value bets - 2026-12-21 08:11 IST

Decimal odds. Edge = fair probability x odds (after exchange commission) - 1. Stake = quarter-Kelly % of bankroll (capped). Not betting advice; models are rough.

## Sources
- **moviodds_bet365**: ok, 22 prices
- **smarkets**: ok, 412 prices
- **feedj**: skipped - Feed J listing HTTP 503
- **feedk**: ok, 215 prices, 4 events
- **feedl**: ok, 729 prices, 28 events
- **feedg**: ok, 32 prices, 4 events
- **feedh**: ok, 2148 prices, 54 events
- **feedf**: ok, 314 prices, 8 events
- **feede**: ok, 1198 prices, 24 events
- **feedi**: ok, 1236 prices, 24 events

Matches starting in next 168h: **32**, markets priced: **418**, value bets: **5** (new alerts: 0). Min edge 5%.

| Start (IST) | Match | Market | Selection | Odds @ source | Fair | Model p | Edge | Stake | Conf |
|---|---|---|---|---|---|---|---|---|---|
| 12-21 13:00 IST | Melbourne Stars vs Brisbane Heat | GJ Maxwell (Melbourne Stars) to Score a Fifty in the Match | GJ Maxwell 50+ no | 1.34 @ feedl | 1.21 | 0.8794 | 10.7% | 2.00% | medium |
| 12-22 13:45 IST | Sydney Sixers vs Melbourne Renegades | Oliver Davies Runs Adv | Oliver Davies under 18.5 | 1.91 @ feedg_f | 1.81 | 0.6135 | 5.2% | 1.43% | medium |
| 12-22 17:30 IST | South Africa (W) vs India (W) | To score a Half-Century | Pratika Rawal 50+ no | 1.47 @ feedk_leoal | 1.37 | 0.7612 | 7.1% | 2.00% | medium |
| 12-22 17:30 IST | South Africa (Women) vs India (Women) | To score 50 - Harmanpreet Kaur | Harmanpreet Kaur 50+ no | 1.50 @ feedi_d | 1.40 | 0.7829 | 6.9% | 2.00% | medium |
| 12-22 17:30 IST | South Africa W vs India W | 1st innings - Bosch, Anneke total | Anneke Bosch under 21.5 | 1.90 @ feedf_p | 1.79 | 0.622 | 6.4% | 1.77% | medium |

### Why / notes per bet
- **Melbourne Stars vs Brisbane Heat / GJ Maxwell (Melbourne Stars) to Score a Fifty in the Match / GJ Maxwell 50+ no** - why: Model 88% vs market 78% for 50+ runs; form 20.6 runs/inn recency-weighted T20 (n_eff 73.1; last 5: 53, 3, 21, 82, 13), bats in 90% of games played; at Junction Oval, Melbourne: 1 inns avg 4.0; vs Brisbane Heat: 13 inns avg 19.9; context adj: opposition strength +5%. Notes: 2 market source(s) for fair price; model 0.879 vs market 0.783; milestone: assumes loses if player doesn't bat/bowl (void if not in XI)
- **Sydney Sixers vs Melbourne Renegades / Oliver Davies Runs Adv / Oliver Davies under 18.5** - why: Model 61% vs market 50% for under 18.5 runs; form 19.1 runs/inn recency-weighted T20 (n_eff 11.4; last 5: 7, 35, 2, 26, 36), bats in 92% of games played; at Sydney Cricket Ground, Sydney: 3 inns avg 6.0; vs Melbourne Renegades: 5 inns avg 18.6; context adj: opposition strength +4%; weather: high humidity 79%. Notes: 5 market source(s) for fair price; model 0.613 vs market 0.500; assumes bet void if player doesn't bat/bowl - check book rules
- **South Africa (W) vs India (W) / To score a Half-Century / Pratika Rawal 50+ no** - why: Model 76% vs market 70% for 50+ runs; form 44.0 runs/inn recency-weighted ODI (n_eff 19.5; last 5: 24, 0, 59, 61, 100), bats in 89% of games played. Notes: 4 market source(s) for fair price; model 0.761 vs market 0.702; milestone: assumes loses if player doesn't bat/bowl (void if not in XI)
- **South Africa (Women) vs India (Women) / To score 50 - Harmanpreet Kaur / Harmanpreet Kaur 50+ no** - why: Model 78% vs market 66% for 50+ runs; form 44.9 runs/inn recency-weighted ODI (n_eff 23.4; last 5: 98, 110, 126, 25, 54), bats in 85% of games played; vs South Africa Women: 2 inns avg 42.0. Notes: 3 market source(s) for fair price; model 0.783 vs market 0.655; milestone: assumes loses if player doesn't bat/bowl (void if not in XI)
- **South Africa W vs India W / 1st innings - Bosch, Anneke total / Anneke Bosch under 21.5** - why: Model 62% vs market 51% for under 21.5 runs; form 20.9 runs/inn recency-weighted ODI (n_eff 13.2; last 5: 10, 42, 32, 0, 3), bats in 92% of games played. Notes: 4 market source(s) for fair price; model 0.622 vs market 0.509; assumes bet void if player doesn't bat/bowl - check book rules

### Suspect edges (> 30%, NOT alerted - likely a pricing/mapping error)
- 12-21 13:45 IST Melbourne Stars vs Brisbane Heat / To score at least 50 Runs / Paul Walter 50+ yes @ 7.50 (feedk_leoal): edge 42.5%, model 0.1563, market 0.2177
- 12-22 17:30 IST South Africa (Women) vs India (Women) / G1007 / Deepti Sharma @ 11.00 (feedi_d): edge 33.0%, model 0.1069, market 0.1285

Unmatched team names (add to mappings/teams.csv): Amucc (male), Delhi U23 (male), Melbourne Pirates (male), Punjab U23 (male), Tamil Nadu U23 (male), Tasmania (W) (female), Uttar Pradesh U23 (male), Victorian Royals (male)

Runtime 176.2s. Snapshot: `odds_20261221T024107Z.jsonl.gz`
