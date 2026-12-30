# Cricket value bets - 2026-12-30 19:00 IST

Decimal odds. Edge = fair probability x odds (after exchange commission) - 1. Stake = quarter-Kelly % of bankroll (capped). Not betting advice; models are rough.

## Sources
- **moviodds_bet365**: ok, 18 prices
- **smarkets**: ok, 539 prices
- **feedg**: ok, 16 prices, 2 events
- **feedl**: ok, 741 prices, 19 events
- **feedk**: ok, 214 prices, 4 events
- **feedf**: ok, 174 prices, 4 events
- **feede**: ok, 332 prices, 13 events
- **feedj**: ok, 511 prices, 7 events
- **feedh**: ok, 2018 prices, 19 events
- **feedi**: ok, 1806 prices, 19 events

Matches starting in next 168h: **22**, markets priced: **341**, value bets: **3** (new alerts: 0). Min edge 5%.

| Start (IST) | Match | Market | Selection | Odds @ source | Fair | Model p | Edge | Stake | Conf |
|---|---|---|---|---|---|---|---|---|---|
| 12-31 13:45 IST | Adelaide Strikers vs Melbourne Stars | 1st innings - Stokes, Ben total | Ben Stokes under 18.5 | 1.90 @ feedf_p | 1.77 | 0.6437 | 7.3% | 2.00% | medium |
| 12-31 13:45 IST | Adelaide Strikers vs Melbourne Stars | M13700 batter_runs | Mackenzie Harvey under 17.5 | 1.82 @ feedj_d | 1.71 | 0.6475 | 6.4% | 1.96% | medium |
| 01-01 10:30 IST | Melbourne Renegades vs Sydney Sixers | To score 50 - Josh Philippe | Josh Philippe 50+ no | 1.36 @ feedi_d | 1.27 | 0.8492 | 7.2% | 2.00% | medium |

### Why / notes per bet
- **Adelaide Strikers vs Melbourne Stars / 1st innings - Stokes, Ben total / Ben Stokes under 18.5** - why: Model 64% vs market 50% for under 18.5 runs; form 18.3 runs/inn recency-weighted T20 (n_eff 8.8; last 5: 25, 6, 19, 34, 2), bats in 91% of games played; at Adelaide Oval, Adelaide: 1 inns avg 6.0; vs Melbourne Stars: 1 inns avg 19.0; context adj: opposition strength -1%. Notes: 3 market source(s) for fair price; model 0.644 vs market 0.500; assumes bet void if player doesn't bat/bowl - check book rules
- **Adelaide Strikers vs Melbourne Stars / M13700 batter_runs / Mackenzie Harvey under 17.5** - why: Model 65% vs market 53% for under 17.5 runs; form 17.5 runs/inn recency-weighted T20 (n_eff 12.4; last 5: 35, 14, 48, 14, 1), bats in 86% of games played; at Adelaide Oval, Adelaide: 7 inns avg 18.7; vs Melbourne Stars: 9 inns avg 26.7; context adj: opposition strength -1%. Notes: 2 market source(s) for fair price; model 0.647 vs market 0.533; assumes bet void if player doesn't bat/bowl - check book rules
- **Melbourne Renegades vs Sydney Sixers / To score 50 - Josh Philippe / Josh Philippe 50+ no** - why: Model 85% vs market 73% for 50+ runs; form 26.4 runs/inn recency-weighted T20 (n_eff 41.3; last 5: 28, 40, 42, 94, 19), bats in 92% of games played; at Melbourne Cricket Ground, Melbourne: 10 inns avg 22.3; vs Melbourne Renegades: 14 inns avg 34.0; context adj: opposition strength +3%. Notes: 4 market source(s) for fair price; model 0.849 vs market 0.734; milestone: assumes loses if player doesn't bat/bowl (void if not in XI)

### Suspect edges (> 30%, NOT alerted - likely a pricing/mapping error)
- 12-31 17:30 IST Acme vs Blue Star / Blue Star top batsman / Anamul Haque Enam @ 11.00 (smarkets): edge 57.9%, model 0.1973, market 0.1187
- 12-31 17:30 IST Acme vs Blue Star / Top Batsman - Blue Star / Anamul Haque Enam @ 12.00 (feedh_d): edge 75.5%, model 0.1973, market 0.1187

Unmatched team names (add to mappings/teams.csv): Central Districts Stags (male), Central Hinds (W) (female), Central Hinds (Wom) (female), Central Hinds (Women) (female), Central Hinds (female), GHK Properties (male), Khan Research Laboratories (male), Markhor It Solutions (male), Oil And Gas Development Company Limited (male), State Bank (male), Sui Northern Gas Pipelines Limited (male)

Runtime 180.0s. Snapshot: `odds_20261230T133052Z.jsonl.gz`
