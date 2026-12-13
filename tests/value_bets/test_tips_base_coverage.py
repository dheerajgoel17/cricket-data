import csv
import gzip
import importlib.util
import zipfile
from datetime import date
from pathlib import Path

_path = Path(__file__).resolve().parents[2] / "scripts" / "check_tips_base_coverage.py"
_spec = importlib.util.spec_from_file_location("check_tips_base_coverage", _path)
_module = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_module)
coverage = _module.coverage


def test_recent_coverage_counts_only_expected_canonical_finals(tmp_path):
    matches = tmp_path / "matches"
    matches.mkdir()
    def put(month, rows):
        with gzip.open(matches / f"{month}.csv.gz", "wt", newline="") as f:
            w = csv.writer(f)
            w.writerow(["match_id", "date", "source", "result"])
            w.writerows(rows)

    put("2026-11", [
        ["10", "2026-11-30", "cricsheet", "win"],
        ["11", "2026-11-27", "cricsheet", "win"],
    ])
    put("2026-12", [
        ["12", "2026-12-02", "cricsheet", "tie"],
        ["13", "2026-12-01", "crex", "win"],
        ["14", "2026-12-01", "cricsheet", "no result"],
        ["15", "2026-12-03", "cricsheet", "win"],
    ])
    archive = tmp_path / "base.zip"
    today = date(2026, 12, 2)
    assert coverage(tmp_path, archive, today) == (2, 0, False)
    archive.write_text("not a ZIP")
    assert coverage(tmp_path, archive, today) == (2, 0, False)
    with zipfile.ZipFile(archive, "w") as z:
        z.writestr("10.json", "{}")
        z.writestr("wrong/12.json", "{}")
    assert coverage(tmp_path, archive, today) == (2, 1, True)
    with zipfile.ZipFile(archive, "a") as z:
        z.writestr("12.json", "{}")
    assert coverage(tmp_path, archive, today) == (2, 2, True)


def test_workflow_cache_is_keyed_to_the_imported_matches():
    workflow = _path.parents[1] / ".github/workflows/tips-poll.yml"
    text = workflow.read_text()
    assert "hashFiles('data/matches/*.csv.gz')" in text
    assert text.index("Check recent Base delivery coverage") < text.index("Poll and settle loop")
    assert "restore-keys:" not in text
