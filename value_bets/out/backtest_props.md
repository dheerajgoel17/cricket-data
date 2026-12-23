# Prop model backtest (2026-12-20 18:39 IST)

Data through 2026-12-20. Test = 2025-01-01..2026-12-20 (held out). Feature selection on validation 2023-01-01..2024-12-31. Eval rows: player n_eff in format >= 3.0.

Mean over fixed lines (runs 9.5/19.5/29.5/49.5/99.5, sixes 0.5/1.5/2.5, fours 1.5/2.5/3.5, wkts 0.5/1.5/2.5).

| stat/format | n | baseline v1 LL | form-GLM LL | all-context LL | selected LL | baseline Brier | selected Brier | selected features |
|---|---|---|---|---|---|---|---|---|
| runs/T20 | 56006 | 0.3977 | 0.3953 | 0.3916 | 0.3923 | 0.1311 | 0.1298 | p_bat, oppstr_runs |
| runs/ODI | 14687 | 0.4853 | 0.4855 | 0.4812 | 0.4819 | 0.1623 | 0.1623 | p_bat |
| runs/MULTI | 10845 | 0.5209 | 0.5115 | 0.5101 | 0.5102 | 0.1740 | 0.1704 | oppstr_runs, intl, p_bat, opp_runs |
| sixes/T20 | 56006 | 0.3910 | 0.3887 | 0.3850 | 0.3854 | 0.1250 | 0.1237 | env_sixes, p_bat |
| sixes/ODI | 14687 | 0.3473 | 0.3497 | 0.3467 | 0.3469 | 0.1067 | 0.1070 | env_sixes, p_bat |
| sixes/MULTI | 10845 | 0.3318 | 0.3293 | 0.3276 | 0.3276 | 0.0993 | 0.0983 | env_sixes, oppstr_sixes |
| fours/T20 | 56006 | 0.4913 | 0.4879 | 0.4826 | 0.4826 | 0.1619 | 0.1595 | p_bat, env_fours, h2h_runs, ven_fours |
| fours/ODI | 14687 | 0.5889 | 0.5903 | 0.5827 | 0.5837 | 0.2033 | 0.2017 | p_bat, env_fours |
| fours/MULTI | 10845 | 0.6041 | 0.5860 | 0.5847 | 0.5854 | 0.2080 | 0.1997 | oppstr_fours, opp_fours, env_fours, p_bat |
| wkts/T20 | 42353 | 0.5255 | 0.5158 | 0.5143 | 0.5150 | 0.1744 | 0.1710 | oppstr_wkts |
| wkts/ODI | 9729 | 0.5580 | 0.5521 | 0.5501 | 0.5504 | 0.1879 | 0.1852 | p_bowl, oppstr_wkts |
| wkts/MULTI | 6000 | 0.5631 | 0.5422 | 0.5379 | 0.5417 | 0.1909 | 0.1822 | ven_wkts, oppstr_wkts |
| boundaries/T20 | 56006 | 0.5229 | 0.5206 | 0.5164 | 0.5166 | 0.1755 | 0.1737 | p_bat, h2h_runs |
| boundaries/ODI | 14687 | 0.5887 | 0.5916 | 0.5852 | 0.5866 | 0.2031 | 0.2027 | p_bat |
| boundaries/MULTI | 10845 | 0.6050 | 0.5911 | 0.5906 | 0.5906 | 0.2087 | 0.2023 | p_bat, intl |
