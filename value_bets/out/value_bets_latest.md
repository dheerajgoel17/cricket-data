# Cricket value bets - 2026-11-29 04:00 IST

Decimal odds. Edge = fair probability x odds (after exchange commission) - 1. Stake = quarter-Kelly % of bankroll (capped). Not betting advice; models are rough.

## Sources
- **moviodds_bet365**: ok, 1551 prices
- **feedg**: error - HTTPError: HTTP Error 402: {"error": {"code": "402", "message": "Payment required"}}
- **smarkets**: ok, 510 prices
- **feedl**: ok, 410 prices, 18 events
- **feedk**: ok, 188 prices, 5 events
- **feede**: ok, 446 prices, 15 events
- **feedj**: ok, 253 prices, 3 events
- **feedf**: ok, 472 prices, 8 events
- **feedh**: ok, 1288 prices, 71 events
- **feedi**: ok, 1432 prices, 60 events

Matches starting in next 168h: **35**, markets priced: **445**, value bets: **4** (new alerts: 0). Min edge 5%.

| Start (IST) | Match | Market | Selection | Odds @ source | Fair | Model p | Edge | Stake | Conf |
|---|---|---|---|---|---|---|---|---|---|
| 11-29 06:30 IST | Brisbane Heat (W) vs Perth Scorchers (W) | Batsman Match Runs | BL Mooney under 29.5 | 1.83 @ moviodds_bet365 | 1.74 | 0.6218 | 5.4% | 1.61% | medium |
| 11-29 10:00 IST | Adelaide Strikers (W) vs Hobart Hurricanes (W) | Batsman Match Runs | E de Broughe under 18.5 | 1.83 @ moviodds_bet365 | 1.73 | 0.6311 | 6.1% | 1.84% | medium |
| 11-29 13:45 IST | Australia vs England | 1st innings - Donald, Aneurin to score 50 | Aneurin Donald 50+ yes | 4.75 @ feedf_p | 4.29 | 0.2199 | 10.7% | 0.71% | medium |
| 11-29 15:30 IST | Abu Dhabi Knight Riders vs Sharjah Warriorz | Batsman Total Match Sixes | TL Seifert under 0.5 | 2.75 @ moviodds_bet365 | 2.51 | 0.405 | 9.4% | 1.35% | medium |

### Why / notes per bet
- **Brisbane Heat (W) vs Perth Scorchers (W) / Batsman Match Runs / BL Mooney under 29.5** - why: Model 62% vs market 54% for under 29.5 runs; form 31.8 runs/inn recency-weighted T20 (n_eff 82.5; last 5: 7, 21, 2, 7, 28), bats in 97% of games played; at Karen Rolton Oval, Adelaide, South Australia: 5 inns avg 47.6. Notes: 2 market source(s) for fair price; model 0.622 vs market 0.536; assumes bet void if player doesn't bat/bowl - check book rules; price via unofficial Book A mirror - confirm on Book A before betting
- **Adelaide Strikers (W) vs Hobart Hurricanes (W) / Batsman Match Runs / E de Broughe under 18.5** - why: Model 63% vs market 54% for under 18.5 runs; form 19.3 runs/inn recency-weighted T20 (n_eff 16.2; last 5: 28, 6, 0, 4, 51), bats in 92% of games played; at Karen Rolton Oval, Adelaide, South Australia: 1 inns avg 4.0; vs Hobart Hurricanes Women: 1 inns avg 40.0; context adj: team H2H context +2%. Notes: 2 market source(s) for fair price; model 0.631 vs market 0.536; assumes bet void if player doesn't bat/bowl - check book rules; price via unofficial Book A mirror - confirm on Book A before betting
- **Australia vs England / 1st innings - Donald, Aneurin to score 50 / Aneurin Donald 50+ yes** - why: Model 22% vs market 24% for 50+ runs; form 30.1 runs/inn recency-weighted T20 (n_eff 35.1; last 5: 32, 85, 10, 13, 21), bats in 98% of games played; vs Australia: 3 inns avg 42.3; weather: rain chance up to 41%, high humidity 86%. Notes: 6 market source(s) for fair price; model 0.220 vs market 0.244; milestone: assumes loses if player doesn't bat/bowl (void if not in XI)
- **Abu Dhabi Knight Riders vs Sharjah Warriorz / Batsman Total Match Sixes / TL Seifert under 0.5** - why: Model 41% vs market 39% for under 0.5 sixes; form 1.5 sixes/inn recency-weighted T20 (n_eff 99.2; last 5: 5, 1, 2, 5, 0), bats in 96% of games played; vs Abu Dhabi Knight Riders: 1 inns avg 1.0; context adj: venue environment +25%. Notes: 2 market source(s) for fair price; model 0.405 vs market 0.392; assumes bet void if player doesn't bat/bowl - check book rules; price via unofficial Book A mirror - confirm on Book A before betting

### Suspect edges (> 30%, NOT alerted - likely a pricing/mapping error)
- 11-29 10:00 IST Adelaide Strikers (W) vs Hobart Hurricanes (W) / Batsman Total Match Sixes / ME Bouchier over 0.5 @ 6.00 (moviodds_bet365): edge 46.0%, model 0.3, market 0.197
- 11-29 10:00 IST Adelaide Strikers (Women) vs Hobart Hurricanes (Women) / G9181 batter_sixes / Maia Bouchier over 0.5 @ 6.00 (feedi_d): edge 46.0%, model 0.3, market 0.197
- 11-29 15:30 IST Abu Dhabi Knight Riders vs Sharjah Warriorz / To score at least 50 Runs / James Rew 50+ yes @ 8.00 (feedk_leoal): edge 32.4%, model 0.1396, market 0.1867

Unmatched team names (add to mappings/teams.csv): Central Hinds (W) (female), Danube Titans (W) (female), Dolphins (W) (female), Dolphins (Women) (female), Dolphins (female), Easterns (male), Elite Cricket Academy (male), Fidelity Titans (W) (female), Garden Route Badgers (W) (female), Garden Route Badgers (female), Karnali Province (male), Kowloon Cricket Club (male), Lions (W) (female), Lions (Women) (female), Lions (female), Lumbini Province (male), Muscat Shaheens (W) (female), Muscat Thunders (W) (female), Nrna (male), South Western Districts (Women) (female), South Western Districts (male), Sunny 11 Pratishtan (male), Titans (W) (female), Titans (Women) (female), Titans (female), Tribhuwan Army Club (male)

Runtime 213.3s. Snapshot: `odds_20261128T223035Z.jsonl.gz`
