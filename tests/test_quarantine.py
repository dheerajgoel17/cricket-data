"""One bad or unfamiliar record never stops the rest, is never deleted, and many at once still fail the run."""
import json
from datetime import date

import pytest
from conftest import make_match

from cricket_data import quarantine, verify_players
from cricket_data.backfill import _history_counts
from cricket_data.cricsheet import parse_match
from cricket_data.models import MatchRecord, PlayerPerf
from cricket_data.provisional import load_provisional, read_docs, reconcile, write_provisional
from cricket_data.registry import link_players, pending_provisional
from cricket_data.sources import InboxSource
from cricket_data.store import Store


@pytest.fixture(autouse=True)
def fresh_quarantine():
    quarantine.reset()
    yield
    quarantine.reset()


def save(store, team_a="Australia", day="2026-09-30", player="M Renshaw"):
    rec = MatchRecord(match_id="", date=day, team_a=team_a, team_b="South Africa", source="test",
                      players=[PlayerPerf(match_id="", date=day, player=player, team=team_a, runs=30)])
    return write_provisional(store, rec)


def readers(store):
    """Every job that walks the saved matches."""
    return {
        "load": len(load_provisional(store)),
        "pending": len(pending_provisional(store)),
        "link": link_players(store)["files"],
        "history": sum(n for (side, _, fmt), n in _history_counts(store).items() if "africa" in side and fmt == ""),
        "reconcile": reconcile(store, today=date(2026, 10, 1))["pending"],
    }


def test_metadata_any_job_adds_never_breaks_a_reader(tmp_path):
    store = Store(tmp_path)
    path = save(store)
    doc = json.loads(path.read_text())
    doc.update(checked="2026-10-01", some_future_flag={"by": "a new job"})
    doc["players"][0].update(split_from="old-id", another_new_key=1, points="30")
    path.write_text(json.dumps(doc))
    assert readers(store) == {"load": 1, "pending": 1, "link": 1, "history": 1, "reconcile": 1}
    assert not quarantine.items()
    assert json.loads(path.read_text())["some_future_flag"] == {"by": "a new job"}


BROKEN = {
    "cut-off.json": '{"match_id": "x", "date": "2026-09-',
    "a-list.json": "[1, 2]",
    "players-not-objects.json": json.dumps({"match_id": "o", "date": "2026-09-30", "team_a": "A", "team_b": "B", "players": [1]}),
    "bad-date.json": json.dumps({"match_id": "d", "date": "30/09/2026", "team_a": "A", "team_b": "B"}),
    "bad-number.json": json.dumps({"match_id": "r", "date": "2026-09-30", "team_a": "A", "team_b": "B",
                                   "players": [{"match_id": "r", "date": "2026-09-30", "player": "P", "runs": "lots"}]}),
    "no-player-name.json": json.dumps({"match_id": "p", "date": "2026-09-30", "team_a": "A", "team_b": "B", "players": [{"runs": 1}]}),
}


@pytest.mark.parametrize("name", sorted(BROKEN))
def test_a_broken_file_is_set_aside_and_left_as_it_was(tmp_path, name, capsys):
    store = Store(tmp_path)
    save(store)
    bad = tmp_path / "provisional" / name
    bad.write_text(BROKEN[name])
    assert readers(store) == {"load": 1, "pending": 1, "link": 1, "history": 1, "reconcile": 1}
    assert bad.read_text() == BROKEN[name]
    assert list(quarantine.items()) == [("provisional", name)]
    assert capsys.readouterr().out.count("::warning title=Quarantined record (provisional)::" + name) == 1  # once, however many readers


@pytest.mark.parametrize("doc", [{"match_id": "n", "date": "2026-09-30", "team_a": "A"}, {"date": "2026-09-30", "team_a": "A", "team_b": "B"}])
def test_an_incomplete_match_is_left_out_of_the_records_and_crashes_no_reader(tmp_path, doc):
    store = Store(tmp_path)
    save(store)
    (tmp_path / "provisional" / "partial.json").write_text(json.dumps(doc))
    got = readers(store)
    assert (got["load"], got["pending"], got["history"]) == (1, 1, 1)
    assert list(quarantine.items()) == [("provisional", "partial.json")]


def test_many_broken_files_fail_the_run(tmp_path):
    store = Store(tmp_path)
    save(store)
    for i in range(quarantine.MAX_BAD + 1):
        (tmp_path / "provisional" / f"bad-{i}.json").write_text("{")
    with pytest.raises(quarantine.SystemicFault, match="6 of 7"):
        read_docs(store)


def test_the_daily_scorecard_check_output_loads_again(tmp_path, monkeypatch):
    """The failure of 7-12 December 2026: one job added a key and the next job's loader died on it."""
    store = Store(tmp_path)
    write_provisional(store, MatchRecord(match_id="crex-a-vs-b-1", date="2026-09-30", team_a="A", team_b="B",
                                         players=[PlayerPerf(match_id="", date="2026-09-30", player="P", team="A", runs=3)]))
    monkeypatch.setattr(verify_players, "parse_scorecard", lambda page: object())
    monkeypatch.setattr(verify_players, "player_rows", lambda *a: [])
    monkeypatch.setattr(verify_players, "check", lambda doc, rows: [])
    assert verify_players.run(store, 5, lambda match: "", today="2026-10-01", link=False)["checked"] == 1
    assert read_docs(store)[0][1]["checked"] == "2026-10-01"
    assert len(load_provisional(store)) == 1
    assert reconcile(store, today=date(2026, 10, 2))["pending"] == 1


def test_a_quarantined_file_is_never_reconciled_away(tmp_path):
    store = Store(tmp_path)
    path = save(store)
    doc = json.loads(path.read_text())
    doc["players"][0]["runs"] = "lots"
    path.write_text(json.dumps(doc))
    store.upsert([parse_match("77", make_match())])  # Base has the match: a readable copy would be deleted
    assert reconcile(store, today=date(2026, 10, 2))["landed"] == 0
    assert path.exists()


def test_one_bad_inbox_file_does_not_stop_the_others(tmp_path):
    good = {"date": "2026-09-30", "team_a": "A", "team_b": "B", "players": [{"player": "P", "runs": 5}]}
    (tmp_path / "good.json").write_text(json.dumps(good))
    (tmp_path / "typo.json").write_text(json.dumps({**good, "teem_a": "A"}))
    (tmp_path / "undated.json").write_text(json.dumps({"team_a": "A"}))
    inbox = InboxSource(tmp_path)
    assert [r.team_a for r in inbox.fetch(date(2026, 9, 1))] == ["A"]
    assert inbox.cleanup(lambda rec: True) == 1
    assert sorted(p.name for p in tmp_path.glob("*.json")) == ["typo.json", "undated.json"]


def test_reason_is_one_line_and_names_no_host(capsys):
    quarantine.add("odds", "offer 1", ValueError("bad reply from https://private.example/path?key=abc\nsecond line"))
    out = capsys.readouterr().out
    assert "private.example" not in out and "<url>" in out and out.count("\n") == 1
