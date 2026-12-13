#!/usr/bin/env bash
# An encrypted backup of the database, written outside this repository. Take one before any change to production data or schema.
#
#   SUPABASE_DB_URL=... BACKUP_PASSPHRASE=... scripts/backup_db.sh [folder]      (folder: ~/db-backups unless given)
#
# Needs pg_dump and pg_restore (PostgreSQL client 17 or newer) and openssl. Storage files (images, logs) are not in it, only their rows. Neither value is printed.
# The finished file is decrypted and read through once; if that fails it is removed. Restore steps: docs/OPERATIONS.md, "Database backup".
set -euo pipefail
umask 077

: "${SUPABASE_DB_URL:?set SUPABASE_DB_URL to the database connection string (Supabase dashboard, Connect, Session pooler)}"
: "${BACKUP_PASSPHRASE:?set BACKUP_PASSPHRASE: the backup cannot be read without it}"
export BACKUP_PASSPHRASE

repo=$(cd "$(dirname "$0")/.." && pwd -P)
inside() { case "$1/" in "$repo"/*) echo "backup_db: $1 is inside the repository; choose a folder outside it" >&2; exit 1 ;; esac; }
dir=${1:-$HOME/db-backups}
case "$dir" in /*) ;; *) dir="$PWD/$dir" ;; esac
inside "$dir"
mkdir -p "$dir"
dir=$(cd "$dir" && pwd -P)
inside "$dir"

out="$dir/db-$(date -u +%Y%m%dT%H%M%SZ).dump.enc"
cipher=(-aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_PASSPHRASE)
done_ok=
trap '[ -n "$done_ok" ] || rm -f "$out"' EXIT

pg_dump "$SUPABASE_DB_URL" --format=custom --schema=public --schema=private --schema=auth --schema=storage --schema=supabase_migrations |
  openssl enc "${cipher[@]}" -salt -out "$out"
tables=$(openssl enc -d "${cipher[@]}" -in "$out" | pg_restore -f - | grep -c '^COPY ')  # a backup that cannot be read back is not one

done_ok=1
echo "backup_db: $out ($(wc -c <"$out" | tr -d ' ') bytes, $tables tables), read back successfully"
