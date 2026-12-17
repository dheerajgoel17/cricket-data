-- Nightly encrypted database backups (DAT-4). Private: there is no anon/authenticated
-- policy; the nightly workflow's service role reads and writes it. Objects live under
-- nightly/, one db-YYYYMMDDTHHMMSSZ.dump.enc per run. See docs/OPERATIONS.md.
insert into storage.buckets (id, name, public)
values ('db-backups', 'db-backups', false)
on conflict (id) do nothing;
