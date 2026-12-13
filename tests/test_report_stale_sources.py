"""An odds source that fails for a whole day turns the run red; one bad read does not."""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "report_stale_sources.py"


def run(tmp_path, sources, *args):
    path = tmp_path / "latest.json"
    path.write_text(json.dumps({"generated_at_utc": "2026-12-10T15:30:00Z", "sources": sources}))
    return subprocess.run([sys.executable, str(SCRIPT), str(path), *args], capture_output=True, text=True)


def test_a_source_down_for_a_day_fails_the_run(tmp_path):
    r = run(tmp_path, {"feedh": {"status": "error", "reason": "HTTPError: HTTP Error 301:\nmoved", "failing_since_utc": "2026-12-09T15:30:00Z"},
                       "smarkets": {"status": "ok", "rows": 5}})
    assert r.returncode == 1
    assert r.stdout.startswith("::error title=Odds source down::feedh has failed since 2026-12-09T15:30:00Z: HTTPError: HTTP Error 301: moved (")
    assert r.stdout.count("\n") == 1


def test_a_bad_read_or_a_working_source_does_not(tmp_path):
    fine = {"feedh": {"status": "error", "reason": "timeout", "failing_since_utc": "2026-12-09T15:30:01Z"},
            "feedk": {"status": "skipped", "reason": "not set"}, "smarkets": {"status": "ok", "rows": 5, "last_ok_utc": "2026-12-01T00:00:00Z"}}
    r = run(tmp_path, fine)
    assert (r.returncode, r.stdout) == (0, "")
    assert run(tmp_path, fine, "--hours", "1").returncode == 1


def test_a_crashed_pipeline_is_left_to_its_own_error(tmp_path):
    missing = subprocess.run([sys.executable, str(SCRIPT), str(tmp_path / "none.json")], capture_output=True, text=True)
    assert missing.returncode == 0 and "::warning::" in missing.stdout
    assert run(tmp_path, {}).returncode == 0


def test_the_hourly_job_checks_after_its_outputs_are_committed():
    flow = (ROOT / ".github" / "workflows" / "value-bets.yml").read_text(encoding="utf-8")
    assert flow.index("name: Commit outputs") < flow.index("run: python3 scripts/report_stale_sources.py")
