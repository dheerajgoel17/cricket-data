-- Queue only newly settled live player-run over wins; no history is marked.
alter table public.tips add column if not exists live_run_refresh text;

create index if not exists tips_live_run_refresh_idx
  on public.tips (settled_at desc, id)
  where live_run_refresh is not null and status = 'won';
