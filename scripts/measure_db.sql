-- What the database is spending on. Read only. Run in the SQL editor before a deploy and again a day after, and compare: the counters only ever grow.
select now() as taken_at,
  (select stats_reset from extensions.pg_stat_statements_info) as counting_since,
  (select round(sum(wal_bytes) / 1048576.0, 1) from extensions.pg_stat_statements) as wal_mb_all_statements,
  pg_size_pretty(pg_database_size(current_database())) as database_size;

select relname as table_name, n_live_tup as rows, n_tup_ins as inserted, n_tup_upd as updated, n_tup_del as deleted
from pg_stat_user_tables
where relname in ('crex_players', 'crex_teams', 'match_state', 'inplay_lines', 'inplay_trail')
order by n_tup_upd desc;

select left(regexp_replace(query, '\s+', ' ', 'g'), 110) as statement, calls, rows, round(wal_bytes / 1048576.0, 1) as wal_mb, round((total_exec_time / 1000)::numeric) as seconds
from extensions.pg_stat_statements
order by wal_bytes desc
limit 12;
