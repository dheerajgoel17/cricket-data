-- Push notifications for the app (docs/OPERATIONS.md "App notifications"). Both tables are written and read only with the service key (site/api/push.js, site/scripts/push-send.mjs):
-- row level security is on with no policy, and the client roles hold no privilege, so no public key can read a token. Kept per device: its push token, a hash of the secret it
-- must show to change its row, its switches, quiet hours as UTC minutes, and the saved lines / players / teams to watch. No account, no name, no location.
create table if not exists public.push_devices (
  id text primary key,               -- sha256 of the token
  token text not null,
  secret_hash text not null,         -- sha256 of the device's own secret
  platform text not null check (platform = 'android'),
  prefs jsonb not null,
  quiet_from smallint check (quiet_from between 0 and 1439),
  quiet_to smallint check (quiet_to between 0 and 1439),
  watch jsonb not null check (pg_column_size(watch) <= 65536),
  updated_at timestamptz not null default now()
);
-- One row per fact told to a device, so it is told once. Removing the device removes these.
create table if not exists public.push_sent (
  device text not null references public.push_devices (id) on delete cascade,
  key text not null,
  sent_at timestamptz not null default now(),
  primary key (device, key)
);
create index if not exists push_sent_at on public.push_sent (sent_at);

alter table public.push_devices enable row level security;
alter table public.push_sent enable row level security;
revoke all on table public.push_devices, public.push_sent from anon, authenticated;
grant select, insert, update, delete on table public.push_devices, public.push_sent to service_role;
