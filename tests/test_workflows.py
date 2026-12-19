"""No workflow may turn a failed command into a green run."""
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FLOWS = sorted((ROOT / ".github" / "workflows").glob("*.yml"))
GATE = "scripts/report_failed_steps.py"


def steps(path):
    """The text of each step, by the six-space list marker every workflow here uses."""
    out, cur = [], None
    for line in path.read_text(encoding="utf-8").split("\n"):
        if line.startswith("      - "):
            cur = [line.replace("      - ", "        ", 1)]
            out.append(cur)
        elif re.match(r"(  )?\S", line):
            cur = None
        elif cur is not None:
            cur.append(line)
    return ["\n".join(s) for s in out]


def production(path):
    """Runs on its own (not only by hand): its failures have to be seen without anyone looking."""
    return bool(re.search(r"^  (schedule|push|pull_request|workflow_run):", path.read_text(encoding="utf-8"), re.M)) or path.stem in {"inplay", "site", "value-bets"}


def test_the_parser_sees_the_steps():
    assert len(FLOWS) > 10 and sum(len(steps(p)) for p in FLOWS) > 50


def test_a_cache_is_saved_under_the_name_it_is_restored_by():
    """A save key of its own never matches the restore, so every run downloads again and a failed download has nothing to fall back on."""
    pairs = 0
    for p in FLOWS:
        found = steps(p)
        for save in (s for s in found if "actions/cache/save@" in s):
            key = re.search(r"^\s+key: (.+)$", save, re.M).group(1)
            restores = [s for s in found if "actions/cache/restore@" in s]
            ids = [re.search(r"^\s+id: (\S+)", s, re.M) for s in restores]
            keys = [re.search(r"^\s+key: ([^#\n]+)", s, re.M).group(1).strip() for s in restores]
            keys += [f"${{{{ steps.{i.group(1)}.outputs.cache-primary-key }}}}" for i in ids if i]
            assert key.strip() in keys, f"{p.name}: saves {key}, restores {keys}"
            pairs += 1
    assert pairs


def test_a_failed_archive_download_still_has_an_earlier_copy_to_read():
    restore = next(s for s in steps(ROOT / ".github" / "workflows" / "value-bets.yml") if "actions/cache/restore@" in s)
    assert re.search(r"^\s+restore-keys: fancy-dl2-(\s|$)", restore, re.M)
    site = next(s for s in steps(ROOT / ".github" / "workflows" / "site.yml") if "actions/cache/restore@" in s)
    assert re.search(r"^\s+site-dl7-(\s|#|$)", site, re.M)


def test_a_failed_site_base_download_keeps_the_restored_archive_and_only_warns():
    path = ROOT / ".github" / "workflows" / "site.yml"
    found = steps(path)
    download = next(s for s in found if "scripts/download_base_archive.py" in s)
    assert re.search(r"^\s+id: base_download$", download, re.M) and "        continue-on-error: true" in download
    save = next(s for s in found if "actions/cache/save@" in s)
    assert "steps.base_download.outcome == 'success'" in save  # a failed download never overwrites today's cache with the old archive
    assert "--optional news,base_download,grade_inplay" in path.read_text(encoding="utf-8")


def test_the_scraper_reuses_a_recent_base_archive_instead_of_downloading_every_run():
    path = ROOT / ".github" / "workflows" / "scraper-update.yml"
    found = steps(path)
    restore = next(s for s in found if "actions/cache/restore@" in s and "base-recent-" in s)
    assert re.search(r"^\s+restore-keys: base-recent-(\s|$)", restore, re.M)
    download = next(s for s in found if "download_base_archive.py" in s and "recently_added_30_json.zip" in s)
    assert "continue-on-error: true" in download
    scrape = next(s for s in found if "cricket-data update --enable-scraper" in s)
    assert "ARGS+=(--zip .basecache/recently_added_30_json.zip)" in scrape
    assert "--optional health,scrape,base_download" in path.read_text(encoding="utf-8")


def test_a_pipe_into_tee_keeps_the_exit_code():
    bad = [f"{p.name}: {s.strip().splitlines()[0]}" for p in FLOWS for s in steps(p)
           if re.search(r"\|\s*tee\b", s) and not re.search(r"shell: bash|pipefail|PIPESTATUS", s)]
    assert not bad


def test_a_step_allowed_to_fail_is_still_reported():
    bad = []
    for p in FLOWS:
        text = p.read_text(encoding="utf-8")
        if not production(p):
            continue
        for s in steps(p):
            if not re.search(r"^        continue-on-error: true", s, re.M):
                continue
            sid = re.search(r"^        id: (\S+)", s, re.M)
            if not sid or (GATE not in text and f"steps.{sid[1]}.outcome" not in text):
                bad.append(f"{p.name}: {s.strip().splitlines()[0]}")
    assert not bad


def test_no_lost_push_is_silent():
    assert not [p.name for p in FLOWS if re.search(r"git push[^\n]*\|\| true", p.read_text(encoding="utf-8"))]


def test_a_pull_request_run_never_holds_the_database_write_key():
    """A pull request runs unreviewed code: the value-bets dry run and the tips run once settled and upserted production rows."""
    guard, bad = "github.event_name != 'pull_request'", []
    for p in FLOWS:
        text = p.read_text(encoding="utf-8")
        if not re.search(r"^  pull_request:", text, re.M):
            continue
        guarded = {line for s in steps(p) if re.search(rf"^        if: .*{re.escape(guard)}", s, re.M) for line in s.split("\n")}
        bad += [f"{p.name}: {line.strip()[:80]}" for line in text.split("\n")
                if "secrets.SUPABASE_SERVICE_KEY" in line and guard not in line and line not in guarded]
    assert not bad


def gate(steps_json, *args):
    env = {} if steps_json is None else {"STEPS": json.dumps(steps_json)}
    return subprocess.run([sys.executable, str(ROOT / GATE), *args], env=env, capture_output=True, text=True)


def test_the_gate_fails_on_a_failed_step_only():
    ok, no = {"outcome": "success"}, {"outcome": "failure"}
    assert gate({"a": ok, "b": {"outcome": "skipped"}}).returncode == 0
    assert gate({"a": ok, "ledger": no}).returncode == 1
    soft = gate({"news": no}, "--optional", "news")
    assert soft.returncode == 0 and "::warning::step 'news' failed" in soft.stdout
    assert gate({"a": no}, "--warn-only").returncode == 0
    assert gate(None).returncode == 2


def test_the_odds_pipeline_exits_non_zero_when_it_crashes(tmp_path, monkeypatch):
    from value_bets import config, pipeline

    def boom():
        raise ValueError("synthetic")

    monkeypatch.setattr(config, "OUT", tmp_path)
    monkeypatch.setattr(pipeline, "run", boom)
    assert pipeline.main() == 1
    assert "synthetic" in (tmp_path / "last_error.txt").read_text()
