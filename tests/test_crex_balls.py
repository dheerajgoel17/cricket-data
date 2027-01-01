import base64
import gzip
import json
import random
from datetime import datetime
from types import SimpleNamespace

import pytest
from crex_fixture import FIXTURE, card

from cricket_data import crex_balls, crex_scorecard
from cricket_data.crex_balls import collect, decode, dismissal_kind, parse_balls, reconcile, totals
from cricket_data.store import Store


@pytest.mark.parametrize("code,expected", [
    ("0", (0, "", 0, True, False)),
    ("4", (4, "", 0, True, False)),
    ("6", (6, "", 0, True, False)),
    ("W", (0, "", 0, True, True)),
    ("1W", (1, "", 0, True, True)),  # run-out after one run
    ("WD", (0, "wd", 1, False, False)),
    ("2wd", (0, "wd", 3, False, False)),  # two runs on top of the wide's own one
    ("1lb", (0, "lb", 1, True, False)),
    ("4b", (0, "b", 4, True, False)),
    ("2nb", (2, "nb", 1, False, False)),  # two off the bat plus the no-ball
    ("nb", (0, "nb", 1, False, False)),
    ("???", (0, "", 0, True, False)),
])
def test_decode(code, expected):
    assert decode(code) == expected


@pytest.mark.parametrize("desc,kind", [
    ("c D Kulkarni b R Dhawan", "caught"),
    ("b R Dhawan", "bowled"),
    ("lbw b R Reifer", "lbw"),
    ("st K Keeper b S Spinner", "stumped"),
    ("run out (Harbhajan)", "run out"),
    ("c &amp; b M Miller", "caught and bowled"),
    ("hit wicket b Y", "hit wicket"),
    ("", ""),
])
def test_dismissal_kind(desc, kind):
    assert dismissal_kind(desc) == kind


def test_fixture_match_reconciles_with_the_scorecard():
    balls = parse_balls(FIXTURE["events"], "13W5", card())
    assert len(balls) == 215  # 211 legal-or-not deliveries across both innings
    t = totals(balls)
    assert (t[1]["runs"], t[1]["wkts"], t[1]["legal"]) == (110, 8, 120)
    assert (t[2]["runs"], t[2]["wkts"]) == (111, 4)
    issues = reconcile(balls, card())
    assert [i for i in issues if crex_balls.is_hard(i)] == []
    assert all(i.startswith("bowl:") for i in issues)  # Source A's own card is a ball out on one over


def test_extras_and_wickets_are_decoded():
    balls = parse_balls(FIXTURE["events"], "13W5", card())
    assert sum(b.extra_type == "wd" for b in balls) == 5
    assert sum(b.extra_type == "lb" for b in balls) == 4
    nb = next(b for b in balls if b.extra_type == "nb")
    assert (nb.bat_runs, nb.extra_runs, nb.total, nb.legal) == (2, 1, 3, 0)
    kinds = [b.dismissal for b in balls if b.wicket]
    assert len(kinds) == 12 and set(kinds) == {"caught", "bowled", "lbw", "run out"}
    assert all(b.dismissed for b in balls if b.wicket)


def test_non_striker_is_known_on_every_ball_with_the_scorecard():
    balls = parse_balls(FIXTURE["events"], "13W5", card())
    assert all(b.non_striker and b.non_striker != b.striker for b in balls)
    first = balls[0]
    assert (first.striker, first.non_striker) == tuple(b.pid for b in card().innings[0].batters[:2])


def test_over_and_ball_counters():
    balls = [b for b in parse_balls(FIXTURE["events"], "13W5", card()) if b.innings == 1]
    assert (balls[0].over, balls[0].ball) == (0, 1)
    assert max(b.ball for b in balls) == 6
    assert sum(b.legal for b in balls if b.over == 19) == 6 or max(b.over for b in balls) < 20


def test_order_and_duplicates_do_not_matter():
    events = list(FIXTURE["events"])
    random.Random(1).shuffle(events)
    again = parse_balls(events + events[:40], "13W5", card())
    assert [b.row() for b in again] == [b.row() for b in parse_balls(FIXTURE["events"], "13W5", card())]


def test_a_corrected_ball_replaces_the_original():
    events = [dict(e) for e in FIXTURE["events"]]
    orig = next(e for e in events if e["type"] == "b" and e["inning"] == 0 and e["b"] == "0")
    fixed = dict(orig, id=orig["id"] + 5, b="4")  # the scorer re-entered the same delivery
    balls = parse_balls(events + [fixed], "13W5", card())
    assert len(balls) == 215
    assert sum(b.bat_runs for b in balls if b.innings == 1) == totals(parse_balls(events, "13W5", card()))[1]["runs"] - sum(
        b.extra_runs for b in balls if b.innings == 1) + 4


def test_reconcile_catches_a_wrong_parse():
    balls = parse_balls(FIXTURE["events"], "13W5", card())
    victim = next(b for b in balls if b.innings == 2 and b.bat_runs == 1)
    victim.bat_runs = 0
    hard = [i for i in reconcile(balls, card()) if crex_balls.is_hard(i)]
    assert hard and hard[0].startswith("bat:")


def test_reconcile_catches_missing_innings():
    balls = [b for b in parse_balls(FIXTURE["events"], "13W5", card()) if b.innings == 1]
    assert any(i.startswith("innings:") for i in reconcile(balls, card()))


def test_store_upsert_balls_is_idempotent_and_replaces(tmp_path):
    store = Store(tmp_path)
    balls = parse_balls(FIXTURE["events"], "13W5", card())
    rows = crex_balls.rows_for("crex-x", "2026-10-13", balls)
    assert store.upsert_balls("crex-x", "2026-10-13", rows) is True
    assert store.upsert_balls("crex-x", "2026-10-13", rows) is False  # byte-identical: no git diff
    store.upsert_balls("crex-y", "2026-10-14", rows[:10])
    store.upsert_balls("crex-x", "2026-10-13", rows[:5])  # re-scrape replaces, never duplicates
    got = store.read("balls", "2026-10")
    assert sum(r["match_id"] == "crex-x" for r in got) == 5 and sum(r["match_id"] == "crex-y" for r in got) == 10
    assert set(got[0]) == set(crex_balls.BALL_COLUMNS)
    assert store.balls_match_ids() == {"crex-x", "crex-y"}


class FakeBrowser:
    def __init__(self, events):
        self.events = events

    def capture(self, url, part, **kw):
        return SimpleNamespace(html="", status=200), [self.events]

    def render(self, url, marker=None, **kw):
        return SimpleNamespace(html="<card>", status=200)


def run_collect(tmp_path, monkeypatch, events, sc):
    monkeypatch.setattr(crex_scorecard, "parse_scorecard", lambda html: sc)
    store = Store(tmp_path)
    url = "https://src.test/cricket-live-score/x-vs-y-match-updates-13W5"
    return collect(FakeBrowser(events), store, [("crex-x", "2026-10-13", url)], verbose=False), store


def test_collect_saves_a_proven_match(tmp_path, monkeypatch):
    res, store = run_collect(tmp_path, monkeypatch, FIXTURE["events"], card())
    assert (res["saved"], res["rejected"], res["no_feed"]) == (1, 0, 0) and res["warnings"] == 2
    assert len(store.read("balls", "2026-10")) == 215


def test_collect_rejects_a_match_that_does_not_reconcile(tmp_path, monkeypatch):
    sc = card()
    sc.innings[1].batters[0].runs += 7  # the card disagrees with the deliveries
    res, store = run_collect(tmp_path, monkeypatch, FIXTURE["events"], sc)
    assert res["rejected"] == 1 and res["saved"] == 0 and store.read("balls", "2026-10") == []
    assert "hard mismatch" in res["problems"][0]


def test_collect_reports_a_match_without_a_feed(tmp_path, monkeypatch):
    texts = [e for e in FIXTURE["events"] if e["type"] == "w"][:3]
    res, _ = run_collect(tmp_path, monkeypatch, texts, card())
    assert res["no_feed"] == 1 and res["saved"] == 0


def test_match_key_and_feed_events_cover_every_endpoint_version():
    assert crex_balls.match_key("https://src.test/cricket-live-score/a-vs-b-match-updates-13W5/") == "13W5"
    html = ('<script id="app-root-state" type="application/json">{&q;https://content.src.test/commentary/v2/'
            'getBallFeeds&q;:[{&q;id&q;:1,&q;type&q;:&q;t&q;}]}</script>')
    assert crex_balls.feed_events(html, [[{"id": 2}], {"not": "a list"}]) == [{"id": 1, "type": "t"}, {"id": 2}]


def test_over_summary_overrides_a_corrected_ball():
    events = [dict(e) for e in FIXTURE["events"]]
    over = [e for e in events if e["type"] == "b" and e["inning"] == 1 and e["on"] == 3]
    over.sort(key=lambda e: e["delivery"])
    tokens = [e["b"] for e in over]
    victim = next(i for i, t in enumerate(tokens) if t == "0")
    tokens[victim] = "2"  # the scorer fixed this ball in the over summary only
    summary = {"id": over[-1]["id"] + 1, "type": "o", "inning": 1, "on": 3, "rb": ".".join(tokens)}
    base = parse_balls(events, "13W5", card())
    fixed = parse_balls(events + [summary], "13W5", card())
    assert sum(b.bat_runs for b in fixed) == sum(b.bat_runs for b in base) + 2
    # a summary with a different number of balls is ignored rather than guessed at
    summary["rb"] = ".".join(tokens[:-1])
    assert [b.row() for b in parse_balls(events + [summary], "13W5", card())] == [b.row() for b in base]


def test_prune_balls_keeps_only_live_matches_and_removes_empty_files(tmp_path):
    store = Store(tmp_path)
    rows = crex_balls.rows_for("crex-a", "2026-10-13", parse_balls(FIXTURE["events"], "13W5", card()))
    store.upsert_balls("crex-a", "2026-10-13", rows)
    store.upsert_balls("crex-b", "2026-10-14", rows[:7])
    store.upsert_balls("crex-c", "2026-09-30", rows[:3])
    assert store.prune_balls({"crex-b"}) == len(rows) + 3
    assert store.balls_match_ids() == {"crex-b"} and store.months("balls") == ["2026-10"]
    assert store.prune_balls({"crex-b"}) == 0  # idempotent
    assert len(store.read("balls", "2026-10")) == 7


def test_prune_balls_fills_a_column_added_after_the_row_was_written(tmp_path):
    store = Store(tmp_path)
    old = [c for c in crex_balls.BALL_COLUMNS if c != "at"]
    rows = [{c: ("crex-a" if c == "match_id" and i == 0 else "crex-b" if c == "match_id" else
                  "2026-10-13" if c == "date" else "1" if c in ("innings", "seq") else "") for c in old} for i in range(2)]
    store._write("balls", "2026-10", rows, old, lambda r: (r["match_id"], r["innings"], r["seq"]))
    assert store.prune_balls({"crex-a"}) == 1
    got = store.read("balls", "2026-10")
    assert set(got[0]) == set(crex_balls.BALL_COLUMNS) and got[0]["at"] == ""


def swapped(balls, pick):
    """Credit one ball to the other batter at the crease, as Source A's feed sometimes does."""
    b = pick(balls)
    b.striker, b.non_striker = b.non_striker, b.striker
    b.striker_name, b.non_striker_name = b.non_striker_name, b.striker_name
    return b


def test_heal_moves_a_misattributed_ball_back_to_its_batter():
    balls = parse_balls(FIXTURE["events"], "13W5", card())
    victim = swapped(balls, lambda bs: next(b for b in bs if b.innings == 2 and b.bat_runs == 4))
    assert any(crex_balls.is_hard(i) for i in reconcile(balls, card()))
    assert crex_balls.heal(balls, card()) == 1
    assert [i for i in reconcile(balls, card()) if crex_balls.is_hard(i)] == []
    assert victim.striker != victim.non_striker and victim.striker_name == card().names[victim.striker]
    # the pair, the total and the partnership are untouched by the move
    assert totals(balls)[2]["runs"] == 111


def test_heal_leaves_a_lone_wrong_line_alone():
    balls = parse_balls(FIXTURE["events"], "13W5", card())
    next(b for b in balls if b.innings == 2 and b.bat_runs == 4).bat_runs = 2  # a wrong score, not a swapped batter
    assert crex_balls.heal(balls, card()) == 0
    assert any(crex_balls.is_hard(i) for i in reconcile(balls, card()))


def test_heal_never_moves_a_wicket_ball():
    balls = parse_balls(FIXTURE["events"], "13W5", card())
    before = [(b.striker, b.non_striker) for b in balls if b.wicket]
    swapped(balls, lambda bs: next(b for b in bs if b.innings == 1 and not b.wicket and b.bat_runs == 1))
    crex_balls.heal(balls, card())
    assert [(b.striker, b.non_striker) for b in balls if b.wicket] == before


def test_collect_heals_before_it_rejects(tmp_path, monkeypatch):
    victim = next(e for e in FIXTURE["events"] if e["type"] == "b" and e["inning"] == 1 and e["b"] == "4")
    a, b = victim["pf"], next(e["pf"] for e in FIXTURE["events"] if e["type"] == "b" and e["inning"] == 1 and e["pf"] != victim["pf"])
    events = [dict(e, pf=b) if e is victim else e for e in FIXTURE["events"]]  # Source A credits the four to somebody else
    assert a != b
    res, store = run_collect(tmp_path, monkeypatch, events, card())
    # the only wrong ball is credited to a batter who may not be the partner: either healed or rejected, never stored wrong
    assert res["saved"] + res["rejected"] == 1
    if res["saved"]:
        assert res["healed"] == 1 and len(store.read("balls", "2026-10")) == 215
    else:
        assert store.read("balls", "2026-10") == []


def test_pick_targets_does_not_let_failing_matches_starve_an_older_one():
    from datetime import datetime

    now = datetime(2026, 11, 24, 9, 0)
    cands = [("crex-z-fail", "2026-11-24", "u"), ("crex-a-eng", "2026-11-21", "u"), ("crex-y-fail", "2026-11-23", "u")]
    tried = {"crex-z-fail": [2, "2026-11-24T07:00:00", crex_balls.PARSER, "bat: x"], "crex-y-fail": [3, "2026-11-23T07:00:00", crex_balls.PARSER, "bat: y"]}
    assert [c[0] for c in crex_balls.pick_targets(cands, tried, now, 2)] == ["crex-a-eng", "crex-y-fail"]  # z waits (failed twice, 2 h ago); y is due again after 12 h
    after = crex_balls.record_tries(tried, cands, {"crex-a-eng"}, now)
    assert "crex-a-eng" not in after and after["crex-z-fail"][0] == 3


def ball(at, innings=1, seq=1, total=0, wicket=0, legal=1):
    return crex_balls.Ball(match_key="K", innings=innings, seq=seq, over=0, ball=1, legal=legal,
                           total=total, wicket=wicket, at=at)


def test_day_rows_split_at_the_overnight_gap_and_add_both_innings():
    from cricket_data.days import day_rows

    h = 60 * 60 * 1000
    balls = [ball(1_000, total=4), ball(1_000 + h, total=6, wicket=1),
             ball(1_000 + 20 * h, innings=2, total=2), ball(1_000 + 21 * h, innings=2, total=3, legal=0)]
    rows = day_rows(balls, "crex-x", "2026-12-09", "Australia", "New Zealand")
    whole = [(r["day"], r["runs"], r["wickets"], r["balls"]) for r in rows if not r["session"]]
    assert whole == [("1", "10", "1", "2"), ("2", "5", "0", "1")]
    assert {(r["team_a"], r["team_b"]) for r in rows} == {("Australia", "New Zealand")}


def test_a_day_is_split_into_its_sessions_at_lunch_and_tea():
    from cricket_data.days import day_rows

    minute = 60 * 1000
    balls = [ball(1_000, total=4), ball(1_000 + 10 * minute, total=6),
             ball(1_000 + 45 * minute, total=5), ball(1_000 + 55 * minute, total=1)]  # the 10-minute innings change stays in session 1
    rows = day_rows(balls, "crex-x", "2026-12-09")
    assert [(r["day"], r["session"], r["runs"]) for r in rows] == [
        ("1", "", "16"), ("1", "1", "10"), ("1", "2", "6")]


def test_day_rows_refuse_to_guess_without_a_timestamp():
    from cricket_data.days import day_rows

    assert day_rows([ball(0, total=4)], "crex-x", "2026-12-09") is None
    assert day_rows([], "crex-x", "2026-12-09") == []


def test_store_days_replace_and_group_by_match(tmp_path):
    from cricket_data.days import day_rows

    store = Store(tmp_path)
    rows = day_rows([ball(1_000, total=10), ball(1_000 + 20 * 60 * 60 * 1000, total=7)], "crex-x", "2026-12-09")
    assert store.upsert_days("crex-x", "2026-12-09", rows) is True
    assert store.upsert_days("crex-x", "2026-12-09", rows) is False  # byte-identical: no git diff
    assert list(store.days_by_match()) == ["crex-x"]
    assert [(r["day"], r["session"], r["runs"]) for r in store.days_by_match()["crex-x"]] == [
        ("1", "", "10"), ("1", "1", "10"), ("2", "", "7"), ("2", "1", "7")]


def test_a_side_with_a_fixture_gets_the_tape_of_its_last_matches(tmp_path):
    import json
    from datetime import datetime

    from cricket_data.crex_balls import fixture_history_targets, share_slots
    from cricket_data.store import Store
    (tmp_path / "fixtures").mkdir()
    (tmp_path / "provisional").mkdir()
    (tmp_path / "fixtures" / "upcoming.csv").write_text(
        "start_utc,format,team_a,team_b\n2026-12-08T04:00Z,ODI,Pakistan U19,England U19\n2026-12-30T04:00Z,ODI,India,Nepal\n")
    for i, (a, mt, players) in enumerate([("England U19", "ODI", [{"player": "A"}]), ("England U19", "ODI", [{"player": "A"}]), ("England U19", "ODI", []),
                                         ("England U19", "T20", [1]), ("India", "ODI", [1])]):
        (tmp_path / "provisional" / f"crex-m{i}.json").write_text(json.dumps(
            {"match_id": f"crex-m{i}", "date": f"2026-0{i + 1}-01", "team_a": a, "team_b": "X", "match_type": mt, "players": players}))
    got = fixture_history_targets(Store(tmp_path), "/s/", {"crex-m0"}, datetime(2026, 12, 7))
    assert got == [("crex-m1", "2026-02-01", "/s/m1")]  # m0 has its tape, m2 no scorecard, m3 another format, India plays too late
    h, r = [("a",), ("b",), ("c",)], [("c",), ("d",), ("e",), ("f",)]
    assert share_slots(h, r, 4) == [("a",), ("b",), ("d",), ("e",)]
    assert share_slots(h, [], 4) == h and share_slots([], r, 2) == r[:2]


def test_a_run_stops_at_its_time_budget_and_says_how_far_it_got(tmp_path):
    from cricket_data.crex_balls import collect
    from cricket_data.store import Store

    class NoFeed:
        def render(self, *a, **k):
            raise RuntimeError("down")

    ticks = iter([0, 0, 61, 61])
    res = collect(NoFeed(), Store(tmp_path), [("crex-a", "2026-01-01", "/a"), ("crex-b", "2026-01-02", "/b")],
                  verbose=False, max_minutes=1, clock=lambda: next(ticks))
    assert res["attempted"] == 1 and res["failed"] == 1


def test_named_sides_get_their_history_without_a_fixture(tmp_path):
    import json
    from datetime import datetime

    from cricket_data.crex_balls import fixture_history_targets
    from cricket_data.store import Store
    (tmp_path / "provisional").mkdir()
    (tmp_path / "provisional" / "crex-m1.json").write_text(json.dumps(
        {"match_id": "crex-m1", "date": "2022-01-01", "team_a": "England U19", "team_b": "X", "match_type": "ODI", "players": [{"player": "A"}]}))
    got = fixture_history_targets(Store(tmp_path), "/s/", set(), datetime(2026, 12, 7), sides=["England U19"])
    assert got == [("crex-m1", "2022-01-01", "/s/m1")]


def test_a_correction_under_a_new_delivery_number_replaces_the_first_entry():
    """46.6 entered as a single, then nine seconds later as a leg bye: one ball, not two. A wide keeps its place beside the legal ball."""
    def ev(i, delivery, code, over="46.6"):
        return {"id": i, "type": "b", "inning": 0, "delivery": delivery, "o": over, "on": 46, "b": code, "pf": "A", "bf": "B"}

    balls = parse_balls([ev(1, 281, "wd"), ev(2, 282, "1"), ev(3, 283, "1lb")])
    assert [(b.bat_runs, b.extra_type, b.legal) for b in balls] == [(0, "wd", 0), (0, "lb", 1)]


def test_a_number_after_the_code_is_read_like_one_before_it():
    assert decode("NB6") == decode("6nb") == (6, "nb", 1, False, False)  # a no-ball hit for six
    assert decode("NB4") == (4, "nb", 1, False, False)
    assert crex_balls.unknown_codes([{"type": "b", "inning": 0, "b": c} for c in ("NB6", "4", "1lb", "WD", "")]) == []
    assert crex_balls.unknown_codes([{"type": "b", "inning": 0, "b": c} for c in ("4nb1", "6??")]) == ["4nb1", "6??"]


def legal_ball(at, delivery, o, code, bowler, striker="s1"):
    return {"type": "b", "id": at, "inning": 0, "delivery": delivery, "on": int(o.split(".")[0]), "o": o, "b": code, "bf": bowler, "pf": striker}


def test_two_bowlers_balls_with_one_number_are_both_kept():
    # the source numbers an over's sixth ball and the next bowler's first alike: two balls, not a correction
    events = [legal_ball(1, 1, "49.1", "6", "first"), legal_ball(2, 2, "49.1", "0", "second")]
    assert [b.bat_runs for b in parse_balls(events)] == [6, 0]
    assert [b.bat_runs for b in parse_balls(events, by_bowler=False)] == [0]  # the older reading lost the six
    again = [legal_ball(1, 1, "3.2", "1", "first"), legal_ball(2, 2, "3.2", "4", "first")]
    assert [b.bat_runs for b in parse_balls(again)] == [4]  # one bowler: the scorer entered the ball again


def one_batter_card(runs, balls, fours, total):
    return crex_scorecard.Scorecard(teams={}, names={}, innings=[crex_scorecard.Innings(
        batting_team="", batters=[crex_scorecard.Batter(pid="s1", runs=runs, balls=balls, fours=fours, sixes=0)], bowlers=[],
        runs=total, wickets=0, balls=balls)])


def test_prove_takes_the_reading_the_scorecard_confirms():
    events = [legal_ball(1, 1, "3.2", "1", "first"), legal_ball(2, 2, "3.2", "4", "second")]  # here the scorer changed the bowler's name
    balls, issues, _ = crex_balls.prove(events, "K", one_batter_card(4, 1, 1, 4))
    assert [b.bat_runs for b in balls] == [4] and not [i for i in issues if crex_balls.is_hard(i)]
    balls, issues, _ = crex_balls.prove(events, "K", one_batter_card(5, 2, 1, 5))
    assert [b.bat_runs for b in balls] == [1, 4] and not [i for i in issues if crex_balls.is_hard(i)]


def test_prove_never_passes_a_code_it_cannot_read():
    events = [legal_ball(1, 1, "0.1", "what", "first")]
    _, issues, _ = crex_balls.prove(events, "K", one_batter_card(0, 1, 0, 0))  # read as a dot it would match the card
    assert [i for i in issues if crex_balls.is_hard(i)] == ["codes: no rule for ball code 'what'"]


def test_collect_fills_a_gap_from_the_live_log(tmp_path, monkeypatch):
    seen = [e for e in FIXTURE["events"] if e["type"] == "b"]
    lost = seen[40]
    monkeypatch.setattr(crex_scorecard, "parse_scorecard", lambda html: card())
    url = "https://src.test/cricket-live-score/x-vs-y-match-updates-13W5"
    page = [e for e in FIXTURE["events"] if e is not lost]
    res = collect(FakeBrowser(page), Store(tmp_path), [("crex-x", "2026-10-13", url)], verbose=False, logged=lambda mid: [lost])
    assert res["saved"] == 1 and any("live log" in p for p in res["problems"])


def test_collect_dry_run_writes_nothing_and_dumps_a_rejection(tmp_path, monkeypatch, capsys):
    sc = card()
    url = "https://src.test/cricket-live-score/x-vs-y-match-updates-13W5"
    monkeypatch.setattr(crex_scorecard, "parse_scorecard", lambda html: sc)
    store = Store(tmp_path)
    res = collect(FakeBrowser(FIXTURE["events"]), store, [("crex-x", "2026-10-13", url)], verbose=False, save=False, dump=True)
    assert res["saved"] == 1 and store.balls_match_ids() == set() and capsys.readouterr().out == ""
    sc.innings[1].batters[0].runs += 7
    res = collect(FakeBrowser(FIXTURE["events"]), store, [("crex-x", "2026-10-13", url)], verbose=False, save=False, dump=True)
    out = capsys.readouterr().out
    assert res["why"]["crex-x"].startswith("bat:") and out.startswith("balls-dump crex-x ")
    body = json.loads(gzip.decompress(base64.b64decode(out.split()[2])))
    assert body["events"] and all("c1" not in e and "c2" not in e for e in body["events"])  # no commentary text


def test_a_newer_parser_reads_old_failures_again_and_open_tips_go_first():
    now = datetime(2026, 12, 30, 12, 0)
    cands = [("crex-a-vs-b-1-AAA", "2026-12-20", "u"), ("crex-c-vs-d-2-BBB", "2026-12-29", "u"), ("crex-e-vs-f-3-CCC", "2026-12-28", "u")]
    old = {mid: [5, "2026-12-30T11:00:00"] for mid, _, _ in cands}  # written by the earlier parser
    assert len(crex_balls.pick_targets(cands, old, now)) == 3
    wanted = crex_balls.match_keys("a-vs-b-1st-t20i-AAA")  # the schedule's id for the first one
    assert [c[0][-3:] for c in crex_balls.pick_targets(cands, old, now, first=wanted)] == ["AAA", "BBB", "CCC"]
    after = crex_balls.record_tries(old, cands[:1], set(), now, {"crex-a-vs-b-1-AAA": "bat: innings 1"})
    assert after["crex-a-vs-b-1-AAA"] == [1, "2026-12-30T12:00:00", crex_balls.PARSER, "bat: innings 1"]


def test_stored_matches_with_wrong_totals_take_every_other_slot():
    now = datetime(2026, 12, 30, 12, 0)
    cands = [("crex-new-gap", "2026-12-29", "u"), ("crex-old-wrong", "2024-01-05", "u"), ("crex-new-wrong", "2026-12-01", "u")]
    tried = {"crex-new-wrong": [1, "2026-12-30T11:00:00", crex_balls.PARSER, "bat: x"]}
    wrong = {"crex-old-wrong", "crex-new-wrong"}
    got = [c[0] for c in crex_balls.pick_targets(cands, tried, now, ahead=wrong)]
    assert got == ["crex-old-wrong", "crex-new-gap", "crex-new-wrong"]  # a wrong one first (the untried ahead), then one with nothing
    many = [(f"crex-wrong-{n}", "2026-12-01", "u") for n in range(4)] + [("crex-new-gap", "2026-12-29", "u")]
    got = [c[0] for c in crex_balls.pick_targets(many, {}, now, limit=2, ahead={c[0] for c in many[:4]})]
    assert got == ["crex-wrong-0", "crex-new-gap"]


def test_an_older_card_mismatch_waits_three_days():
    now = datetime(2026, 12, 30, 12, 0)
    row = lambda why, at: {"m": [2, at, crex_balls.PARSER, why]}  # noqa: E731
    yesterday = "2026-12-29T12:00:00"
    for why in ("bat: innings 1", "innings: balls 3 vs scorecard 4", "codes: no rule"):
        assert not crex_balls.tries_due("m", row(why, yesterday), now, day="2026-11-01")
        assert crex_balls.tries_due("m", row(why, yesterday), now, day="2026-12-28")  # still settling: 12 hours
        assert crex_balls.tries_due("m", row(why, "2026-12-27T11:00:00"), now, day="2026-11-01")  # 3 days on
    assert crex_balls.tries_due("m", row("no scorecard", yesterday), now, day="2026-11-01")  # not a mismatch


def test_a_page_without_a_feed_waits_longer():
    now = datetime(2026, 12, 30, 12, 0)
    row = lambda why: {"m": [2, "2026-12-29T12:00:00", crex_balls.PARSER, why]}  # noqa: E731
    assert crex_balls.tries_due("m", row("bat: x"), now) and not crex_balls.tries_due("m", row(crex_balls.NO_FEED), now)


def test_the_number_on_a_wide_is_what_came_on_top_of_it():
    assert decode("1wd") == (0, "wd", 2, False, False) and decode("4wd") == (0, "wd", 5, False, False)
    assert decode("1+4") == (5, "", 0, True, False) and decode("4+1") == (5, "", 0, True, False)  # run plus overthrows
    assert not crex_balls.unknown_codes([legal_ball(1, 1, "0.1", "2+1", "a")])


def over_of(at, on, bowler, codes, first_delivery):
    """One card per code, numbered in the given over from .1 up."""
    return [{"type": "b", "id": at + i, "inning": 0, "delivery": first_delivery + i, "o": f"{on}.{i + 1}", "on": on, "bf": bowler, "pf": "s1", "b": c}
            for i, c in enumerate(codes)]


def test_the_end_of_an_over_filed_under_the_next_one_goes_back():
    feed = over_of(0, 0, "x", "00000", 1) + over_of(100, 1, "x", "4", 6) + over_of(200, 1, "y", "111111", 7)
    balls = parse_balls(feed, "K")
    assert [(b.over, b.bowler) for b in balls if b.bat_runs == 4] == [(0, "x")]
    assert [sum(b.total for b in balls if b.over == o) for o in (0, 1)] == [4, 6]
    assert [b.ball for b in balls if b.over == 0] == [1, 2, 3, 4, 5, 6]


def test_an_injured_bowlers_over_stays_where_it_is():
    feed = over_of(0, 0, "z", "000000", 1) + over_of(100, 1, "x", "41", 7) + over_of(200, 1, "y", "1111", 9)
    assert [b.over for b in parse_balls(feed, "K")] == [0] * 6 + [1] * 6


def test_two_balls_with_one_number_both_count_when_the_over_summary_lists_both():
    feed = [legal_ball(1, 1, "0.5", "1", "x"), legal_ball(2, 2, "0.5", "2", "x")]
    over = {"type": "o", "id": 9, "inning": 0, "on": 0, "rb": "1.2", "o": "1"}
    assert [b.bat_runs for b in parse_balls(feed + [over], "K")] == [1, 2]
    assert [b.bat_runs for b in parse_balls(feed + [{**over, "rb": "2"}], "K")] == [2]  # one ball in the summary: the second card corrects the first


def test_a_batter_who_left_hurt_is_not_a_wicket():
    hurt = one_batter_card(4, 1, 1, 4)
    hurt.innings[0].batters[0].code = crex_balls.RETIRED_HURT
    balls = parse_balls([legal_ball(1, 1, "0.1", "4", "x")], "K", hurt)
    assert not [i for i in reconcile(balls, hurt) if crex_balls.is_hard(i)]
    hurt.innings[0].batters[0].code = 2
    assert any("wickets 0 vs card 1" in i for i in reconcile(balls, hurt))


def test_a_stored_match_short_of_its_stated_total_is_read_once_more(tmp_path):
    (tmp_path / "provisional").mkdir()
    store = Store(tmp_path)
    for mid, total in (("crex-short", 5), ("crex-right", 4)):
        (tmp_path / "provisional" / f"{mid}.json").write_text(json.dumps({"innings": [{"runs": total}]}))
        store.upsert_balls(mid, "2026-12-28", [{"innings": 1, "seq": 1, "total": 4}])
    assert crex_balls.suspect_matches(store) == {"crex-short"}
    now = datetime(2026, 12, 30, 12, 0)
    target = [("crex-short", "2026-12-28", "u")]
    assert crex_balls.reread_due("crex-short", {})
    done = crex_balls.record_tries({}, target, {"crex-short"}, now, reread={"crex-short"})  # read again and saved: still short is the source's own
    assert not crex_balls.reread_due("crex-short", done)
    failed = crex_balls.record_tries({}, target, set(), now, reread={"crex-short"})
    assert crex_balls.reread_due("crex-short", failed)
    assert not crex_balls.reread_due("crex-short", crex_balls.record_tries(failed, target, set(), now, reread={"crex-short"}))


@pytest.mark.parametrize("code,expected", [
    ("WDW", (0, "wd", 1, False, True)),  # a wicket on a wide, as the ball card writes it ...
    ("wd+W", (0, "wd", 1, False, True)),  # ... and as the over summary does
    ("NBW", (0, "nb", 1, False, True)),
    ("nb+W", (0, "nb", 1, False, True)),
    ("4B+NB", (0, "nb+b", 5, False, False)),  # four byes and the no-ball
    ("1b+nb", (0, "nb+b", 2, False, False)),
    ("nbb4", (0, "nb+b", 5, False, False)),
    ("1LB+NB", (0, "nb+lb", 2, False, False)),
    ("5P", (0, "pen", 5, False, False)),
])
def test_decode_compound_codes(code, expected):
    assert decode(code) == expected
    assert crex_balls.unknown_codes([legal_ball(1, 1, "0.1", code, "x")]) == []


def test_a_wicket_on_a_wide_takes_the_card_numbered_by_the_legal_balls_so_far():
    # three legal balls, then a wide that runs the non-striker out: the ball is numbered 46.4 like the next one, its card 46.3
    feed = over_of(1, 46, "x", "111", 1) + [legal_ball(10, 4, "46.4", "WDW", "x"), legal_ball(11, 5, "46.4", "0", "x")]
    out = {"type": "w", "id": 12, "inning": 0, "o": "46.3", "wicketDesc": "run out (F)", "player_fkey": "s2"}
    wide = next(b for b in parse_balls(feed + [out], "K") if b.extra_type == "wd")
    assert (wide.total, wide.legal, wide.wicket, wide.dismissed, wide.dismissal) == (1, 0, 1, "s2", "run out")


def test_byes_off_a_no_ball_charge_the_bowler_one_run():
    t = totals(parse_balls([legal_ball(1, 1, "0.1", "4B+NB", "x")], "K"))[1]
    assert (t["runs"], t["legal"], t["bat"]["s1"], t["bowl"]["x"]) == (5, 0, [0, 1, 0, 0], [0, 1])


def test_four_run_with_overthrows_is_the_batters_runs_but_not_a_boundary():
    balls = parse_balls(over_of(1, 0, "x", ["4", "0+4", "1+4", "2+4"], 1), "K")
    assert [(b.bat_runs, b.non_boundary) for b in balls] == [(4, 0), (4, 1), (5, 0), (6, 1)]
    assert totals(balls)[1]["bat"]["s1"] == [19, 4, 1, 0]  # 4 + 4 + 5 + 6, and only the first is a boundary


def test_penalty_runs_are_their_own_entry_in_the_over_the_source_numbers_them():
    feed = [legal_ball(100, 1, "15.1", "1", "x"), legal_ball(102, 2, "15.2", "0", "x")]
    award = {"type": "b", "id": 101, "inning": 0, "delivery": -1, "on": 0, "o": "15.2", "b": "5P", "bf": "x", "pf": "s1"}  # filed under over 0
    summary = {"type": "o", "id": 200, "inning": 0, "on": 15, "rb": "1.5P.2"}  # the scorer corrected the dot to a two
    balls = parse_balls(feed + [award, summary], "K")
    assert [(b.over, b.bat_runs, b.extra_type, b.total, b.legal) for b in balls] == [(15, 1, "", 1, 1), (15, 0, "pen", 5, 0), (15, 2, "", 2, 1)]
    t = totals(balls)[1]
    assert (t["runs"], t["legal"], t["bat"]["s1"], t["bowl"]["x"]) == (8, 2, [3, 3, 0, 0], [2, 3])  # the card counts the award as faced


def test_a_ball_added_afterwards_goes_to_the_over_its_number_names():
    late = {"type": "b", "id": 9, "inning": 0, "delivery": -1, "on": 0, "o": "31.3", "b": "4", "bf": "y", "pf": "s1"}  # filed under over 0
    got = parse_balls([legal_ball(1, 1, "0.1", "1", "x"), late], "K")
    assert [(b.over, b.bat_runs) for b in got] == [(0, 1), (31, 4)]


def test_a_wicket_card_with_only_the_dismissal_number_is_read():
    out = {"type": "w", "id": 2, "inning": 0, "o": "0.1", "dismissal": 1, "wicketDesc": ""}
    assert parse_balls([legal_ball(1, 1, "0.1", "W", "x"), out], "K")[0].dismissal == "bowled"


class Stalls:
    """One feed per read, in order: a scroll that stalls serves only the newest events."""

    def __init__(self, *reads):
        self.reads = list(reads)

    def capture(self, url, part, **kw):
        return SimpleNamespace(html="", status=200), [self.reads.pop(0)]

    def render(self, url, marker=None, **kw):
        return SimpleNamespace(html="<card>", status=200)


def test_a_read_that_begins_mid_match_is_made_again_and_the_two_put_together():
    early, late = legal_ball(1, 1, "0.1", "4", "x"), legal_ball(3, 3, "1.1", "1", "x")
    assert crex_balls.fetch_events(Stalls([late], [early, late]), "u") == [late, early]
    assert crex_balls.fetch_events(Stalls([early]), "u") == [early]  # it reaches the first over: read once


def test_a_read_still_cut_short_says_so(tmp_path, monkeypatch):
    monkeypatch.setattr(crex_scorecard, "parse_scorecard", lambda html: card())
    tail = [e for e in FIXTURE["events"] if not (e["type"] == "b" and e["inning"] == 0 and e["on"] == 0)]
    target = [("crex-x", "2026-10-13", "https://src.test/x-match-updates-13W5")]
    res = collect(Stalls(tail, tail), Store(tmp_path), target, verbose=False)
    assert res["why"]["crex-x"] == "cut short: the feed starts at innings 1 over 2" and res["saved_ids"] == set()
    few = [e for e in tail if e["type"] == "b"][:10]
    res = collect(Stalls(few, few), Store(tmp_path), target, verbose=False)
    assert res["why"]["crex-x"].startswith("cut short") and res["no_feed"] == 0  # not "no feed": the match has one


def test_every_failed_read_keeps_a_reason_even_an_exception_without_words(tmp_path):
    class Broken:
        def capture(self, url, part, **kw):
            raise TimeoutError

    res = collect(Broken(), Store(tmp_path), [("crex-x", "2026-10-13", "u")], verbose=False)
    assert res["why"]["crex-x"] == "TimeoutError" and res["failed"] == 1


def test_a_saved_match_is_named_and_a_rejected_one_is_not(tmp_path, monkeypatch):
    res, _ = run_collect(tmp_path, monkeypatch, FIXTURE["events"], card())
    assert res["saved_ids"] == {"crex-x"}
    sc = card()
    sc.innings[1].batters[0].runs += 7
    res, _ = run_collect(tmp_path, monkeypatch, FIXTURE["events"], sc)  # already stored by the run above, rejected now
    assert res["saved_ids"] == set()
