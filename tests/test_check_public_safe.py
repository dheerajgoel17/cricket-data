"""The public-safety check refuses a tracked Wrangler cache."""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "check_public_safe.py"


def check(root: Path):
    return subprocess.run([sys.executable, str(SCRIPT)], cwd=root, capture_output=True, text=True)


@pytest.mark.parametrize("rel", [".wrangler/cache/wrangler-account.json", "scheduler/.wrangler/cache/wrangler-account.json"])
def test_tracked_wrangler_path_fails(tmp_path, rel):
    subprocess.run(["git", "init", "-q"], cwd=tmp_path, check=True)
    f = tmp_path / rel
    f.parent.mkdir(parents=True)
    f.write_text("{}")
    (tmp_path / ".gitignore").write_text(".wrangler/\n")
    assert check(tmp_path).returncode == 0  # ignored and untracked: a normal local checkout
    subprocess.run(["git", "add", "-f", rel], cwd=tmp_path, check=True)
    r = check(tmp_path)
    assert r.returncode == 1
    assert "Wrangler cache" in r.stderr
    f.unlink()  # still in the index, so still published by the next push
    assert check(tmp_path).returncode == 1
