"""scripts/backup_db.sh, with stand-ins for pg_dump / pg_restore: encrypted, private, outside the repository, and nothing left behind when a step fails."""
import os
import stat
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
DUMP = "PGDMP stand-in\nCOPY public.matches (id) FROM stdin;\nrow\n\\.\n"


def run(tmp_path, folder=None, dump="cat \"$0.data\"", restore="cat", **env):
    bin_ = tmp_path / "bin"
    bin_.mkdir(exist_ok=True)
    (bin_ / "pg_dump.data").write_text(DUMP)
    for name, body in (("pg_dump", dump), ("pg_restore", restore)):
        (bin_ / name).write_text(f"#!/bin/sh\n{body}\n")
        (bin_ / name).chmod(0o755)
    full = {"PATH": f"{bin_}:{os.environ['PATH']}", "HOME": str(tmp_path / "home"), "SUPABASE_DB_URL": "postgresql://stand-in", "BACKUP_PASSPHRASE": "pass phrase", **env}
    folder = folder or str(tmp_path / "backups")
    return subprocess.run(["bash", str(ROOT / "scripts" / "backup_db.sh"), folder], env=full, capture_output=True, text=True), Path(folder)


def test_the_backup_is_encrypted_private_and_reads_back(tmp_path):
    done, folder = run(tmp_path)
    assert done.returncode == 0, done.stderr
    (out,) = folder.iterdir()
    assert stat.S_IMODE(out.stat().st_mode) == 0o600
    assert b"COPY" not in out.read_bytes()
    assert "pass phrase" not in done.stdout + done.stderr and "postgresql://" not in done.stdout + done.stderr
    back = subprocess.run(["openssl", "enc", "-d", "-aes-256-cbc", "-pbkdf2", "-iter", "600000", "-pass", "pass:pass phrase", "-in", str(out)], capture_output=True, check=True)
    assert back.stdout.decode() == DUMP


@pytest.mark.parametrize("step", [{"dump": "echo partial; exit 1"}, {"restore": "exit 1"}, {"restore": "cat >/dev/null"}])
def test_a_failed_or_empty_backup_leaves_no_file(tmp_path, step):
    done, folder = run(tmp_path, **step)
    assert done.returncode != 0
    assert list(folder.iterdir()) == []


@pytest.mark.parametrize("missing", ["SUPABASE_DB_URL", "BACKUP_PASSPHRASE"])
def test_both_settings_are_required(tmp_path, missing):
    done, folder = run(tmp_path, **{missing: ""})
    assert done.returncode != 0 and missing in done.stderr and not folder.exists()


def test_a_folder_inside_the_repository_is_refused(tmp_path):
    target = ROOT / "backups-must-not-be-made-here"
    done, folder = run(tmp_path, folder=str(target))
    assert done.returncode != 0 and "inside the repository" in done.stderr and not target.exists()
