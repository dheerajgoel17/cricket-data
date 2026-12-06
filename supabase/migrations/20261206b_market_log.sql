-- The source's own prices as they were on offer: match back / lay (the favourite's, as the source gives it), one session line and one innings run line, written only
-- when they change (site/scripts/market-log.mjs, engine/market-log.js), each with the score at that moment. DATA ONLY: settlement, the archive and the site never read it;
-- it exists so a tip posted at a time is read against the prices at or before that time. Append-only for good (a trigger refuses update, delete and truncate); retention is forever.
-- RLS is on. The service role writes (insert only). Everyone may READ (select policy for anon and authenticated): these are the prices the fixture page charts, the same numbers the page shows.
create table if not exists public.market_log (
  id bigint generated always as identity primary key,
  at timestamptz not null,                 -- when it was read (the round)
  source_at timestamptz,                   -- the live body's own time, when it has one
  match_key text not null,                 -- "<sorted team keys>@<kickoff>"
  pair text not null, home text not null, away text not null,
  kickoff timestamptz, fmt text,
  fav_key text, fav_abbr text, fav_name text,        -- the side the match price is for (the source gives one side only)
  back_raw text, lay_raw text,                       -- as the source writes them ("48", "50")
  back numeric, lay numeric,                         -- decimal (1.48, 1.50) where the notation is a 1-99 point price, else null
  session_a text, session_b text, session_overs text,
  lambi_a text, lambi_b text, lambi_overs text,
  cur_inn smallint, bat_team text, runs int, wkts smallint, overs numeric, badge text,
  ctx jsonb
);
alter table public.market_log enable row level security;
revoke all on public.market_log from anon, authenticated;
grant select on public.market_log to anon, authenticated;
drop policy if exists market_log_read on public.market_log;
create policy market_log_read on public.market_log for select to anon, authenticated using (true);
create unique index if not exists market_log_match_at_idx on public.market_log (match_key, at);
create index if not exists market_log_pair_idx on public.market_log (pair, at desc);
create index if not exists market_log_at_brin on public.market_log using brin (at);

create or replace function public.market_log_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'market_log is append-only (% refused)', tg_op;
end;
$$;
drop trigger if exists market_log_no_change on public.market_log;
create trigger market_log_no_change before update or delete on public.market_log for each row execute function public.market_log_append_only();
drop trigger if exists market_log_no_truncate on public.market_log;
create trigger market_log_no_truncate before truncate on public.market_log for each statement execute function public.market_log_append_only();
