#!/usr/bin/env bash
# Restore an encrypted backup into an EMPTY database, then prove its row counts.
#
#   TARGET_DB_URL=... BACKUP_PASSPHRASE=... scripts/restore_backup.sh FILE.dump.enc
#
# FILE is the .dump.enc written by scripts/backup_db.sh. The target must have no user
# tables; never point this at production. Needs pg_restore and psql (PostgreSQL client
# 17 or newer) and openssl. Neither the URL nor the passphrase is printed.
# The manual path from the nightly workflow is docs/OPERATIONS.md, "Nightly database backup".
set -euo pipefail
umask 077

: "${BACKUP_PASSPHRASE:?set BACKUP_PASSPHRASE: the backup cannot be read without it}"
: "${TARGET_DB_URL:?set TARGET_DB_URL to an EMPTY PostgreSQL database, never production}"
file=${1:?usage: scripts/restore_backup.sh FILE.dump.enc}
[ -f "$file" ] || { echo "restore_backup: $file is not a file" >&2; exit 1; }
export BACKUP_PASSPHRASE
cipher=(-aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_PASSPHRASE)
# The tables the site cannot run without. They must be present in the backup (zero rows is allowed).
core=(public.crex_players public.crex_teams public.match_state public.inplay_lines public.profiles public.tips)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# The target has to be empty: a restore over live rows would mix two histories.
present=$(psql "$TARGET_DB_URL" -X -v ON_ERROR_STOP=1 -At -c "
select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')
  and n.nspname not in ('pg_catalog', 'information_schema')
  and n.nspname not like 'pg_toast%'")
if [ "$present" != 0 ]; then
  echo "restore_backup: TARGET_DB_URL holds $present table(s); restore only into an empty database" >&2
  exit 1
fi

# Expected row counts come from the encrypted dump itself: pg_restore's SQL form has one
# COPY block per table, so no separate manifest can drift from the backup.
openssl enc -d "${cipher[@]}" -in "$file" |
  pg_restore -f - |
  awk '
    /^COPY / {
      table = $2
      sub(/^"/, "", table); sub(/"$/, "", table)
      rows = 0; copying = 1; next
    }
    copying && $0 == "\\." { printf "%s\t%d\n", table, rows; copying = 0; next }
    copying { rows++ }
  ' | LC_ALL=C sort > "$tmp/expected.tsv"

for table in "${core[@]}"; do
  awk -F '\t' -v t="$table" '$1 == t { found = 1 } END { exit !found }' "$tmp/expected.tsv" ||
    { echo "restore_backup: core table $table is not in the backup" >&2; exit 1; }
done

# One transaction: any error leaves the target empty, not half-restored. --clean removes the
# empty target's default public schema (the dump has its own CREATE SCHEMA public); the guard
# above has already refused a target with any user relation.
openssl enc -d "${cipher[@]}" -in "$file" |
  pg_restore --no-owner --no-privileges --clean --if-exists --single-transaction --exit-on-error -d "$TARGET_DB_URL"

# Compare every table in the five schemas the backup dumps with the counts read above.
psql "$TARGET_DB_URL" -X -v ON_ERROR_STOP=1 -At -F $'\t' -c "
select n.nspname || '.' || c.relname,
       (xpath('/row/cnt/text()', query_to_xml(format('select count(*) as cnt from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r', 'p')
  and n.nspname in ('public', 'private', 'auth', 'storage', 'supabase_migrations')
order by 1" | LC_ALL=C sort > "$tmp/actual.tsv"

if ! diff -u "$tmp/expected.tsv" "$tmp/actual.tsv" > "$tmp/counts.diff"; then
  echo "restore_backup: row counts after restore differ from the backup" >&2
  sed -n '1,80p' "$tmp/counts.diff" >&2
  exit 1
fi
tables=$(wc -l < "$tmp/expected.tsv" | tr -d ' ')
rows=$(awk -F '\t' '{ n += $2 } END { print n + 0 }' "$tmp/expected.tsv")
echo "restore_backup: restored $tables tables, $rows rows; core tables present and every row count matches the backup"
