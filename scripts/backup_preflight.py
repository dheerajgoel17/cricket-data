#!/usr/bin/env python3
"""Check the settings the nightly database backup needs, without printing their values.

Used by .github/workflows/nightly-backup.yml before it installs tools or touches a database.
A missing setting fails the run with the exact names to set; it never turns into a skipped job.
"""
import argparse
import os
import sys

# name -> (where it is set, what it is for). Values are read by other steps only.
SETTINGS = {
    "SUPABASE_DB_URL": (
        "repository secret",
        "PostgreSQL connection string (Supabase dashboard: Connect, Session pooler)",
    ),
    "BACKUP_PASSPHRASE": (
        "repository secret",
        "encryption passphrase (generate with `openssl rand -base64 48`; keep it apart from the backups)",
    ),
    "SUPABASE_URL": ("repository variable", "project URL"),
    "SUPABASE_SERVICE_KEY": (
        "repository secret",
        "service-role key; reads and writes the private db-backups bucket only",
    ),
    "TARGET_DB_URL": (
        "verify workflow",
        "connection string of the ephemeral EMPTY PostgreSQL service set by the workflow",
    ),
}

REQUIRED = {
    "backup": ("SUPABASE_DB_URL", "BACKUP_PASSPHRASE", "SUPABASE_URL", "SUPABASE_SERVICE_KEY"),
    "dry-run": ("SUPABASE_DB_URL", "BACKUP_PASSPHRASE", "SUPABASE_URL", "SUPABASE_SERVICE_KEY"),
    "verify": ("BACKUP_PASSPHRASE", "TARGET_DB_URL", "SUPABASE_URL", "SUPABASE_SERVICE_KEY"),
}


def missing(mode, env=None):
    env = os.environ if env is None else env
    return [name for name in REQUIRED[mode] if not env.get(name, "")]


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", choices=sorted(REQUIRED), default="backup")
    args = parser.parse_args(argv)
    absent = missing(args.mode)
    if not absent:
        print(f"backup preflight: mode={args.mode}; all required settings are present (values not shown)")
        return 0
    print(f"backup preflight: mode={args.mode}; {len(absent)} required setting(s) are missing", file=sys.stderr)
    for name in absent:
        kind, purpose = SETTINGS[name]
        print(f"  missing {kind} {name}: {purpose}", file=sys.stderr)
    names = ", ".join(absent)
    print(
        f"::error title=Nightly database backup is not configured::Missing: {names}. "
        "Add them in GitHub Settings > Secrets and variables > Actions; "
        'see docs/OPERATIONS.md, "Nightly database backup". No backup was taken.',
        file=sys.stderr,
    )
    return 1


if __name__ == "__main__":
    sys.exit(main())
