-- Where each in-play line of a match has stood since it first appeared: one row per match, `body.markets` = { market id: { points: [[unix seconds, line]] } }, a point only when the
-- line moves (site/scripts/inplay-trail.mjs, engine/inplay-trail.js). Read by api/trail.js (public read: the lines the page already shows). Rows are never deleted. Pre-match files never see it.
create table if not exists public.inplay_trail (
  match_key text primary key,
  pair text not null,
  kickoff timestamptz,
  updated_at timestamptz not null default now(),
  body jsonb not null default '{"markets":{}}'::jsonb
);
alter table public.inplay_trail enable row level security;
drop policy if exists inplay_trail_read on public.inplay_trail;
create policy inplay_trail_read on public.inplay_trail for select to anon, authenticated using (true);
create index if not exists inplay_trail_pair_idx on public.inplay_trail (pair, kickoff);
