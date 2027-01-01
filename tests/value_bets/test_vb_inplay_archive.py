"""Saved in-play lines: they only grow, and are graded from the scorecard with hand-computed numbers."""
import json
from datetime import datetime, timezone

import pytest

from value_bets import inplay_archive as ia
from value_bets.tips_settle import _fancy_value

SCHEDULE = [{"start_utc": "2026-12-05T04:00Z", "team_a": "Northland", "team_b": "Southland", "format": "T20", "gender": "male"}]


def snapshot(lines, at="2026-12-05T05:00:00Z"):
    return {"asOf": at, "matches": [{"home": "Northland", "away": "Southland", "kickoff": "2026-12-05T04:10:00Z", "league": "Cup", "lines": lines}]}


def over_line(line=6.5, over=1.8, under=1.9, **extra):
    return {"book": "b1", "kind": "market", "market": "Northland Runs in Over 2", "line": line, "over": over, "under": under, **extra}


def test_rows_requests_gzip_and_decodes_the_snapshot(monkeypatch):
    import gzip
    import urllib.request
    monkeypatch.setenv("SUPABASE_URL", "https://example.invalid")
    monkeypatch.setenv("SUPABASE_SERVICE_KEY", "sb_secret_test")
    seen = {}
    class Resp:
        headers = {"Content-Encoding": "gzip"}
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def read(self): return gzip.compress(b'[{"ok":1}]')
    def fake(req, timeout=30):
        seen["ae"] = req.get_header("Accept-encoding")
        return Resp()
    monkeypatch.setattr(urllib.request, "urlopen", fake)
    assert ia._rows("inplay_lines?select=body&id=eq.1") == [{"ok": 1}]
    assert seen["ae"] == "gzip"


def test_markets_are_read_by_name():
    parse = ia.parse_market
    assert parse(over_line())["stat"] == "over_runs" and parse(over_line())["n"] == 2
    assert parse({"kind": "pick", "market": "3rd Over, Northland - Total Runs Odd/Even"})["stat"] == "over_odd_even"
    assert parse({"kind": "market", "market": "Northland Runs at Fall of 2nd Wicket"})["stat"] == "fow"
    assert parse({"kind": "market", "market": "Northland 6 Overs Runs"})["stat"] == "session"
    assert parse({"kind": "pick", "market": "Northland 1st Wicket Dismissal Method"}) is None
    assert parse({"kind": "ou", "market": "Northland Over 3 Delivery 2 Runs"}) is None
    for market, stat, n, inn in (("Northland Runs In Over 36 1st innings", "over_runs", 36, 1), ("Northland Runs At Fall Of Wicket 3 2nd innings", "fow", 3, 2),
                                 ("Northland Overs 0-20 Runs 2nd innings", "session", 20, 2), ("Northland First 10 Overs Runs", "session", 10, 0),
                                 ("1st Innings, Northland Total Runs", "innings", 0, 1), ("Northland Runs In Over 2 odd or even", "over_odd_even", 2, 0)):
        got = parse({"kind": "ou", "market": market})
        assert (got["stat"], got["team"], got["n"], got["inn"]) == (stat, "Northland", n, inn), market
    assert ia.line_key(over_line()) != ia.line_key(over_line(under=None)) != ia.line_key(over_line(over=None))


def test_records_only_grow_and_keep_the_first_quote(tmp_path):
    assert ia.save(tmp_path, snapshot([over_line()]), SCHEDULE)
    [path] = tmp_path.glob("2026-12/*.json")
    assert ia.save(tmp_path, snapshot([over_line()], "2026-12-05T06:00:00Z"), SCHEDULE) == []  # unchanged: no rewrite
    ia.save(tmp_path, snapshot([over_line(7.5, 2.1, 1.65)], "2026-12-05T07:00:00Z"), SCHEDULE)
    ia.save(tmp_path, snapshot([{"book": "b1", "kind": "player_runs", "player": "A Bat", "market": "A Bat Total Runs", "line": 20.5, "over": 1.8}], "2026-12-05T08:00:00Z"), SCHEDULE)
    doc = json.loads(path.read_text())
    assert len(doc["lines"]) == 2  # the market that left the snapshot stays
    kept = next(x for x in doc["lines"] if x["kind"] == "market")
    assert (kept["line"], kept["opened"]["line"], kept["opened"]["at"]) == (7.5, 6.5, "2026-12-05T05:00:00Z")


def test_other_names_of_a_match_share_its_file(tmp_path):
    other = snapshot([over_line()])
    other["matches"][0] |= {"home": "Northland", "away": "DP World Southland Strikers"}
    assert ia.save(tmp_path, other, SCHEDULE) == ia.save(tmp_path / "plain", snapshot([over_line()]), SCHEDULE)  # the scheduled match
    unlisted = {"home": "Eastton", "away": "Westby", "kickoff": "2026-12-05T04:10:00Z", "lines": [over_line()]}
    [first] = ia.save(tmp_path, {"asOf": "2026-12-05T05:00:00Z", "matches": [unlisted]}, [])
    again = {**unlisted, "away": "Westby Wanderers", "lines": [over_line(7.5)]}
    assert ia.save(tmp_path, {"asOf": "2026-12-05T06:00:00Z", "matches": [again]}, []) == [first]


def test_session_over_fall_and_odd_even_values():
    match = {"team_a": "Northland", "team_b": "Southland", "result": "win",
             "players": [{"player": "A Bat", "runs": "31", "balls": "20"}, {"player": "B Sat", "runs": "", "balls": "0"}]}
    card = {"fmt": 0, "bpo": 6, "overs": 20, "dls": 0, "res": 0, "winner": "Southland", "innings": [{"team": "Northland", "runs": 40, "wkts": 10, "balls": 18, "ov": [4, 15, 40], "fow": [9, 30]},
                                                               {"team": "Southland", "runs": 41, "wkts": 0, "balls": 12}]}

    def value(market, line=None, kind="market", player=None):
        spec = ia.parse_market({"kind": kind, "market": market, "player": player})
        return ia.value_of(spec, match, card, line, False)

    assert value("Northland Runs in Over 2") == (11, False)  # 15 - 4
    assert value("Northland Runs in Over 4") == (None, False)  # never completed
    assert value("2nd Over, Northland - Total Runs Odd/Even", kind="pick") == (11, False)
    assert value("Northland Runs at Fall of 2nd Wicket") == (30, False)
    assert value("Northland 3 Overs Runs") == (40, False)
    assert value("x", kind="player_runs", player="A Bat") == (31, False)
    assert value("x", kind="player_runs", player="B Sat") == (None, True)  # named, never batted
    assert value("x", kind="player_runs", player="C Who") == (None, False)


@pytest.mark.parametrize("balls, stands", [(96, True), (95, False)])
def test_a_cut_innings_counts_at_exactly_80_percent_though_a_tip_on_it_would_not(balls, stands):
    """Saved lines keep the exchange rule (PROJECT_GUIDE section 1): 16 of 20 overs, 96 balls, is 80% and counts; 95 balls voids.
    Northland are 120/4 when cut, so the sixth wicket never fell and its line settles on the 120 if the innings counts."""
    card = {"fmt": 0, "bpo": 6, "overs": 20, "dls": 0, "res": 0, "winner": "Southland",
            "innings": [{"team": "Northland", "runs": 120, "wkts": 4, "balls": balls, "fow": [20, 45, 80, 101]},
                        {"team": "Southland", "runs": 121, "wkts": 3, "balls": 120, "fow": []}]}
    for market, stat in (("1st Innings, Northland Total Runs", "runs"), ("Northland Runs at Fall of 6th Wicket", "fow6")):
        spec = ia.parse_market({"kind": "market", "market": market})
        got = ia.value_of(spec, {"team_a": "Northland", "team_b": "Southland"}, card, 119.5, False)
        assert got == ((120, False) if stands else (None, True)), market
        assert _fancy_value(card, "Northland", stat, 0, 0, False) == (None, True), market  # a tipster's tip needs MORE than 80%


def test_an_over_of_a_short_tape_needs_the_totals_on_both_sides_of_it():
    row = {"team": "Northland", "runs": 31, "wkts": 0, "balls": 30, "ov": [6, 12, 18, 24, 30], "slack": 1, "at": [6, None, None, 25, 31]}
    match = {"team_a": "Northland", "team_b": "Southland", "result": "win", "players": []}

    def over(n, innings):
        card = {"fmt": 0, "bpo": 6, "overs": 20, "dls": 0, "res": 0, "winner": "Southland", "innings": [innings]}
        return ia.value_of(ia.parse_market({"kind": "market", "market": f"Northland Runs in Over {n}"}), match, card, 6.5, False)[0]

    assert [over(n, row) for n in (1, 2, 3, 4, 5)] == [6, None, None, None, 6]
    assert over(1, {k: v for k, v in row.items() if k != "at"}) is None  # no stamps to place the run: no single over is read


def test_verdicts():
    assert ia.verdict_of(over_line(10.5), 11) == {"result": 11, "verdict": "over"}
    assert ia.verdict_of(over_line(11), 11)["verdict"] == "push"
    pick = {"kind": "pick", "outcomes": [{"label": "Odd", "price": 1.9}, {"label": "Even", "price": 1.9}]}
    odd = {**pick, "market": "Northland Runs In Over 2 odd or even"}
    assert ia.verdict_of(odd, 11)["verdict"] == "Odd"
    fifty = {"kind": "pick", "market": "A Bat To Score 50", "outcomes": [{"label": "Yes", "price": 3.0}, {"label": "No", "price": 1.3}]}
    assert ia.verdict_of(fifty, 50)["verdict"] == "Yes" and ia.verdict_of(fifty, 49)["verdict"] == "No"


def test_graded_from_the_data_and_summarised(tmp_path, monkeypatch):
    root = tmp_path / "inplay"
    ia.save(root, snapshot([over_line(10.5, 1.9, 1.85)]), SCHEDULE)
    match = {"match_id": "m1", "date": "2026-12-05", "team_a": "Northland", "team_b": "Southland", "gender": "male", "result": "win", "players": []}

    class Empty:
        def __init__(self, root):
            pass

        def read(self, kind, month):
            return []

    monkeypatch.setattr(ia, "Store", Empty)
    monkeypatch.setattr(ia, "pending_provisional", lambda store: [match])
    monkeypatch.setattr(ia, "_scorecard", lambda m, balls, base: {"fmt": 0, "bpo": 6, "innings": [{"team": "Northland", "runs": 15, "wkts": 0, "balls": 12, "ov": [4, 15]}]})
    now = datetime(2026, 12, 6, tzinfo=timezone.utc)
    monkeypatch.setattr(ia, "pending_provisional", lambda store: [{**match, "result": ""}])
    assert ia.grade(root, tmp_path, None, now) == 0  # still on
    monkeypatch.setattr(ia, "pending_provisional", lambda store: [match])
    assert ia.grade(root, tmp_path, None, now) == 1
    assert ia.grade(root, tmp_path, None, now) == 0  # graded once
    record = json.loads(next(root.glob("*/*.json")).read_text())["lines"][0]
    assert (record["result"], record["verdict"]) == (11, "over")
    assert ia.save(root, snapshot([over_line(14.5)], "2026-12-05T09:00:00Z"), SCHEDULE) == []  # a graded record never changes
    cells = ia.summarise(root)["over_runs"]
    assert cells["over"]["1.8-2.0"] == {"n": 1, "hit": 1} and cells["under"]["1.8-2.0"] == {"n": 1, "hit": 0}


def test_lines_kept_as_side_totals_that_are_not_are_refiled(tmp_path):
    wrong = {"book": "b1", "kind": "team_runs", "team": "A Bat -", "inn": 1, "line": 24.5, "over": 1.8, "under": 1.9}
    stretch = {**wrong, "team": "Northland Overs 0-10", "line": 37.5}
    path = tmp_path / "2026-12" / "x.json"
    path.parent.mkdir()
    path.write_text(json.dumps({"id": "x", "lines": [
        {**wrong, "at": "2026-12-05T05:00:00Z", "opened": {"line": 24.5, "at": "2026-12-05T05:00:00Z"}},
        {"book": "b1", "kind": "player_runs", "player": "A Bat", "line": 30.5, "over": 1.8, "under": 1.9, "at": "2026-12-05T06:00:00Z", "opened": {"line": 30.5, "at": "2026-12-05T06:00:00Z"}},
        {**stretch, "at": "2026-12-05T05:00:00Z", "opened": {"line": 37.5, "at": "2026-12-05T05:00:00Z"}}]}))
    assert ia.repair(tmp_path) == 1 and ia.repair(tmp_path) == 0
    got = {x["kind"]: x for x in json.loads(path.read_text())["lines"]}
    assert set(got) == {"player_runs", "ou"}  # one record for the batter: the latest quote, the first opening
    assert (got["player_runs"]["player"], got["player_runs"]["line"], got["player_runs"]["opened"]["line"]) == ("A Bat", 30.5, 24.5)
    assert got["ou"]["market"] == "Northland Overs 0-10 Runs 1st innings" and ia.parse_market(got["ou"])["stat"] == "session"
    doc = json.loads(path.read_text())
    doc["moves"] = {"m": {"kind": "team_runs", "team": "A Bat -", "inn": 1, "points": [{"at": "2026-12-05T05:00:00Z", "line": 24.5}]}}
    path.write_text(json.dumps(doc))
    assert ia.repair(tmp_path) == 1
    moved = json.loads(path.read_text())["moves"]["m"]
    assert (moved["kind"], moved["player"], len(moved["points"])) == ("player_runs", "A Bat", 1)
    ia.save(tmp_path / "live", snapshot([wrong]), SCHEDULE)
    [saved] = (tmp_path / "live").glob("2026-12/*.json")
    assert [(x["kind"], x["player"]) for x in json.loads(saved.read_text())["lines"]] == [("player_runs", "A Bat")]


def test_a_moved_line_is_graded_at_its_opening_number_too(tmp_path, monkeypatch):
    root = tmp_path / "inplay"
    ia.save(root, snapshot([over_line(10.5, 1.9, 1.85)]), SCHEDULE)
    ia.save(root, snapshot([over_line(14.5, 1.7, 2.1)], "2026-12-05T05:30:00Z"), SCHEDULE)
    match = {"match_id": "m1", "date": "2026-12-05", "team_a": "Northland", "team_b": "Southland", "gender": "male", "result": "win", "players": []}

    class Empty:
        def __init__(self, root):
            pass

        def read(self, kind, month):
            return []

    monkeypatch.setattr(ia, "Store", Empty)
    monkeypatch.setattr(ia, "pending_provisional", lambda store: [match])
    monkeypatch.setattr(ia, "_scorecard", lambda m, balls, base: {"fmt": 0, "bpo": 6, "innings": [{"team": "Northland", "runs": 15, "wkts": 0, "balls": 12, "ov": [4, 15]}]})
    now = datetime(2026, 12, 6, tzinfo=timezone.utc)
    assert ia.grade(root, tmp_path, None, now) == 2  # 11 runs: under the latest 14.5, over the opening 10.5
    path = next(root.glob("*/*.json"))
    record = json.loads(path.read_text())["lines"][0]
    assert (record["verdict"], record["opened"]["verdict"]) == ("under", "over")
    cells = ia.summarise(root)["over_runs"]
    assert cells["over"]["1.8-2.0"] == {"n": 1, "hit": 1}  # the opening price, judged at the opening number
    # a file graded before this: only the opening number is still to do
    doc = json.loads(path.read_text())
    del doc["lines"][0]["opened"]["verdict"], doc["lines"][0]["opened"]["result"]
    path.write_text(json.dumps(doc))
    assert ia.grade(root, tmp_path, None, now) == 1


def test_a_ladder_is_saved_at_the_line_priced_nearest_evens(tmp_path):
    ia.save(tmp_path, snapshot([over_line(6.5, 1.5, 2.5), over_line(7.5, 1.85, 1.95), over_line(8.5, 2.6, 1.45)]), SCHEDULE)
    [record] = json.loads(next(tmp_path.glob("*/*.json")).read_text())["lines"]
    assert (record["line"], record["opened"]["line"]) == (7.5, 7.5)


def test_every_line_a_market_moved_through_is_filed_and_graded(tmp_path, monkeypatch):
    root = tmp_path / "inplay"
    ia.save(root, snapshot([over_line(14.5, 1.9, 1.85)]), SCHEDULE)
    t = int(datetime(2026, 12, 5, 4, 20, tzinfo=timezone.utc).timestamp())
    market = {"kind": "ou", "market": "Northland Runs in Over 2", "points": [[t, 10.5, 1.9, 1.85, "4/0 (1)", "b1"], [t + 60, 14.5, 1.7, 2.1, None, "b1"]]}
    trails = [{"kickoff": "2026-12-05T04:10:00Z", "updated_at": "2026-12-05T04:21:00Z", "body": {"home": "Northland", "away": "Southland", "markets": {"m": market}}}]
    assert ia.file_moves(root, trails, SCHEDULE) == 2
    assert ia.file_moves(root, trails, SCHEDULE) == 0  # only added once
    match = {"match_id": "m1", "date": "2026-12-05", "team_a": "Northland", "team_b": "Southland", "gender": "male", "result": "win", "players": []}

    class Empty:
        def __init__(self, root):
            pass

        def read(self, kind, month):
            return []

    monkeypatch.setattr(ia, "Store", Empty)
    monkeypatch.setattr(ia, "pending_provisional", lambda store: [match])
    monkeypatch.setattr(ia, "_scorecard", lambda m, balls, base: {"fmt": 0, "bpo": 6, "innings": [{"team": "Northland", "runs": 15, "wkts": 0, "balls": 12, "ov": [4, 15]}]})
    assert ia.grade(root, tmp_path, None, datetime(2026, 12, 6, tzinfo=timezone.utc)) == 3  # the saved record and both lines
    points = json.loads(next(root.glob("*/*.json")).read_text())["moves"]["m"]["points"]
    assert [(p["line"], p.get("score"), p["verdict"]) for p in points] == [(10.5, "4/0 (1)", "over"), (14.5, None, "under")]
    cells = ia.summarise(root)["over_runs"]  # one market, counted once, at the line it opened at
    assert cells["over"] == {"1.8-2.0": {"n": 1, "hit": 1}}


# Which meeting: over 2 was 15 - 4 = 11 in the game of the 5th and 9 - 3 = 6 in the game of the 6th, against a line of 10.5.
def meeting(mid, date):
    return {"match_id": mid, "date": date, "team_a": "Northland", "team_b": "Southland", "gender": "male", "result": "win", "players": []}


FIFTH, SIXTH = meeting("m1", "2026-12-05"), meeting("m2", "2026-12-06")
CARDS = {m: {"fmt": 0, "bpo": 6, "innings": [{"team": "Northland", "runs": ov[-1], "wkts": 0, "balls": 12, "ov": ov}]} for m, ov in (("m1", [4, 15]), ("m2", [3, 9]))}
OWN = [f"{runs}/{wkts}" for runs, wkts in ((30, 0), (34, 0), (38, 1), (41, 1), (47, 2), (52, 2), (55, 3), (60, 3), (66, 4), (70, 4))]
OTHER = [f"{runs}/{wkts}" for runs, wkts in ((31, 1), (35, 1), (39, 2), (44, 2), (49, 3), (53, 3), (58, 4), (61, 5), (67, 5), (72, 6))]


def balls(mid, scores):
    return [{"match_id": mid, "score": s} for s in scores]


def in_data(monkeypatch, matches, deliveries=()):
    class Data:
        def __init__(self, root):
            pass

        def read(self, kind, month):
            return list(deliveries) if (kind, month) == ("balls", "2026-12") else []

    monkeypatch.setattr(ia, "Store", Data)
    monkeypatch.setattr(ia, "pending_provisional", lambda store: list(matches))
    monkeypatch.setattr(ia, "_scorecard", lambda m, rows, base: CARDS[m["match_id"]])


def saved_file(root, start, scores=()):
    """A file of one over line; with ``scores``, also a point per score, as the minute job's history gives them."""
    doc = {"id": f"{start[:10]}-northland-v-southland", "start": start, "a": "Northland", "b": "Southland", "fmt": "T20", "gender": "male",
           "lines": [{**over_line(10.5), "at": start, "opened": {"line": 10.5, "at": start}}]}
    if scores:
        doc["moves"] = {"m": {"kind": "ou", "market": "Northland Runs in Over 2", "points": [{"at": start, "line": 10.5, "score": s} for s in scores]}}
    path = root / start[:7] / f"{doc['id']}.json"
    ia._write(path, doc)
    return path


def graded(root, schedule=()):
    return ia.grade(root, root, None, datetime(2026, 12, 10, tzinfo=timezone.utc), list(schedule))


def verdict(path):
    record = json.loads(path.read_text())["lines"][0]
    return record.get("result"), record.get("verdict")


def test_only_the_earlier_meeting_in_the_data_grades_nothing(tmp_path, monkeypatch):
    path = saved_file(tmp_path, "2026-12-06T06:30Z")
    in_data(monkeypatch, [FIFTH])  # the file's own game is not in yet: the 5th's 11 runs would have read "over"
    assert graded(tmp_path) == 0 and verdict(path) == (None, None)
    in_data(monkeypatch, [SIXTH])
    assert graded(tmp_path) == 1 and verdict(path) == (6, "under")


def test_the_saved_scores_say_which_meeting(tmp_path, monkeypatch):
    # an evening start: the 5th's game could carry the date by the calendar, so only the scores tell them apart
    path = saved_file(tmp_path, "2026-12-05T23:30Z", OWN)
    in_data(monkeypatch, [FIFTH], balls("m1", OTHER))
    assert graded(tmp_path) == 0 and verdict(path) == (None, None)
    in_data(monkeypatch, [FIFTH, SIXTH], balls("m1", OTHER) + balls("m2", OWN))  # both in: the one the scores run through
    assert graded(tmp_path) == 11 and verdict(path) == (6, "under")


def test_scores_fit_at_four_in_five_and_not_below(tmp_path, monkeypatch):
    path = saved_file(tmp_path, "2026-12-06T06:30Z", OWN)
    in_data(monkeypatch, [SIXTH], balls("m2", OWN[:7] + OTHER[7:]))
    assert graded(tmp_path) == 0
    in_data(monkeypatch, [SIXTH], balls("m2", OWN[:8] + OTHER[8:]))
    assert graded(tmp_path) == 11 and verdict(path) == (6, "under")


def test_the_meeting_before_dated_as_the_start_is_not_taken(tmp_path, monkeypatch):
    # a 23:30 UTC start is the 7th in the Pacific and the 6th in the Caribbean, and the meeting of the night before is dated the 6th in the first
    before = {"start_utc": "2026-12-05T23:30Z", "team_a": "Northland", "team_b": "Southland", "gender": "male"}
    path = saved_file(tmp_path, "2026-12-06T23:30Z")
    in_data(monkeypatch, [SIXTH])
    assert graded(tmp_path, [before]) == 0  # the schedule knows of it
    earlier = saved_file(tmp_path, "2026-12-05T23:30Z")
    assert graded(tmp_path) == 0 and verdict(path) == (None, None)  # so does the file saved for it
    earlier.unlink()
    assert graded(tmp_path) == 1 and verdict(path) == (6, "under")  # no other meeting known


def test_two_meetings_on_one_day_share_a_file_and_are_left(tmp_path, monkeypatch):
    schedule = [{"start_utc": at, "team_a": "Northland", "team_b": "Southland", "gender": "male"} for at in ("2026-12-06T01:30Z", "2026-12-06T06:00Z")]
    saved_file(tmp_path, "2026-12-06T01:30Z", OWN)
    in_data(monkeypatch, [SIXTH], balls("m2", OWN))  # the first game is in while the second is on
    assert graded(tmp_path, schedule) == 0
    assert graded(tmp_path, schedule[:1]) == 11


def test_an_evening_in_the_americas_waits_for_the_scores(tmp_path, monkeypatch):
    path = saved_file(tmp_path, "2026-12-06T00:30Z")
    in_data(monkeypatch, [FIFTH])  # dated the day before, as the sides' meeting of the day before would be
    assert graded(tmp_path) == 0 and verdict(path) == (None, None)
    saved_file(tmp_path, "2026-12-06T00:30Z", OWN)
    in_data(monkeypatch, [FIFTH], balls("m1", OWN))
    assert graded(tmp_path) == 11 and verdict(path) == (11, "over")


def test_the_official_balls_are_read_for_the_score_check(tmp_path):
    import zipfile
    four, out, single, hurt = ({"runs": {"total": 4}}, {"runs": {"total": 0}, "wickets": [{"kind": "bowled"}]}, {"runs": {"total": 1}},
                               {"runs": {"total": 0}, "wickets": [{"kind": "retired hurt"}]})
    with zipfile.ZipFile(tmp_path / "base.zip", "w") as z:
        z.writestr("m1.json", json.dumps({"innings": [{"overs": [{"deliveries": [four, out, single, hurt]}]}]}))
    with zipfile.ZipFile(tmp_path / "base.zip") as z:
        assert ia._passed("m1", balls("m1", OTHER), z) == {(4, 0), (4, 1), (5, 1)}
        assert ia._passed("m2", balls("m2", ["30/0 (5)"]), z) == {(30, 0)}  # not in the archive: the scraped balls
