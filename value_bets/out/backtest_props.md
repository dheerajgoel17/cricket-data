# Prop model backtest (2026-12-17 03:42 IST)

Data through 2026-12-16. Test = 2025-01-01..2026-12-16 (held out). Feature selection on validation 2023-01-01..2024-12-31. Eval rows: player n_eff in format >= 3.0.

Mean over fixed lines (runs 9.5/19.5/29.5/49.5/99.5, sixes 0.5/1.5/2.5, fours 1.5/2.5/3.5, wkts 0.5/1.5/2.5).

| stat/format | n | baseline v1 LL | form-GLM LL | all-context LL | selected LL | baseline Brier | selected Brier | selected features |
|---|---|---|---|---|---|---|---|---|
| runs/T20 | 55523 | 0.3978 | 0.3953 | 0.3916 | 0.3923 | 0.1312 | 0.1299 | p_bat, oppstr_runs |
| runs/ODI | 14376 | 0.4839 | 0.4842 | 0.4800 | 0.4805 | 0.1619 | 0.1618 | p_bat |
| runs/MULTI | 10720 | 0.5212 | 0.5118 | 0.5104 | 0.5105 | 0.1741 | 0.1705 | oppstr_runs, intl, p_bat, opp_runs |
| sixes/T20 | 55523 | 0.3905 | 0.3881 | 0.3845 | 0.3848 | 0.1249 | 0.1235 | env_sixes, p_bat |
| sixes/ODI | 14376 | 0.3451 | 0.3474 | 0.3445 | 0.3447 | 0.1060 | 0.1062 | env_sixes, p_bat |
| sixes/MULTI | 10720 | 0.3323 | 0.3299 | 0.3282 | 0.3282 | 0.0994 | 0.0985 | env_sixes, oppstr_sixes |
| fours/T20 | 55523 | 0.4914 | 0.4881 | 0.4826 | 0.4827 | 0.1620 | 0.1596 | p_bat, env_fours, h2h_runs, ven_fours |
| fours/ODI | 14376 | 0.5878 | 0.5891 | 0.5816 | 0.5827 | 0.2028 | 0.2013 | p_bat, env_fours |
| fours/MULTI | 10720 | 0.6039 | 0.5859 | 0.5847 | 0.5853 | 0.2079 | 0.1996 | oppstr_fours, opp_fours, env_fours, p_bat |
| wkts/T20 | 41993 | 0.5255 | 0.5158 | 0.5144 | 0.5150 | 0.1744 | 0.1710 | oppstr_wkts |
| wkts/ODI | 9503 | 0.5581 | 0.5524 | 0.5505 | 0.5507 | 0.1879 | 0.1854 | p_bowl, oppstr_wkts |
| wkts/MULTI | 5928 | 0.5630 | 0.5424 | 0.5386 | 0.5420 | 0.1908 | 0.1823 | ven_wkts, oppstr_wkts |
| boundaries/T20 | 55523 | 0.5227 | 0.5205 | 0.5163 | 0.5165 | 0.1754 | 0.1737 | p_bat, h2h_runs |
| boundaries/ODI | 14376 | 0.5876 | 0.5903 | 0.5840 | 0.5853 | 0.2026 | 0.2022 | p_bat |
| boundaries/MULTI | 10720 | 0.6050 | 0.5912 | 0.5907 | 0.5907 | 0.2087 | 0.2024 | p_bat, intl |
