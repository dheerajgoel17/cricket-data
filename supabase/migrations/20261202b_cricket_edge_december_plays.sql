-- Five reviewed The Cricket Edge plays from December 1–2. The WBBL match-winner bet
-- voids on a regulation tie, and the Usman Tariq prop voids because he was not in the XI.
begin;

insert into public.tips (
  id, posted_at, text, url, match_a, match_b, kind, side, line, player_name, stat,
  team, market, odds, action, units, liability_u, status, result_value, pnl_u,
  source, tipster_key, tipster_name, match_key, settled_at
)
select id, posted_at::timestamptz, text, url, match_a, match_b, kind, side, line,
       player_name, stat, team, market, odds, action, units, liability_u::double precision, status,
       result_value, pnl_u, 'twitter', 'x_the_cricket_edge', 'The Cricket Edge',
       case when match_a <> '' and match_b <> '' then match_a || ' vs ' || match_b else '' end,
       current_timestamp
from (values
  ('x:2127645532759998516', '2026-12-01T06:06:39+00:00', 'Najmul Hossain Shanto player performance over 25.5', 'https://x.com/TheCricEdge0/status/2127645532759998516', 'South Africa', 'Bangladesh', 'prop', 'over', 25.5, 'Najmul Hossain Shanto', 'points', '', '', 1.85, 'back', 1, null, 'lost', 0, -1.0),
  ('x:2127683276286665210', '2026-12-01T08:36:38+00:00', 'Brisbane Heat Women backed at 2.30, half stake', 'https://x.com/TheCricEdge0/status/2127683276286665210', 'Melbourne Renegades Women', 'Brisbane Heat Women', 'fancy', 'over', 0.5, '', '', 'Brisbane Heat Women', 'match_winner', 2.3, 'back', 0.5, null, 'void', null, 0.0),
  ('x:2127978023094014216', '2026-12-02T04:07:51+00:00', 'Sam Curran player performance over 36.5', 'https://x.com/TheCricEdge0/status/2127978023094014216', 'Australia', 'England', 'prop', 'over', 36.5, 'Sam Curran', 'points', '', '', 1.85, 'back', 1, null, 'won', 84, 0.85),
  ('x:2127978230305140739', '2026-12-02T04:08:40+00:00', 'Jamie Overton player performance over 31.5', 'https://x.com/TheCricEdge0/status/2127978230305140739', 'Australia', 'England', 'prop', 'over', 31.5, 'Jamie Overton', 'points', '', '', 1.85, 'back', 1, null, 'won', 43, 0.85),
  ('x:2127978387260183038', '2026-12-02T04:09:18+00:00', 'Usman Tariq player performance over 20.5', 'https://x.com/TheCricEdge0/status/2127978387260183038', 'Abu Dhabi Knight Riders', 'Desert Vipers', 'prop', 'over', 20.5, 'Usman Tariq', 'points', '', '', 1.85, 'back', 1, null, 'void', null, 0.0)
) as reviewed (
  id, posted_at, text, url, match_a, match_b, kind, side, line, player_name, stat,
  team, market, odds, action, units, liability_u, status, result_value, pnl_u
)
on conflict (id) do update
set tipster_key = excluded.tipster_key,
    tipster_name = excluded.tipster_name
where tips.tipster_key = 'tc_edge'
  and tips.source = excluded.source
  and tips.url = excluded.url;

commit;
