alter table public.tips drop constraint tips_kind_check;
alter table public.tips add constraint tips_kind_check check (kind in ('', 'prop', 'fancy', 'parlay'));
alter table public.tips add column legs jsonb;
