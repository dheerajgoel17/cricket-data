import importlib.util
from pathlib import Path

import pytest

Image = pytest.importorskip("PIL.Image")  # Pillow is installed by the preview workflow, not by the test extras

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("match_cover", ROOT / "scripts" / "match_cover.py")
match_cover = importlib.util.module_from_spec(spec)
spec.loader.exec_module(match_cover)


def test_cover_is_drawn_at_the_tipster_size(tmp_path):
    out = tmp_path / "c.webp"
    match_cover.draw_cover(["New Zealand Women", "Bangladesh Women"], "ODI", out)
    assert Image.open(out).size == (1672, 941)


def test_every_story_cover_exists():
    import re

    for md in (ROOT / "site/content/blog").glob("*.md"):
        head = md.read_text(encoding="utf-8").split("\n---", 1)[0]
        if "coverText:" in head:
            cover = re.search(r'^cover: "(.+?)"', head, re.M).group(1)
            assert (ROOT / "site/public" / cover.lstrip("/")).exists(), md.name
