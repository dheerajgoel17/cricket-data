-- Reviewed November plays for The Cricket Edge's public X account. Four entries supplied
-- with dates only have manual IDs and link to the profile. The 1.50 England
-- market update is evidence for the trade, without a confirmed hedge.
begin;

insert into public.tipsters (tipster_key, name, sources, avatar, url)
values ('x_the_cricket_edge', 'The Cricket Edge', array['twitter'],
        'https://pbs.twimg.com/profile_images/2111781996196446208/kLspLsOe_400x400.jpg',
        'https://x.com/TheCricEdge0')
on conflict (tipster_key) do update
set sources = case when 'twitter' = any(tipsters.sources) then tipsters.sources
                   else array_append(tipsters.sources, 'twitter') end,
    avatar = excluded.avatar,
    url = excluded.url;

insert into public.tips (
  id, posted_at, text, url, match_a, match_b, kind, side, line, player_name, stat,
  team, market, odds, action, units, liability_u, status, result_value, pnl_u,
  source, tipster_key, tipster_name, match_key, settled_at
)
select id, posted_at::timestamptz, text, url, match_a, match_b, kind, side, line,
       player_name, stat, team, market, odds, action, units, liability_u, status,
       result_value, pnl_u, 'twitter', 'x_the_cricket_edge', 'The Cricket Edge',
       case when match_a <> '' and match_b <> '' then match_a || ' vs ' || match_b else '' end,
       '2026-12-02 00:00:00+00'
from (values
  ('x:manual:thecricedge0:2026-11-01:thunder-179', '2026-11-01T06:30:00+00:00', 'Sydney Thunder Women 20-over runs 179 Not', 'https://x.com/TheCricEdge0', 'Sydney Thunder Women', 'Brisbane Heat Women', 'fancy', 'under', 178.5, '', '', 'Sydney Thunder Women', 'overs_20', 2.0, 'back', 1.0, null, 'lost', 180.0, -1.0),
  ('x:manual:thecricedge0:2026-11-01:extras-20', '2026-11-01T06:30:00+00:00', 'India vs New Zealand total extras 20 Yes', 'https://x.com/TheCricEdge0', 'India', 'New Zealand', 'fancy', 'over', 19.5, '', '', '', 'match_total_extras', 2.0, 'back', 1.0, null, 'lost', 12.0, -1.0),
  ('x:manual:thecricedge0:2026-11-03:kohli-37', '2026-11-03T06:30:00+00:00', 'Virat Kohli player performance over 37', 'https://x.com/TheCricEdge0', 'New Zealand', 'India', 'prop', 'over', 37.0, 'Virat Kohli', 'points', '', '', 2.0, 'back', 1.0, null, 'won', 94.0, 1.0),
  ('x:manual:thecricedge0:2026-11-04:bowler-dots-35', '2026-11-04T06:30:00+00:00', 'India vs New Zealand most dot balls by a bowler 35 Not', 'https://x.com/TheCricEdge0', 'New Zealand', 'India', 'fancy', 'under', 34.5, '', '', '', 'match_total_bowler_dots', 2.0, 'back', 1.0, null, 'void', null, 0.0),
  ('x:2117807021173125598', '2026-11-04T02:31:55+00:00', 'New Zealand 50-over runs under 329', 'https://x.com/TheCricEdge0/status/2117807021173125598', 'New Zealand', 'India', 'fancy', 'under', 329.0, '', '', 'New Zealand', 'overs_50', 2.0, 'back', 0.5, null, 'won', 185.0, 0.5),
  ('x:2118215562392400289', '2026-11-05T05:35:19+00:00', 'Brisbane Heat Women 172 runs backed (paper grade assumes over)', 'https://x.com/TheCricEdge0/status/2118215562392400289', 'Brisbane Heat Women', 'Adelaide Strikers Women', 'fancy', 'over', 172.0, '', '', 'Brisbane Heat Women', 'team_total_runs', 1.85, 'back', 0.5, null, 'won', 184.0, 0.425),
  ('x:2118617245345865955', '2026-11-06T08:11:27+00:00', 'First-wicket partnership 28 Not (both innings cleared)', 'https://x.com/TheCricEdge0/status/2118617245345865955', 'Sydney Sixers Women', 'Melbourne Stars Women', 'fancy', 'under', 27.5, '', '', '', 'fow1', 2.0, 'back', 1.0, null, 'won', null, 1.0),
  ('x:2118925608793337925', '2026-11-07T04:36:47+00:00', 'Melbourne Renegades Women innings runs 152 No', 'https://x.com/TheCricEdge0/status/2118925608793337925', 'Melbourne Renegades Women', 'Adelaide Strikers Women', 'fancy', 'under', 151.5, '', '', 'Melbourne Renegades Women', 'team_total_runs', 2.0, 'back', 1.0, null, 'lost', 188.0, -1.0),
  ('x:2120052374337368501', '2026-11-10T07:14:09+00:00', 'India U19 innings runs 314 Not, live', 'https://x.com/TheCricEdge0/status/2120052374337368501', 'India U19', 'United Arab Emirates U19', 'fancy', 'under', 313.5, '', '', 'India U19', 'team_total_runs', 2.0, 'back', 1.0, null, 'won', 309.0, 1.0),
  ('x:2120068060732363053', '2026-11-10T08:16:29+00:00', 'Hobart Hurricanes Women 154 runs backed (paper grade assumes over)', 'https://x.com/TheCricEdge0/status/2120068060732363053', 'Hobart Hurricanes Women', 'Adelaide Strikers Women', 'fancy', 'over', 154.0, '', '', 'Hobart Hurricanes Women', 'team_total_runs', 1.85, 'back', 1.0, null, 'lost', 138.0, -1.0),
  ('x:2120391117288120667', '2026-11-11T05:40:11+00:00', 'WBBL total match wickets 13 Yes', 'https://x.com/TheCricEdge0/status/2120391117288120667', 'Sydney Thunder Women', 'Perth Scorchers Women', 'fancy', 'over', 12.5, '', '', '', 'match_total_dismissals', 2.0, 'back', 0.5, null, 'lost', 11.0, -0.5),
  ('x:2120431793996505396', '2026-11-11T08:21:50+00:00', 'Perth Scorchers Women to win at 2.00', 'https://x.com/TheCricEdge0/status/2120431793996505396', 'Sydney Thunder Women', 'Perth Scorchers Women', 'fancy', 'over', 0.5, '', '', 'Perth Scorchers Women', 'match_winner', 2.0, 'back', 1.0, null, 'won', 1.0, 1.0),
  ('x:2121071459380633787', '2026-11-13T02:43:38+00:00', 'New Zealand innings runs over 313', 'https://x.com/TheCricEdge0/status/2121071459380633787', 'New Zealand', 'India', 'fancy', 'over', 313.0, '', '', 'New Zealand', 'team_total_runs', 1.85, 'back', 0.5, null, 'won', 333.0, 0.425),
  ('x:2121101269809111168', '2026-11-13T04:42:05+00:00', 'Posted parlay at 2.785 combined odds (ticket includes cricket and tennis)', 'https://x.com/TheCricEdge0/status/2121101269809111168', '', '', 'parlay', '', null, '', '', '', 'parlay', 2.785, 'back', 1.0, null, 'lost', null, -1.0),
  ('x:2121466422148862065', '2026-11-14T04:53:04+00:00', 'Nicola Carey 25 runs backed (paper grade assumes over)', 'https://x.com/TheCricEdge0/status/2121466422148862065', 'Hobart Hurricanes Women', 'Brisbane Heat Women', 'prop', 'over', 25.0, 'Nicola Carey', 'runs', '', '', 1.85, 'back', 1.0, null, 'lost', 4.0, -1.0),
  ('x:2121520270725058632', '2026-11-14T08:27:03+00:00', 'Adelaide Strikers Women fifth-wicket score over 118', 'https://x.com/TheCricEdge0/status/2121520270725058632', 'Adelaide Strikers Women', 'Perth Scorchers Women', 'fancy', 'over', 118.0, '', '', 'Adelaide Strikers Women', 'fow5', 2.0, 'back', 0.5, null, 'won', 202.0, 0.5),
  ('x:2121784252400632296', '2026-11-15T01:56:01+00:00', 'Sydney Sixers Women to win or shorten', 'https://x.com/TheCricEdge0/status/2121784252400632296', 'Sydney Sixers Women', 'Melbourne Renegades Women', 'fancy', 'over', 0.5, '', '', 'Sydney Sixers Women', 'match_winner', 1.85, 'back', 1.0, null, 'void', null, 0.0),
  ('x:2122891792718897287', '2026-11-18T03:16:59+00:00', 'Ben Duckett under 28.5 runs at 1.80', 'https://x.com/TheCricEdge0/status/2122891792718897287', 'England', 'Australia', 'prop', 'under', 28.5, 'Ben Duckett', 'runs', '', '', 1.8, 'back', 1.0, null, 'lost', 133.0, -1.0),
  ('x:2122945183511982406', '2026-11-18T06:49:08+00:00', 'Australia to win at 2.87', 'https://x.com/TheCricEdge0/status/2122945183511982406', 'England', 'Australia', 'fancy', 'over', 0.5, '', '', 'Australia', 'match_winner', 2.87, 'back', 1.0, null, 'lost', 0.0, -1.0),
  ('x:2123282582125281454', '2026-11-19T05:09:50+00:00', 'New Zealand to win at 2.17', 'https://x.com/TheCricEdge0/status/2123282582125281454', 'New Zealand', 'India', 'fancy', 'over', 0.5, '', '', 'New Zealand', 'match_winner', 2.17, 'back', 1.0, null, 'lost', 0.0, -1.0),
  ('x:2123696499406364775', '2026-11-20T08:34:36+00:00', 'Melbourne Renegades Women innings runs 155 Not', 'https://x.com/TheCricEdge0/status/2123696499406364775', 'Melbourne Renegades Women', 'Adelaide Strikers Women', 'fancy', 'under', 154.5, '', '', 'Melbourne Renegades Women', 'team_total_runs', 2.0, 'back', 0.5, null, 'lost', 165.0, -0.5),
  ('x:2123965885899809258', '2026-11-21T02:25:03+00:00', 'England advance 20-over runs 178 Not', 'https://x.com/TheCricEdge0/status/2123965885899809258', 'England', 'Australia', 'fancy', 'under', 177.5, '', '', 'England', 'overs_20', 2.0, 'back', 0.5, null, 'lost', 187.0, -0.5),
  ('x:2123972353667563940', '2026-11-21T02:50:45+00:00', 'Hobart Hurricanes Women to win', 'https://x.com/TheCricEdge0/status/2123972353667563940', 'Sydney Thunder Women', 'Hobart Hurricanes Women', 'fancy', 'over', 0.5, '', '', 'Hobart Hurricanes Women', 'match_winner', 1.85, 'back', 1.0, null, 'won', 1.0, 0.85),
  ('x:2124000373916733906', '2026-11-21T04:42:05+00:00', 'Perth Scorchers Women 158 runs backed at evens', 'https://x.com/TheCricEdge0/status/2124000373916733906', 'Perth Scorchers Women', 'Sydney Sixers Women', 'fancy', 'over', 158.0, '', '', 'Perth Scorchers Women', 'team_total_runs', 2.0, 'back', 0.5, null, 'void', null, 0.0),
  ('x:2124325086983590232', '2026-11-22T02:12:23+00:00', 'India vs New Zealand Test draw backed at 2.67', 'https://x.com/TheCricEdge0/status/2124325086983590232', 'New Zealand', 'India', 'fancy', 'over', 0.5, '', '', '', 'match_draw', 2.67, 'back', 1.0, null, 'won', 1.0, 1.67),
  ('x:2124409681506713855', '2026-11-22T07:48:32+00:00', 'Puducherry 20-over runs over 183.5', 'https://x.com/TheCricEdge0/status/2124409681506713855', 'Keralam', 'Puducherry', 'fancy', 'over', 183.5, '', '', 'Puducherry', 'overs_20', 1.85, 'back', 1.0, null, 'won', 186.0, 0.85),
  ('x:2124451229699063830', '2026-11-22T10:33:38+00:00', 'Sharjah Warriorz to win', 'https://x.com/TheCricEdge0/status/2124451229699063830', 'Gulf Giants', 'Sharjah Warriorz', 'fancy', 'over', 0.5, '', '', 'Sharjah Warriorz', 'match_winner', 1.85, 'back', 1.0, null, 'lost', 0.0, -1.0),
  ('x:2125089356679708895', '2026-11-24T04:49:19+00:00', 'Australia vs England total caught dismissals 10 Yes', 'https://x.com/TheCricEdge0/status/2125089356679708895', 'Australia', 'England', 'fancy', 'over', 9.5, '', '', '', 'match_total_caught', 2.0, 'back', 1.0, null, 'lost', 8.0, -1.0),
  ('x:2125613410406818190', '2026-11-25T15:31:43+00:00', 'Desert Vipers to win or shorten to 20p', 'https://x.com/TheCricEdge0/status/2125613410406818190', 'Dubai Capitals', 'Desert Vipers', 'fancy', 'over', 0.5, '', '', 'Desert Vipers', 'match_winner', 1.85, 'back', 1.0, null, 'lost', 0.0, -1.0),
  ('x:2125889552745415065', '2026-11-26T09:49:01+00:00', 'India A under 30.5 fours', 'https://x.com/TheCricEdge0/status/2125889552745415065', 'Sri Lanka A', 'India A', 'fancy', 'under', 30.5, '', '', 'India A', 'team_total_fours', 1.85, 'back', 0.5, null, 'won', 22.0, 0.425),
  ('x:2126225319178985579', '2026-11-27T08:03:14+00:00', 'Australia team sixes over 9.5', 'https://x.com/TheCricEdge0/status/2126225319178985579', 'Australia', 'England', 'fancy', 'over', 9.5, '', '', 'Australia', 'team_total_sixes', 1.85, 'back', 0.5, null, 'void', null, 0.0),
  ('x:2126263423113838917', '2026-11-27T10:34:38+00:00', 'Perth Scorchers Women to win or shorten', 'https://x.com/TheCricEdge0/status/2126263423113838917', 'Perth Scorchers Women', 'Hobart Hurricanes Women', 'fancy', 'over', 0.5, '', '', 'Perth Scorchers Women', 'match_winner', 1.85, 'back', 1.0, null, 'won', 1.0, 0.85),
  ('x:2126689979594322003', '2026-11-28T14:49:37+00:00', 'Gulf Giants to win or shorten', 'https://x.com/TheCricEdge0/status/2126689979594322003', 'Dubai Capitals', 'Gulf Giants', 'fancy', 'over', 0.5, '', '', 'Gulf Giants', 'match_winner', 1.85, 'back', 0.5, null, 'lost', 0.0, -0.5),
  ('x:2126957745006108754', '2026-11-29T08:33:38+00:00', 'Lay Australia at 1.70, 1u liability', 'https://x.com/TheCricEdge0/status/2126957745006108754', 'England', 'Australia', 'fancy', 'under', 0.5, '', '', 'Australia', 'match_winner', 1.7, 'lay', 1.0, 1.0, 'won', 0.0, 1.4286)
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
