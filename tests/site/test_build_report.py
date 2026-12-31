import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location("build_report", Path(__file__).resolve().parents[2] / "scripts" / "build_report.py")
R = importlib.util.module_from_spec(spec)
spec.loader.exec_module(R)


def test_a_folder_is_one_row_and_small_top_level_files_are_summed(tmp_path):
    (tmp_path / "p").mkdir()
    (tmp_path / "p" / "00.json").write_text("x" * 3000)
    (tmp_path / "p" / "01.json").write_text("x" * 1000)
    for i in range(R.LISTED + 2):
        (tmp_path / f"f{i:02d}.json").write_text("y" * (100 + i))
    rows = {name: (n, raw) for name, n, raw, _gz, _big in R.measure(tmp_path)}
    assert rows["p/"] == (2, 4000)
    text = R.report(tmp_path)
    assert "| p/ | 2 |" in text and "| 2 smaller files | 2 |" in text
    assert "| **all** | **12** |" in text
