"""The one-off correction of fall-of-wicket grades: hand-computed verdicts, what is held, and that nothing undoes it."""
import importlib.util
import json
import zipfile
from datetime import datetime, timezone
from pathlib import Path

import pytest

from value_bets import inplay_archive as ia

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("regrade_fow", ROOT / "scripts" / "regrade_fow.py")
regrade_fow = importlib.util.module_from_spec(spec)
spec.loader.exec_module(regrade_fow)

SCHEDULE = [{"start_utc": "2026-12-05T04:00Z", "team_a": "Northland", "team_b": "Southland", "format": "T20", "gender": "male"}]
MATCH = {"match_id": "m1", "date": "2026-12-05", "team_a": "Northland", "team_b": "Southland", "gender": "male", "result": "win", "players": []}


def card(balls_a, wkts_a, runs_a, fow, balls_b=120, wkts_b=10, runs_b=150):
    """A T20 card (20 overs of 6 balls). Under 96 balls (80%) without ten wickets or a chase done, a match was cut short."""
    return {"fmt": 0, "bpo": 6, "overs": 20, "dls": 0, "res": 0, "winner": "Northland",
            "innings": [{"team": "Northland", "runs": runs_a, "wkts": wkts_a, "balls": balls_a, "fow": fow},
                        {"team": "Southland", "runs": runs_b, "wkts": wkts_b, "balls": balls_b, "fow": []}]}


FULL = card(120, 4, 160, [25, 60, 100, 130])  # Northland 160/4 off all 20 overs
RAIN = card(72, 3, 90, [25, 60, 75], balls_b=30, wkts_b=0, runs_b=40)  # 12 overs and 5 overs: cut short


def bet(n, line, stored, at="2026-12-05T05:00:00Z", book="b1"):
    """A saved fall-of-wicket line with the grade ``stored`` as ``(result, verdict)`` or "void"."""
    record = {"book": book, "kind": "ou", "market": f"Northland Runs at Fall of Wicket {n}", "line": line, "over": 1.8, "under": 1.9,
              "at": at, "opened": {"line": line, "over": 1.8, "under": 1.9, "at": at}}
    record.update({"void": True} if stored == "void" else {"result": stored[0], "verdict": stored[1]})
    return record


def write(tmp_path, lines, moves=None):
    path = tmp_path / "inplay" / "2026-12" / "2026-12-05-northland-v-southland.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    doc = {"id": "2026-12-05-northland-v-southland", "start": "2026-12-05T04:00Z", "a": "Northland", "b": "Southland", "fmt": "T20", "gender": "male", "lines": lines}
    ia._write(path, {**doc, **({"moves": moves} if moves else {})})
    return path


def use(monkeypatch, scorecard, match=MATCH):
    monkeypatch.setattr(regrade_fow, "load_matches", lambda data, docs: ([match] if match else [], {"m1": []}, {"m1": []}))
    monkeypatch.setattr(regrade_fow, "_scorecard", lambda m, balls, base: scorecard)


def grades(path):
    return [("void" if r.get("void") else (r["result"], r["verdict"])) for r in json.loads(path.read_text())["lines"]]


def run(tmp_path, held=frozenset(), write_files=True):
    return regrade_fow.regrade(tmp_path / "inplay", tmp_path / "data", None, write_files, held)


@pytest.mark.parametrize("scorecard, n, line, stored, correct", [
    (FULL, 1, 20.5, (15, "under"), (25, "over")),   # 25 beats 20.5
    (FULL, 1, 40.5, (45, "over"), (25, "under")),   # 25 does not reach 40.5
    (FULL, 1, 25, (15, "under"), (25, "push")),     # a whole-number line met exactly
    (FULL, 5, 150.5, (130, "under"), (160, "over")),  # no fifth wicket in a full innings: the final total counts
    (FULL, 2, 50.5, "void", (60, "over")),          # voided by the earlier reader, but the wicket did fall
    (RAIN, 1, 20.5, (15, "under"), (25, "over")),   # rain: a wicket that had fallen still stands
    (RAIN, 5, 95.5, (90, "under"), "void"),         # rain: the fifth wicket never came and the innings was cut short
])
def test_each_settlement_rule(tmp_path, monkeypatch, scorecard, n, line, stored, correct):
    path = write(tmp_path, [bet(n, line, stored)])
    use(monkeypatch, scorecard)
    got = run(tmp_path)
    assert grades(path) == [correct]
    assert len(got["changes"]) == 1 and got["unverified"] == []


def test_only_the_grade_changes_and_a_second_run_changes_nothing(tmp_path, monkeypatch):
    moved = bet(1, 30.5, (15, "under"))
    moved["opened"] = {"line": 20.5, "over": 1.8, "under": 1.9, "at": "2026-12-05T04:30:00Z", "result": 15, "verdict": "under"}
    ungraded = {"book": "b2", "kind": "ou", "market": "Northland Runs at Fall of Wicket 2", "line": 55.5, "at": "2026-12-05T05:00:00Z"}
    moves = {"m": {"kind": "ou", "market": "Northland Runs at Fall of Wicket 1", "points": [{"at": "2026-12-05T04:30:00Z", "line": 24.5, "score": "4/0 (1)", "result": 15, "verdict": "under"}]}}
    path = write(tmp_path, [moved, ungraded], moves)
    before = json.loads(path.read_text())
    use(monkeypatch, FULL)
    assert len(run(tmp_path)["changes"]) == 3  # the latest number, the opening number and the point of the move
    after = json.loads(path.read_text())
    record = after["lines"][0]
    assert (record["result"], record["verdict"], record["opened"]["verdict"], after["moves"]["m"]["points"][0]["verdict"]) == (25, "under", "over", "over")
    assert after["lines"][1] == before["lines"][1]  # an ungraded number is left for the hourly job
    strip = lambda d: json.loads(json.dumps(d), object_hook=lambda o: {k: v for k, v in o.items() if k not in ("result", "verdict", "void")})  # noqa: E731
    assert strip(after) == strip(before)
    written = path.read_bytes()
    assert run(tmp_path)["changes"] == [] and path.read_bytes() == written


def test_what_cannot_be_confirmed_is_left_and_flagged(tmp_path, monkeypatch):
    path = write(tmp_path, [bet(1, 20.5, (15, "under"))])
    use(monkeypatch, FULL, match=None)
    written = path.read_bytes()
    got = run(tmp_path)
    assert path.read_bytes() == written and got["changes"] == []
    assert [(x["why"], x["stored"]) for x in got["unverified"]] == [("no finished match found", (15, "under"))]


def test_a_match_from_before_the_cut_off_is_left_as_saved(tmp_path, monkeypatch):
    path = write(tmp_path, [bet(1, 20.5, (15, "under"))])  # the file starts on 5 December
    use(monkeypatch, FULL)
    args = ["--root", str(tmp_path / "inplay"), "--data", str(tmp_path / "data"), "--flags", str(tmp_path / "flags.json"), "--write"]
    saved = path.read_bytes()
    assert regrade_fow.main(args) == 0 and path.read_bytes() == saved  # default: from 20 December
    assert regrade_fow.main([*args, "--since", "2026-12-01T00:00Z"]) == 0
    assert grades(path) == [(25, "over")]


def test_a_held_row_is_never_changed_and_stays_flagged(tmp_path, monkeypatch):
    path = write(tmp_path, [bet(1, 20.5, (15, "under"))])
    flags = tmp_path / "flags.json"
    held = {"file": "2026-12/2026-12-05-northland-v-southland.json", "line_key": ia.line_key(bet(1, 20.5, (15, "under"))), "number": "latest", "held": True}
    flags.write_text(json.dumps({"unverified": [held]}))
    use(monkeypatch, FULL)
    args = ["--root", str(tmp_path / "inplay"), "--data", str(tmp_path / "data"), "--flags", str(flags), "--write", "--since", "2026-12-01T00:00Z"]
    written = path.read_bytes()
    assert regrade_fow.main(args) == 0 and regrade_fow.main(args) == 0
    assert path.read_bytes() == written
    [row] = json.loads(flags.read_text())["unverified"]
    assert row["held"] is True and row["now"] == [25, "over"]  # the figure is shown, and not applied
    first = flags.read_bytes()
    regrade_fow.main(args)
    assert flags.read_bytes() == first


def test_later_writers_do_not_undo_a_corrected_grade(tmp_path, monkeypatch):
    path = write(tmp_path, [bet(1, 20.5, (15, "under")), bet(5, 95.5, (90, "under"), book="b2")])
    use(monkeypatch, RAIN)
    run(tmp_path)
    assert grades(path) == [(25, "over"), "void"]
    root = tmp_path / "inplay"
    # the next snapshot quotes the same markets at new lines and prices
    fresh = [{k: v for k, v in bet(n, line, "void", book=book).items() if k not in ("void", "at", "opened")} for n, line, book in ((1, 60.5, "b1"), (5, 120.5, "b2"))]
    assert ia.save(root, {"asOf": "2026-12-05T09:00:00Z", "matches": [{"home": "Northland", "away": "Southland", "kickoff": "2026-12-05T04:10:00Z", "lines": fresh}]}, SCHEDULE) == []
    # the minute job's history adds a point; it may be graded, the corrected records may not move
    t = int(datetime(2026, 12, 5, 4, 20, tzinfo=timezone.utc).timestamp())
    market = {"kind": "ou", "market": "Northland Runs at Fall of Wicket 1", "points": [[t, 22.5, 1.9, 1.85, None, "b1"]]}
    ia.file_moves(root, [{"kickoff": "2026-12-05T04:10:00Z", "updated_at": "2026-12-05T04:21:00Z", "body": {"home": "Northland", "away": "Southland", "markets": {"m": market}}}], SCHEDULE)

    class Empty:
        def __init__(self, root):
            pass

        def read(self, kind, month):
            return []

    # the hourly grader, handed a card that says something else
    monkeypatch.setattr(ia, "Store", Empty)
    monkeypatch.setattr(ia, "pending_provisional", lambda store: [MATCH])
    monkeypatch.setattr(ia, "_scorecard", lambda m, balls, base: card(120, 5, 160, [1, 2, 3, 4, 5]))
    assert ia.grade(root, tmp_path, None, datetime(2026, 12, 6, tzinfo=timezone.utc)) == 1  # only the new point
    assert ia.repair(root) == 0
    assert grades(path) == [(25, "over"), "void"]


def test_an_official_record_and_its_scrape_a_day_apart_are_one_match(tmp_path):
    scores = [{"score": f"{runs}/1"} for runs in range(30, 45)]
    doc = {"moves": {"m": {"points": [{"score": row["score"]} for row in scores]}}}
    official, scraped = {"match_id": "900", "date": "2026-12-08"}, {"match_id": "s1", "date": "2026-12-09"}
    archive = tmp_path / "base.zip"
    innings = {"innings": [{"overs": [{"deliveries": [{"runs": {"total": 30 if not i else 1}, **({"wickets": [{"kind": "bowled"}]} if not i else {})} for i in range(15)]}]}]}
    with zipfile.ZipFile(archive, "w") as z:
        z.writestr("900.json", json.dumps(innings))
    with zipfile.ZipFile(archive) as base:
        assert regrade_fow.the_match(doc, [scraped, official], {"s1": scores, "900": []}, base) == official
        assert regrade_fow.the_match(doc, [scraped, {**official, "date": "2026-12-11"}], {"s1": scores, "900": []}, base) is None  # two meetings
