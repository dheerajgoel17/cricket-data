# Cricket value bets - 2026-12-22 06:00 IST

Decimal odds. Edge = fair probability x odds (after exchange commission) - 1. Stake = quarter-Kelly % of bankroll (capped). Not betting advice; models are rough.

## Sources
- **moviodds_bet365**: ok, 22 prices
- **smarkets**: ok, 361 prices
- **feedj**: skipped - Feed J listing HTTP 503
- **feedl**: ok, 576 prices, 13 events
- **feedk**: ok, 163 prices, 5 events
- **feede**: ok, 254 prices, 8 events
- **feedg**: ok, 40 prices, 5 events
- **feedf**: ok, 296 prices, 4 events
- **feedh**: ok, 1163 prices, 57 events
- **feedi**: ok, 1788 prices, 22 events

Matches starting in next 168h: **18**, markets priced: **293**, value bets: **4** (new alerts: 1). Min edge 5%.

| Start (IST) | Match | Market | Selection | Odds @ source | Fair | Model p | Edge | Stake | Conf |
|---|---|---|---|---|---|---|---|---|---|
| 12-22 13:45 IST | Sydney Sixers vs Melbourne Renegades | O Davies  Run Adv | O Davies under 18.5 | 1.91 @ feedf_f | 1.81 | 0.6135 | 5.4% | 1.48% | medium |
| 12-22 17:30 IST | South Africa (Women) vs India (Women) | To score 50 - Harmanpreet Kaur | Harmanpreet Kaur 50+ no | 1.50 @ feedi_d | 1.41 | 0.783 | 6.7% | 2.00% | medium |
| 12-22 17:30 IST | South Africa (W) vs India (W) | To score a Half-Century | Pratika Rawal 50+ no | 1.47 @ feedk_leoal | 1.38 | 0.7612 | 6.6% | 2.00% | medium |
| 12-23 03:30 IST | New Zealand vs Bangladesh | Nigar Sultana Joty To Score 50 | Nigar Sultana Joty 50+ yes | 5.00 @ feede_lb | 4.57 | 0.2186 | 9.4% | 0.59% | medium |

### Why / notes per bet
- **Sydney Sixers vs Melbourne Renegades / O Davies  Run Adv / O Davies under 18.5** - why: Model 61% vs market 50% for under 18.5 runs; form 19.1 runs/inn recency-weighted T20 (n_eff 11.4; last 5: 7, 35, 2, 26, 36), bats in 92% of games played; at Sydney Cricket Ground, Sydney: 3 inns avg 6.0; vs Melbourne Renegades: 5 inns avg 18.6; context adj: opposition strength +4%; weather: high humidity 82%. Notes: 6 market source(s) for fair price; model 0.614 vs market 0.502; assumes bet void if player doesn't bat/bowl - check book rules
- **South Africa (Women) vs India (Women) / To score 50 - Harmanpreet Kaur / Harmanpreet Kaur 50+ no** - why: Model 78% vs market 65% for 50+ runs; form 44.9 runs/inn recency-weighted ODI (n_eff 23.4; last 5: 98, 110, 126, 25, 54), bats in 85% of games played; vs South Africa Women: 2 inns avg 42.0. Notes: 3 market source(s) for fair price; model 0.783 vs market 0.653; milestone: assumes loses if player doesn't bat/bowl (void if not in XI)
- **South Africa (W) vs India (W) / To score a Half-Century / Pratika Rawal 50+ no** - why: Model 76% vs market 70% for 50+ runs; form 44.0 runs/inn recency-weighted ODI (n_eff 19.5; last 5: 24, 0, 59, 61, 100), bats in 89% of games played. Notes: 4 market source(s) for fair price; model 0.761 vs market 0.696; milestone: assumes loses if player doesn't bat/bowl (void if not in XI)
- **New Zealand vs Bangladesh / Nigar Sultana Joty To Score 50 / Nigar Sultana Joty 50+ yes** - why: Model 22% vs market 22% for 50+ runs; form 30.7 runs/inn recency-weighted ODI (n_eff 20.3; last 5: 14, 56, 3, 74, 29), bats in 96% of games played; at Bay Oval, Mount Maunganui: 2 inns avg 19.5. Notes: 3 market source(s) for fair price; model 0.219 vs market 0.219; milestone: assumes loses if player doesn't bat/bowl (void if not in XI)

### Suspect edges (> 30%, NOT alerted - likely a pricing/mapping error)
- 12-22 17:00 IST South Africa (Women) vs India (Women) / G1007 / Deepti Sharma @ 11.00 (feedi_d): edge 32.5%, model 0.112, market 0.125

Unmatched team names (add to mappings/teams.csv): Amucc (male), Melbourne Pirates (male), Rawalpindi CC (male), Victorian Royals (male)

Runtime 165.9s. Snapshot: `odds_20261222T003053Z.jsonl.gz`
