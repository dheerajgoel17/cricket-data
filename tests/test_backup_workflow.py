"""The nightly-backup workflow is scheduled, has a manual drill, and never publishes a dump."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORKFLOW = ROOT / ".github" / "workflows" / "nightly-backup.yml"


def text():
    return WORKFLOW.read_text(encoding="utf-8")


def test_every_night_is_scheduled_and_the_job_can_be_dispatched_with_three_modes():
    found = text()
    assert re.search(r"^\s+- cron: \"17 2 \* \* \*\"$", found, re.M)
    assert re.search(r"^\s+workflow_dispatch:$", found, re.M)
    for mode in ("backup", "verify", "dry-run"):
        assert re.search(rf"^\s+- {mode}$", found, re.M), mode
    assert re.search(r"^\s+default: backup$", found, re.M)


def test_the_workflow_uses_the_reviewed_scripts():
    found = text()
    for script in ("scripts/backup_preflight.py", "scripts/backup_store.py", "scripts/backup_db.sh", "scripts/restore_backup.sh"):
        assert script in found, script
    assert 'env.MODE == \'backup\'' in found and 'env.MODE == \'verify\'' in found and 'env.MODE == \'dry-run\'' in found


def test_the_dump_is_never_a_public_artifact_or_committed():
    found = text()
    assert "actions/upload-artifact" not in found and "actions/cache" not in found
    assert "gh release" not in found and "git add" not in found and "git push" not in found
    assert "failure()" not in found  # the backup must fail the run, not be silently swallowed


def test_only_the_read_permission_is_granted_and_the_missing_names_are_wired():
    found = text()
    assert "permissions:\n  contents: read\n" in found
    for name in ("SUPABASE_DB_URL", "BACKUP_PASSPHRASE", "SUPABASE_SERVICE_KEY"):
        assert f"secrets.{name}" in found, name
    assert "vars.SUPABASE_URL" in found
    assert "secrets.TARGET_DB_URL" not in found
    assert "postgres:17" in found and "TARGET_DB_URL" in found
    assert "BACKUP_KEEP" in found


def test_verify_uses_an_ephemeral_empty_postgres_with_supabase_roles():
    found = text()
    assert re.search(r"^\s+services:\n\s+postgres:\n\s+image: postgres:17$", found, re.M)
    assert "create role anon nologin; create role authenticated nologin; create role service_role nologin;" in found
    assert "inputs.mode == 'verify'" in found
    assert "postgresql://postgres:postgres@127.0.0.1:5432/postgres?sslmode=disable" in found
    assert "psql -h 127.0.0.1 -U postgres" in found


def test_the_backup_file_is_deleted_from_the_runner_even_after_a_failure():
    found = text()
    assert re.search(r"if: always\(\)\n\s+run: rm -rf \"\$RUNNER_TEMP/db-backups\" \"\$RUNNER_TEMP/db-restore\"", found)
