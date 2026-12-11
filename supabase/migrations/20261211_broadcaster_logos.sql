-- Broadcaster logos: one row per broadcaster, holding the verified external logo URL (never a file in the repo) and how it was found.
-- Written by site/scripts/resolve-broadcaster-logos.mjs with the service key; read by the site through /api/broadcaster-logos with the public key.
-- A row starts 'pending' (new name seen in the match sheet or registry), becomes 'resolved' once a source gave a URL that loaded as an image,
-- or 'unresolved' with a retry time that backs off (the job tries again later). Presentation only: nothing here feeds prices, stats or settlement.
create table if not exists public.broadcaster_logos (
  id text primary key,                      -- slug of the name ("star-sports")
  name text not null,
  regions text[] not null default '{}',     -- ISO 3166 alpha-2 countries it can be watched in; empty = not known yet
  site_url text,                            -- its own page (the click-through), https only
  logo_url text,                            -- verified external image URL
  logo_source text check (logo_source in ('iptv-org', 'tv-logos', 'logoapi', 'favicon', 'brandfetch')),
  logo_country text,                        -- country the matched logo belongs to (regional guard), null when the source has none
  status text not null default 'pending' check (status in ('pending', 'resolved', 'unresolved')),
  attempts int not null default 0,
  last_checked_at timestamptz,
  verified_at timestamptz,                  -- last time logo_url loaded as an image
  next_retry_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists broadcaster_logos_due on public.broadcaster_logos (status, next_retry_at);
alter table public.broadcaster_logos enable row level security;
drop policy if exists broadcaster_logos_read on public.broadcaster_logos;
create policy broadcaster_logos_read on public.broadcaster_logos for select to anon, authenticated using (status = 'resolved');
-- writes: service role only (it bypasses RLS)
