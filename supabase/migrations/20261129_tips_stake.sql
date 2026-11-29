-- Tip stake: back/lay + units (lay units = liability). Optional parent for green/cash-out patches.
alter table public.tips add column if not exists action text not null default 'back';
alter table public.tips drop constraint if exists tips_action_check;
alter table public.tips add constraint tips_action_check check (action in ('back', 'lay'));

alter table public.tips add column if not exists units double precision not null default 1;
alter table public.tips add column if not exists liability_u double precision;
alter table public.tips add column if not exists parent_id text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'tips_parent_id_fkey'
  ) then
    alter table public.tips
      add constraint tips_parent_id_fkey foreign key (parent_id) references public.tips (id);
  end if;
end $$;

comment on column public.tips.action is 'back = units is stake; lay = units is liability';
comment on column public.tips.units is 'Stake units for back, liability units for lay. Default 1.';
comment on column public.tips.liability_u is 'Set when action=lay (same as units). Null for back.';
comment on column public.tips.parent_id is 'Open tip this green/cash-out patch adjusts, if any.';
