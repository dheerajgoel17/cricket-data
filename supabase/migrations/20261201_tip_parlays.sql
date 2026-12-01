alter table public.tips drop constraint tips_kind_check;
alter table public.tips add constraint tips_kind_check check (kind in ('', 'prop', 'fancy', 'parlay'));
alter table public.tips add column legs jsonb;

-- Preserve manually graded tickets under their original IDs and results.
update public.tips
set kind = 'parlay'
where kind = 'fancy' and market = 'parlay' and line is null;
