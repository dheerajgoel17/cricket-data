-- Database security hardening (audit F23 / DAT-6).
--
-- The repository cannot read the live project's advisor output. This migration changes only objects the migrations
-- create; re-run Security Advisor after applying to catch anything made outside them (docs/OPERATIONS.md,
-- "Database security hardening").
--
-- Grants: PostgreSQL gives EXECUTE on a new function to PUBLIC. Revoke it where no client role needs it.
--   * handle_new_user() is a SECURITY DEFINER trigger function: a trigger needs no client EXECUTE.
--   * the append-only trigger functions need no client EXECUTE either.
--   * apply_match_state / claim_alerts / release_alerts stay callable by anon: the Cloudflare Worker and scripts hold
--     only the project's public key and check the random write token whose SHA-256 is in private.match_state_writer
--     (state/worker.js, site/packages/engine/state-sync.js, site/packages/engine/alert-claims.js). authenticated does
--     not call them, so it loses EXECUTE.
--   * is_ad_admin() stays callable by anon and authenticated because RLS policies call it for both; it only reports
--     whether auth.uid() is a row in public.ad_admins.
--   * inplay_log_latest stays service_role only.
--
-- search_path: pin every public function made by these migrations to '' (the SECURITY DEFINER RPCs already did
-- this). The bodies qualify their tables with public./private./auth. and only use pg_catalog built-ins.
--
-- Policies: rewrite the own-row and ad-admin expressions that call auth.uid() / public.is_ad_admin() to use one
-- (select ...) initplan per statement. Same access, no roles or USING clauses removed or widened. This is the
-- advisor's per-row performance warning, not an access-control finding.
--
-- Not SQL: leaked-password protection is an Auth setting; see docs/OPERATIONS.md.
--
-- Apply after a backup (docs/OPERATIONS.md, "Database backup"). Every block is guarded so the file can run twice
-- and does not fail when an older database lacks one of the objects.

do $do$
begin
  -- Security definer RPCs written for the public anon key: only anon calls them (with the write token).
  if to_regprocedure('public.apply_match_state(text,jsonb,jsonb)') is not null then
    execute $sql$alter function public.apply_match_state(text, jsonb, jsonb) set search_path = ''$sql$;
    execute $sql$revoke all on function public.apply_match_state(text, jsonb, jsonb) from public, authenticated$sql$;
    execute $sql$grant execute on function public.apply_match_state(text, jsonb, jsonb) to anon$sql$;
  end if;
  if to_regprocedure('public.claim_alerts(text,jsonb,boolean)') is not null then
    execute $sql$alter function public.claim_alerts(text, jsonb, boolean) set search_path = ''$sql$;
    execute $sql$revoke all on function public.claim_alerts(text, jsonb, boolean) from public, authenticated$sql$;
    execute $sql$grant execute on function public.claim_alerts(text, jsonb, boolean) to anon$sql$;
  end if;
  if to_regprocedure('public.release_alerts(text,jsonb)') is not null then
    execute $sql$alter function public.release_alerts(text, jsonb) set search_path = ''$sql$;
    execute $sql$revoke all on function public.release_alerts(text, jsonb) from public, authenticated$sql$;
    execute $sql$grant execute on function public.release_alerts(text, jsonb) to anon$sql$;
  end if;

  -- Called by RLS policies for anon and authenticated; a boolean about the caller's own auth.uid().
  if to_regprocedure('public.is_ad_admin()') is not null then
    execute $sql$alter function public.is_ad_admin() set search_path = ''$sql$;
    execute $sql$revoke all on function public.is_ad_admin() from public$sql$;
    execute $sql$grant execute on function public.is_ad_admin() to anon, authenticated$sql$;
  end if;

  -- Trigger function: no client role executes it; the auth.users trigger runs it regardless of EXECUTE.
  if to_regprocedure('public.handle_new_user()') is not null then
    execute $sql$alter function public.handle_new_user() set search_path = ''$sql$;
    execute $sql$revoke all on function public.handle_new_user() from public, anon, authenticated$sql$;
  end if;

  -- Append-only trigger functions: same, no client EXECUTE.
  if to_regprocedure('public.ad_placements_touch()') is not null then
    execute $sql$alter function public.ad_placements_touch() set search_path = ''$sql$;
    execute $sql$revoke all on function public.ad_placements_touch() from public, anon, authenticated$sql$;
  end if;
  if to_regprocedure('public.inplay_log_append_only()') is not null then
    execute $sql$alter function public.inplay_log_append_only() set search_path = ''$sql$;
    execute $sql$revoke all on function public.inplay_log_append_only() from public, anon, authenticated$sql$;
  end if;
  if to_regprocedure('public.market_log_append_only()') is not null then
    execute $sql$alter function public.market_log_append_only() set search_path = ''$sql$;
    execute $sql$revoke all on function public.market_log_append_only() from public, anon, authenticated$sql$;
  end if;

  -- service_role only (the in-play log writer).
  if to_regprocedure('public.inplay_log_latest(text[],timestamptz)') is not null then
    execute $sql$alter function public.inplay_log_latest(text[], timestamptz) set search_path = ''$sql$;
    execute $sql$revoke all on function public.inplay_log_latest(text[], timestamptz) from public, anon, authenticated$sql$;
    execute $sql$grant execute on function public.inplay_log_latest(text[], timestamptz) to service_role$sql$;
  end if;
end
$do$;

-- One (select ...) per statement instead of one auth.uid() / is_ad_admin() call per row. The expression and the
-- policy's roles are unchanged; only the call is wrapped. Guarded per policy so a project with an older migration
-- set is left as it is until the table/policy exists.
do $do$
declare
  p record;
begin
  for p in
    select * from (values
      ('public', 'profiles', 'profiles select own', 'using', '(select auth.uid()) = id'),
      ('public', 'profiles', 'profiles update own', 'using', '(select auth.uid()) = id'),
      ('public', 'profiles', 'profiles insert own', 'with check', '(select auth.uid()) = id'),
      ('public', 'saved_items', 'saved_items select own', 'using', '(select auth.uid()) = user_id'),
      ('public', 'saved_items', 'saved_items insert own', 'with check', '(select auth.uid()) = user_id'),
      ('public', 'saved_items', 'saved_items delete own', 'using', '(select auth.uid()) = user_id'),
      ('public', 'saved_combos', 'saved_combos select own', 'using', '(select auth.uid()) = user_id'),
      ('public', 'saved_combos', 'saved_combos insert own', 'with check', '(select auth.uid()) = user_id'),
      ('public', 'saved_combos', 'saved_combos update own', 'using', '(select auth.uid()) = user_id'),
      ('public', 'saved_combos', 'saved_combos delete own', 'using', '(select auth.uid()) = user_id'),
      ('public', 'ad_admins', 'ad_admins select if admin', 'using', '(select public.is_ad_admin())'),
      ('public', 'ad_admins', 'ad_admins insert if admin', 'with check', '(select public.is_ad_admin())'),
      ('public', 'ad_admins', 'ad_admins delete if admin', 'using', '(select public.is_ad_admin())'),
      ('public', 'ad_placements', 'ad_placements admin read all', 'using', '(select public.is_ad_admin())'),
      ('public', 'ad_placements', 'ad_placements admin insert', 'with check', '(select public.is_ad_admin())'),
      ('public', 'ad_placements', 'ad_placements admin update', 'using', '(select public.is_ad_admin())'),
      ('public', 'ad_placements', 'ad_placements admin delete', 'using', '(select public.is_ad_admin())'),
      ('storage', 'objects', 'ad creatives admin insert', 'with check', 'bucket_id = ''ad-creatives'' and (select public.is_ad_admin())'),
      ('storage', 'objects', 'ad creatives admin update', 'using', 'bucket_id = ''ad-creatives'' and (select public.is_ad_admin())'),
      ('storage', 'objects', 'ad creatives admin delete', 'using', 'bucket_id = ''ad-creatives'' and (select public.is_ad_admin())')
    ) as t(schema_name, table_name, policy_name, clause, expr)
  loop
    if exists (
      select 1 from pg_policies
      where schemaname = p.schema_name and tablename = p.table_name and policyname = p.policy_name
    ) then
      execute format(
        'alter policy %I on %I.%I %s (%s)',
        p.policy_name, p.schema_name, p.table_name, p.clause, p.expr
      );
    end if;
  end loop;
end
$do$;
