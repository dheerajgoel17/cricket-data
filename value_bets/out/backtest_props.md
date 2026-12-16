# Prop model backtest (2026-12-17 01:07 IST)

Data through 2026-12-16. Test = 2025-01-01..2026-12-16 (held out). Feature selection on validation 2023-01-01..2024-12-31. Eval rows: player n_eff in format >= 3.0.

Mean over fixed lines (runs 9.5/19.5/29.5/49.5/99.5, sixes 0.5/1.5/2.5, fours 1.5/2.5/3.5, wkts 0.5/1.5/2.5).

| stat/format | n | baseline v1 LL | form-GLM LL | all-context LL | selected LL | baseline Brier | selected Brier | selected features |
|---|---|---|---|---|---|---|---|---|
| runs/T20 | 55457 | 0.3977 | 0.3953 | 0.3916 | 0.3923 | 0.1311 | 0.1298 | p_bat, oppstr_runs |
| runs/ODI | 14335 | 0.4837 | 0.4837 | 0.4796 | 0.4802 | 0.1618 | 0.1617 | p_bat |
| runs/MULTI | 10688 | 0.5212 | 0.5118 | 0.5105 | 0.5105 | 0.1741 | 0.1705 | oppstr_runs, intl, p_bat, opp_runs |
| sixes/T20 | 55457 | 0.3904 | 0.3881 | 0.3844 | 0.3847 | 0.1248 | 0.1234 | env_sixes, p_bat |
| sixes/ODI | 14335 | 0.3445 | 0.3466 | 0.3438 | 0.3439 | 0.1057 | 0.1060 | env_sixes, p_bat |
| sixes/MULTI | 10688 | 0.3318 | 0.3294 | 0.3278 | 0.3278 | 0.0992 | 0.0983 | env_sixes, oppstr_sixes |
| fours/T20 | 55457 | 0.4913 | 0.4880 | 0.4825 | 0.4826 | 0.1619 | 0.1596 | p_bat, env_fours, h2h_runs, ven_fours |
| fours/ODI | 14335 | 0.5874 | 0.5886 | 0.5812 | 0.5823 | 0.2026 | 0.2011 | p_bat, env_fours |
| fours/MULTI | 10688 | 0.6038 | 0.5859 | 0.5846 | 0.5853 | 0.2078 | 0.1996 | oppstr_fours, opp_fours, env_fours, p_bat |
| wkts/T20 | 41922 | 0.5254 | 0.5158 | 0.5143 | 0.5149 | 0.1744 | 0.1709 | oppstr_wkts, intl |
| wkts/ODI | 9483 | 0.5580 | 0.5523 | 0.5503 | 0.5506 | 0.1878 | 0.1853 | p_bowl, oppstr_wkts |
| wkts/MULTI | 5909 | 0.5629 | 0.5425 | 0.5388 | 0.5421 | 0.1908 | 0.1824 | ven_wkts, oppstr_wkts |
| boundaries/T20 | 55457 | 0.5226 | 0.5205 | 0.5162 | 0.5164 | 0.1754 | 0.1737 | p_bat, h2h_runs |
| boundaries/ODI | 14335 | 0.5873 | 0.5897 | 0.5835 | 0.5849 | 0.2025 | 0.2020 | p_bat |
| boundaries/MULTI | 10688 | 0.6050 | 0.5912 | 0.5907 | 0.5907 | 0.2086 | 0.2024 | p_bat, intl |

## Weather (Open-Meteo) — rows with match-day weather, train 2021-22 / validate 2023-24 / test 2025+

| stat/format | n test | no weather LL | + selected weather LL | all weather LL | no-wx Brier | +wx Brier | selected on validation | adopted |
|---|---|---|---|---|---|---|---|---|
| runs/T20 | 33749 | 0.3857 | 0.3857 | 0.3858 | 0.1273 | 0.1273 | - | no |
| runs/ODI | 8331 | 0.4803 | 0.4803 | 0.4800 | 0.1618 | 0.1618 | - | no |
| sixes/T20 | 33749 | 0.3692 | 0.3692 | 0.3690 | 0.1177 | 0.1177 | - | no |
| sixes/ODI | 8331 | 0.3228 | 0.3228 | 0.3229 | 0.0986 | 0.0986 | - | no |
| fours/T20 | 33749 | 0.4769 | 0.4771 | 0.4772 | 0.1574 | 0.1574 | wx_rain | no |
| fours/ODI | 8331 | 0.5807 | 0.5807 | 0.5809 | 0.2006 | 0.2006 | wx_humid | no |
| wkts/T20 | 25367 | 0.5135 | 0.5135 | 0.5134 | 0.1704 | 0.1704 | - | no |
| wkts/ODI | 5524 | 0.5487 | 0.5487 | 0.5490 | 0.1844 | 0.1844 | - | no |
| boundaries/T20 | 33749 | 0.5074 | 0.5075 | 0.5074 | 0.1701 | 0.1701 | wx_rain | no |
| boundaries/ODI | 8331 | 0.5807 | 0.5807 | 0.5804 | 0.2004 | 0.2004 | - | no |

A weather term is adopted only if it improves validation log-loss by >= SELECT_GAIN and does not worsen the held-out test; otherwise the live model has no weather terms (weather is still shown in the 'why' line and drives the rain-risk flag).
