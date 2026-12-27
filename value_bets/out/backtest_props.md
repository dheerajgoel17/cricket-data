# Prop model backtest (2026-12-27 19:54 IST)

Data through 2026-12-27. Test = 2025-01-01..2026-12-27 (held out). Feature selection on validation 2023-01-01..2024-12-31. Eval rows: player n_eff in format >= 3.0.

Mean over fixed lines (runs 9.5/19.5/29.5/49.5/99.5, sixes 0.5/1.5/2.5, fours 1.5/2.5/3.5, wkts 0.5/1.5/2.5).

| stat/format | n | baseline v1 LL | form-GLM LL | all-context LL | selected LL | baseline Brier | selected Brier | selected features |
|---|---|---|---|---|---|---|---|---|
| runs/T20 | 56948 | 0.3982 | 0.3958 | 0.3922 | 0.3928 | 0.1313 | 0.1301 | p_bat, oppstr_runs |
| runs/ODI | 15241 | 0.4868 | 0.4871 | 0.4825 | 0.4832 | 0.1628 | 0.1627 | p_bat |
| runs/MULTI | 11037 | 0.5211 | 0.5115 | 0.5102 | 0.5102 | 0.1741 | 0.1704 | oppstr_runs, intl, p_bat, opp_runs |
| sixes/T20 | 56948 | 0.3928 | 0.3905 | 0.3868 | 0.3872 | 0.1257 | 0.1243 | env_sixes, p_bat |
| sixes/ODI | 15241 | 0.3514 | 0.3546 | 0.3512 | 0.3514 | 0.1083 | 0.1087 | env_sixes, p_bat |
| sixes/MULTI | 11037 | 0.3322 | 0.3298 | 0.3281 | 0.3281 | 0.0995 | 0.0985 | env_sixes, oppstr_sixes |
| fours/T20 | 56948 | 0.4922 | 0.4889 | 0.4835 | 0.4836 | 0.1623 | 0.1599 | p_bat, env_fours, h2h_runs, ven_fours |
| fours/ODI | 15241 | 0.5893 | 0.5912 | 0.5834 | 0.5844 | 0.2034 | 0.2020 | p_bat, env_fours |
| fours/MULTI | 11037 | 0.6037 | 0.5852 | 0.5839 | 0.5846 | 0.2078 | 0.1993 | oppstr_fours, opp_fours, p_bat, env_fours |
| wkts/T20 | 43036 | 0.5257 | 0.5161 | 0.5146 | 0.5152 | 0.1744 | 0.1711 | oppstr_wkts, intl |
| wkts/ODI | 10152 | 0.5590 | 0.5528 | 0.5509 | 0.5512 | 0.1882 | 0.1855 | p_bowl, oppstr_wkts |
| wkts/MULTI | 6103 | 0.5623 | 0.5417 | 0.5377 | 0.5412 | 0.1905 | 0.1820 | ven_wkts, oppstr_wkts |
| boundaries/T20 | 56948 | 0.5239 | 0.5218 | 0.5176 | 0.5181 | 0.1759 | 0.1744 | p_bat, h2h_runs |
| boundaries/ODI | 15241 | 0.5895 | 0.5931 | 0.5863 | 0.5877 | 0.2034 | 0.2032 | p_bat |
| boundaries/MULTI | 11037 | 0.6045 | 0.5904 | 0.5900 | 0.5900 | 0.2084 | 0.2021 | p_bat, intl |
