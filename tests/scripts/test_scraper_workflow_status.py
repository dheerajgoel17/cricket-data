import json
from pathlib import Path
from runpy import run_path

CLASSIFY = run_path(str(Path(__file__).resolve().parents[2] / "scripts" / "scraper_workflow_status.py"))["classify"]
START = 1797140000
NOW = START + 120
FRESH = "2026-12-13T05:34:00+00:00"
OLD = "2026-12-12T00:00:00+00:00"
BATCH = {"succeeded": 0, "failed": 0, "not_found": 0, "already_in_cricsheet": 30}


def check(tmp_path, *, report=None, batch=None, cli=0, tee=0, requested=True, health=False):
    if report:
        (tmp_path / "scraper_run_report.json").write_text(json.dumps(report))
    if batch:
        (tmp_path / "state").mkdir(exist_ok=True)
        (tmp_path / "state" / "last_backfill.json").write_text(json.dumps(batch))
    return CLASSIFY(tmp_path, START, NOW, cli, tee, requested, health)


def test_masked_crash_and_absent_batch_fail_after_diagnostics(tmp_path):
    state = check(tmp_path, report={"completed_at": OLD, "sources_failed": ["a"]}, cli=1)
    assert state["hard_failure"] and state["has_failures"]
    assert not state["report_current"]
    assert "without a matching failure report" in state["failure_reason"]
    assert "fresh batch report" in state["failure_reason"]


def test_stale_batch_is_not_a_success_even_when_cli_green(tmp_path):
    assert check(tmp_path, batch={"ran_at": OLD, "batch": BATCH})["hard_failure"]


def test_current_batch_can_save_zero_and_soft_optional_source_remains_warning(tmp_path):
    state = check(tmp_path, report={"completed_at": FRESH, "sources_failed": ["optional"]},
                  batch={"ran_at": FRESH, "batch": BATCH}, cli=1, health=True)
    assert state["report_current"] and state["has_failures"] and not state["hard_failure"]
    assert "succeeded 0" in state["summary"][0]


def test_caught_backfill_exception_is_hard_even_if_batch_file_exists(tmp_path):
    state = check(tmp_path, report={"completed_at": FRESH, "sources_failed": ["crex-backfill"]},
                  batch={"ran_at": FRESH, "batch": BATCH}, cli=1)
    assert state["hard_failure"]
    assert state["failure_reason"] == "History backfill raised an error"


def test_routine_runs_do_not_require_or_count_stale_backfill(tmp_path):
    state = check(tmp_path, batch={"ran_at": OLD, "batch": BATCH}, requested=False)
    assert not state["has_failures"] and state["summary"] == []
    assert check(tmp_path, requested=False, tee=1)["hard_failure"]


def test_cli_signal_is_hard_even_with_a_fresh_partial_report(tmp_path):
    state = check(tmp_path, report={"completed_at": FRESH, "sources_failed": ["optional"]}, cli=137, requested=False)
    assert state["hard_failure"]
