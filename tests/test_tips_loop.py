"""scripts/tips_loop.sh with stand-ins for python and git: a failed settle is a GitHub error that fails the run, after the loop finishes."""
import os
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def run(tmp_path, settle_exit):
    bin_ = tmp_path / "bin"
    bin_.mkdir()
    calls = tmp_path / "calls.log"
    (bin_ / "python").write_text(f'#!/bin/sh\necho "python $*" >> "{calls}"\ncase "$*" in *tips_settle*--archive-stale*) exit 1;; *tips_settle*) exit {settle_exit};; esac\n')
    (bin_ / "git").write_text(f'#!/bin/sh\necho "git $*" >> "{calls}"\ncase "$1" in diff) exit 0;; esac\n')
    for f in bin_.iterdir():
        f.chmod(0o755)
    env = {"PATH": f"{bin_}:{os.environ['PATH']}", "TIPS_LOOP_SECONDS": "3", "TIPS_TG_EVERY": "1"}
    done = subprocess.run(["bash", str(ROOT / "scripts" / "tips_loop.sh")], cwd=tmp_path, env=env, capture_output=True, text=True, timeout=60)
    return done, calls.read_text().splitlines()


def test_a_failed_settle_is_an_error_and_fails_the_run_after_the_loop(tmp_path):
    done, calls = run(tmp_path, settle_exit=1)
    assert done.returncode == 1
    assert re.search(r"^::error::tips settle failed \(\d+ s\)$", done.stdout, re.MULTILINE)
    assert done.stdout.rstrip().endswith("::error::tips settle failed 1 time(s) in this run")
    assert sum("tips_poll" in c for c in calls) >= 2  # the loop went on polling after the failure
    assert calls[-1].startswith("git diff")  # and the closing cursor commit still ran


def test_a_good_run_exits_zero(tmp_path):
    done, _ = run(tmp_path, settle_exit=0)
    assert done.returncode == 0, done.stdout
    assert "::error::" not in done.stdout
