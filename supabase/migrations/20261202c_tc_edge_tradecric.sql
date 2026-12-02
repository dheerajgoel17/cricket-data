-- TC Edge is TradeCric's Telegram channel: one tipster. Moves the X rows onto
-- tc_edge. No row is deleted; the feed counts a bet posted on both once.
begin;

update public.tipsters
set sources = array_append(sources, 'twitter'), url = 'https://x.com/TradeCric'
where tipster_key = 'tc_edge' and not ('twitter' = any(sources));

update public.tips
set tipster_key = 'tc_edge', tipster_name = 'TC Edge'
where tipster_key = 'x_tradecric';

commit;
