"""scripts/restore_backup.sh with openssl for real and stand-ins for psql / pg_restore: empty-target guard, restore, count check."""
import os
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "restore_backup.sh"

ROWS = {
    "public.crex_players": 2,
    "public.crex_teams": 1,
    "public.inplay_lines": 1,
    "public.match_state": 0,
    "public.profiles": 3,
    "public.tips": 1,
    "public.extra": 1,
}


def sql_dump(rows=None):
    rows = ROWS if rows is None else rows
    out = ["SET statement_timeout = 0;"]
    for table, n in rows.items():
        out += [f"COPY {table} (id) FROM stdin;"] + [str(i) for i in range(n)] + ["\\."]
    return "\n".join(out) + "\n"


def expected(rows=None):
    rows = ROWS if rows is None else rows
    return "".join(f"{t}\t{n}\n" for t, n in sorted(rows.items()))


def setup(tmp_path, rows=None, sql=None, counts=None, present="0", restore_exit="0"):
    rows = ROWS if rows is None else rows
    sql = sql if sql is not None else sql_dump(rows)
    counts = expected(rows) if counts is None else counts
    bin_ = tmp_path / "bin"
    bin_.mkdir()
    (bin_ / "psql").write_text(
        '#!/bin/sh\n'
        'case "$*" in\n'
        '  *query_to_xml*) cat "$STUB_COUNTS" ;;\n'
        '  *) printf "%s\\n" "$STUB_PRESENT" ;;\n'
        'esac\n'
    )
    (bin_ / "pg_restore").write_text(
        '#!/bin/sh\n'
        'case "$*" in\n'
        '  *-f\\ -*) cat > /dev/null; cat "$STUB_SQL" ;;\n'
        '  *) cat > "$STUB_RESTORED"; exit "$STUB_RESTORE_EXIT" ;;\n'
        'esac\n'
    )
    for name in ("psql", "pg_restore"):
        (bin_ / name).chmod(0o755)
    sql_file = tmp_path / "dump.sql"
    sql_file.write_text(sql)
    dump = tmp_path / "db-20261217T021700Z.dump.enc"
    subprocess.run(
        ["openssl", "enc", "-aes-256-cbc", "-pbkdf2", "-iter", "600000", "-salt",
         "-pass", "pass:pass phrase", "-in", str(sql_file), "-out", str(dump)],
        check=True,
    )
    counts_file = tmp_path / "counts.tsv"
    counts_file.write_text(counts)
    restored = tmp_path / "restored.sql"
    env = {
        "PATH": f"{bin_}:{os.environ['PATH']}",
        "BACKUP_PASSPHRASE": "pass phrase",
        "TARGET_DB_URL": "postgresql://stand-in/target?sslmode=disable",
        "STUB_SQL": str(sql_file),
        "STUB_COUNTS": str(counts_file),
        "STUB_RESTORED": str(restored),
        "STUB_PRESENT": present,
        "STUB_RESTORE_EXIT": restore_exit,
    }
    return subprocess.run(["bash", str(SCRIPT), str(dump)], env=env, capture_output=True, text=True), restored


def test_restore_compares_every_row_count_and_prints_no_secret(tmp_path):
    done, restored = setup(tmp_path)
    assert done.returncode == 0, done.stderr
    assert restored.read_text() == sql_dump()
    assert "restored 7 tables, 9 rows" in done.stdout
    assert "core tables present" in done.stdout
    text = done.stdout + done.stderr
    assert "pass phrase" not in text and "postgresql://" not in text


def test_a_non_empty_target_is_refused_before_restoring(tmp_path):
    done, restored = setup(tmp_path, present="3")
    assert done.returncode != 0
    assert "holds 3 table(s)" in done.stderr and "empty database" in done.stderr
    assert not restored.exists()


def test_a_count_that_does_not_match_the_backup_fails(tmp_path):
    wrong = expected(ROWS).replace("public.tips\t1", "public.tips\t2")
    done, restored = setup(tmp_path, counts=wrong)
    assert done.returncode != 0
    assert "row counts after restore differ" in done.stderr
    assert "+public.tips\t2" in done.stderr
    assert restored.exists()


def test_a_missing_core_table_fails_before_restoring(tmp_path):
    rows = {k: v for k, v in ROWS.items() if k != "public.tips"}
    done, restored = setup(tmp_path, rows=rows)
    assert done.returncode != 0
    assert "core table public.tips is not in the backup" in done.stderr
    assert not restored.exists()


@pytest.mark.parametrize("missing", ["BACKUP_PASSPHRASE", "TARGET_DB_URL"])
def test_both_settings_are_required(tmp_path, missing):
    done, _ = setup(tmp_path)
    env = {
        "PATH": os.environ["PATH"],
        "BACKUP_PASSPHRASE": "x",
        "TARGET_DB_URL": "postgresql://stand-in/target",
    }
    del env[missing]
    result = subprocess.run(["bash", str(SCRIPT), str(tmp_path / "nope")], env=env, capture_output=True, text=True)
    assert result.returncode != 0 and missing in result.stderr


def test_a_failed_restore_is_an_error(tmp_path):
    done, restored = setup(tmp_path, restore_exit="1")
    assert done.returncode != 0
