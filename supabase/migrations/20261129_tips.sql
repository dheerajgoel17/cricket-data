-- Tipster tips: append-only feed from Telegram / X pollers. Settled to flat 1u paper P&L when odds present.
-- Service role writes (ingest + settle). Public clients read only via /api/tips (no anon table policies).
create table if not exists public.tipsters (
  tipster_key text primary key,
  name text not null default '',
  sources text[] not null default '{}',
  avatar text not null default '',
  url text not null default '',
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create table if not exists public.tips (
  id text primary key,
  source text not null check (source in ('telegram', 'twitter')),
  tipster_key text not null references public.tipsters (tipster_key),
  tipster_name text not null default '',
  posted_at timestamptz not null,
  text text not null default '',
  url text not null default '',
  match_key text not null default '',
  match_a text not null default '',
  match_b text not null default '',
  start_utc timestamptz,
  kind text not null default ''
    check (kind in ('', 'prop', 'fancy')),
  side text not null default '',
  line double precision,
  player_id text,
  player_name text not null default '',
  stat text not null default '',
  team text not null default '',
  inn int not null default 0,
  market text not null default '',
  odds double precision,
  status text not null default 'open'
    check (status in ('open', 'won', 'lost', 'push', 'void', 'unsettled', 'unparseable')),
  result_value double precision,
  pnl_u double precision,
  settled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists tips_posted_at_idx on public.tips (posted_at desc);
create index if not exists tips_tipster_posted_idx on public.tips (tipster_key, posted_at desc);
create index if not exists tips_status_start_idx on public.tips (status, start_utc);
create index if not exists tips_open_settle_idx on public.tips (status) where status = 'open';

alter table public.tipsters enable row level security;
alter table public.tips enable row level security;
-- no policies for anon / authenticated: service role only (bypasses RLS)
