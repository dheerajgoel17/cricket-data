-- EdgeGod (and later sheet tipsters): widen tips.source beyond telegram/twitter.
alter table public.tips drop constraint if exists tips_source_check;
alter table public.tips add constraint tips_source_check check (source in ('telegram', 'twitter', 'sheet'));
