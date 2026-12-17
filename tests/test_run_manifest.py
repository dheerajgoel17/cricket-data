"""The run manifest helper: hashes, failure class, safe sending, and the workflows that call it."""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "run_manifest.py"
NAMED = ["site", "value-bets", "scraper-update", "inplay", "tips-poll", "daily-update", "balls-update", "weekly-heal"]


def run(*args, **env):
    full = {"PATH": os.environ["PATH"], **env}
    return subprocess.run([sys.executable, str(SCRIPT), *args], env=full, capture_output=True, text=True)


def test_a_run_manifest_carries_hashes_the_outcome_and_the_attempt(tmp_path):
    inp, out = tmp_path / "in.txt", tmp_path / "out"
    inp.write_text("input")
    out.mkdir()
    (out / "a.json").write_text("one")
    at = "2026-12-17T10:30:00Z"
    r = run("--dry-run", "--job", "site", "--status", "success", "--input", str(inp), "--output", str(out), "--at", at,
            GITHUB_RUN_ID="123", GITHUB_RUN_ATTEMPT="2")
    assert r.returncode == 0, r.stderr
    got = json.loads(r.stdout)
    assert {k: got[k] for k in ("job", "status", "failure_class", "at", "run_id", "attempt")} == {
        "job": "site", "status": "success", "failure_class": None, "at": at, "run_id": "123", "attempt": 2}
    assert len(got["input_hash"]) == len(got["output_hash"]) == 64
    (out / "a.json").write_text("two")
    changed = json.loads(run("--dry-run", "--job", "site", "--status", "success", "--output", str(out)).stdout)
    assert changed["output_hash"] != got["output_hash"]
    # a path that does not exist is "not available", not a zero hash
    missing = json.loads(run("--dry-run", "--job", "site", "--status", "success", "--output", str(tmp_path / "absent")).stdout)
    assert missing["output_hash"] is None


def test_a_failed_run_names_the_failed_step_and_missing_inputs_fall_back_to_the_commit():
    steps = json.dumps({"scrape": {"outcome": "failure"}, "commit": {"outcome": "success"}})
    got = json.loads(run("--dry-run", "--job", "scraper-update", "--status", "failure", STEPS=steps, GITHUB_SHA="abc123").stdout)
    assert got["failure_class"] == "step:scrape"
    assert got["output_hash"] is None
    assert len(got["input_hash"]) == 64
    cancelled = json.loads(run("--dry-run", "--job", "inplay", "--status", "cancelled").stdout)
    assert cancelled["failure_class"] == "cancelled"


def test_without_the_status_secrets_there_is_no_send_and_a_send_error_is_only_a_warning():
    quiet = run("--job", "site", "--status", "success")
    assert (quiet.returncode, quiet.stdout, quiet.stderr) == (0, "", "")
    down = run("--job", "site", "--status", "success", STATUS_URL="http://127.0.0.1:1", STATUS_BEAT_TOKEN="x")
    assert down.returncode == 0
    assert "the status page was not told about this run" in down.stderr


def test_every_named_production_workflow_posts_its_manifest():
    for name in NAMED:
        text = (ROOT / ".github" / "workflows" / f"{name}.yml").read_text(encoding="utf-8")
        assert text.count("python3 scripts/run_manifest.py") == 1, name
        assert "name: Run manifest" in text, name
        assert f"--job {name} " in text, name
        assert "github.event_name != 'pull_request'" in text, name
        assert "STATUS_BEAT_TOKEN" in text and "STATUS_URL" in text, name


def test_sparse_checkout_workflows_include_the_manifest_script():
    """A sparse checkout that omits the script fails before run_manifest.py can report anything."""
    for name in NAMED:
        text = (ROOT / ".github" / "workflows" / f"{name}.yml").read_text(encoding="utf-8")
        m = re.search(r"sparse-checkout:\s*\|\n((?:\s+.*\n)+)", text)
        if not m:
            continue
        assert "scripts/run_manifest.py" in m.group(1), name
