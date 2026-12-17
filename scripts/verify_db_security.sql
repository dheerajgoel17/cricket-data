-- Read-only verification for supabase/migrations/20261217_database_security_hardening.sql.
-- Run in the SQL editor after applying. The expected matrix and the rollback steps are in docs/OPERATIONS.md,
-- "Database security hardening".

-- Function privileges and search_path. Expected:
--   apply_match_state, claim_alerts, release_alerts: anon only (security definer, search_path "")
--   is_ad_admin: anon + authenticated (security definer, search_path "")
--   handle_new_user: no client role (security definer, search_path "")
--   ad_placements_touch, inplay_log_append_only, market_log_append_only: no client role (search_path "")
--   inplay_log_latest: service_role only (search_path "")
-- service_role is otherwise not constrained by the migration.
select p.oid::regprocedure as function,
       p.prosecdef as security_definer,
       p.proconfig as settings,
       has_function_privilege('anon', p.oid, 'execute') as anon_execute,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated_execute,
       has_function_privilege('service_role', p.oid, 'execute') as service_role_execute,
       exists (
         select 1
         from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
         where a.grantee = 0 and a.privilege_type = 'EXECUTE'
       ) as public_execute
from pg_proc p
where p.pronamespace = 'public'::regnamespace
  and p.proname in ('apply_match_state', 'claim_alerts', 'release_alerts', 'is_ad_admin', 'handle_new_user',
                    'ad_placements_touch', 'inplay_log_append_only', 'market_log_append_only', 'inplay_log_latest')
order by 1;

-- No rows expected: no policy left calling auth.uid() or is_ad_admin() outside a one-per-statement sub-select.
-- (The deparsed form of a wrapped call looks like `( SELECT auth.uid() AS uid)`.)
select schemaname, tablename, policyname, qual, with_check
from pg_policies
where regexp_replace(
        coalesce(qual, '') || ' ' || coalesce(with_check, ''),
        'select[[:space:]]+(public\.)?(auth\.uid|is_ad_admin)\(\)',
        '', 'gi'
      ) ~ '(auth\.uid|is_ad_admin)\(\)';

-- The token hash table stays outside the client roles' reach. Expected: both false.
select n.nspname as schema,
       has_schema_privilege('anon', n.oid, 'usage') as anon_usage,
       has_schema_privilege('authenticated', n.oid, 'usage') as authenticated_usage
from pg_namespace n
where n.nspname = 'private';
