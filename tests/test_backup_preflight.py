"""The nightly-backup preflight names the missing setup and never prints a value."""
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "backup_preflight.py"
VALUES = {
    "SUPABASE_DB_URL": "postgresql://stand-in/db",
    "BACKUP_PASSPHRASE": "stand-in-passphrase",
    "SUPABASE_URL": "http://stand-in.invalid",
    "SUPABASE_SERVICE_KEY": "stand-in-service-key",
    "TARGET_DB_URL": "postgresql://stand-in/target",
}


def run(mode="backup", **overrides):
    env = {"PATH": os.environ["PATH"], **VALUES, **overrides}
    return subprocess.run([sys.executable, str(SCRIPT), "--mode", mode], env=env, capture_output=True, text=True)


def test_all_present_passes_without_printing_values():
    done = run()
    assert done.returncode == 0
    text = done.stdout + done.stderr
    assert "mode=backup" in text
    assert not any(v in text for v in VALUES.values())


def test_backup_missing_names_are_exact_and_actionable():
    done = run(SUPABASE_DB_URL="", BACKUP_PASSPHRASE="")
    assert done.returncode == 1
    text = done.stderr
    assert "SUPABASE_DB_URL" in text and "BACKUP_PASSPHRASE" in text
    assert "repository secret" in text and "repository variable" not in text
    assert "::error title=Nightly database backup is not configured::" in text
    assert "No backup was taken" in text
    assert "SUPABASE_SERVICE_KEY" not in text and "SUPABASE_URL" not in text


def test_every_missing_name_is_listed_once():
    done = run(SUPABASE_DB_URL="", BACKUP_PASSPHRASE="", SUPABASE_URL="", SUPABASE_SERVICE_KEY="")
    assert done.returncode == 1
    for name in ("SUPABASE_DB_URL", "BACKUP_PASSPHRASE", "SUPABASE_URL", "SUPABASE_SERVICE_KEY"):
        assert done.stderr.count(name) == 2, name  # the line and the one-line annotation
    assert "repository variable SUPABASE_URL" in done.stderr


def test_verify_needs_an_empty_target_but_not_the_source_database():
    done = run("verify", TARGET_DB_URL="")
    assert done.returncode == 1
    assert "Missing: TARGET_DB_URL." in done.stderr
    assert "SUPABASE_DB_URL" not in done.stderr
    done = run("verify")
    assert done.returncode == 0


def test_dry_run_checks_the_same_settings_as_a_backup():
    assert run("dry-run").returncode == 0
    done = run("dry-run", BACKUP_PASSPHRASE="")
    assert done.returncode == 1 and "Missing: BACKUP_PASSPHRASE." in done.stderr
