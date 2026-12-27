"""EdgeGod Google Sheet CSV → structured sheet tips."""
from datetime import date

from value_bets import tips_edgegod as eg

FIXTURE = """NET PROFIT ,,,THE BANK
1,,,2
DATE,SERIES,MATCH,BET,BET TYPE,PreMatch/InPlay,OVERS/UNDERS/NA,STAKE,ODDS,RESULT,P/L,BANK,Tweet Gen,100,Comments,
31/10/2026,BBL,AAA vs BBB,Before floor,Match Odds,PreMatch,NA,1,2,W,1,1,,,,
1/11/2026,BBL,SYT vs ADS,Sydney Thunder to win,Match Odds,PreMatch,NA,1.5,2.1,W,1.65,1,,,,
1/11/2026,BBL,SYT vs ADS,Sydney Thunder over 160.5,20 over Runline,InPlay,Overs,1.5,1.85,,, ,,,
1/11/2026,BBL,SYT vs ADS,Daniel Sams 40 Yes,PPP,PreMatch,Overs,1,2.3,,,,,,,
2/11/2026,WBBL,HOB vs MLS,Hobart o149.5,20 over Runline,InPlay,Overs,1.5,1.85,,,,,,,
2/11/2026,WBBL,HOB vs MLS,Georgia Redmayne o26.5,PPP,PreMatch,Overs,1,1.85,,,,,,,
2/11/2026,T20I,ENG vs AUS,AUS - Most sixes,Fours/Sixes,PreMatch,Unders,1.5,2.1,,,,,,,
2/11/2026,Football,SPA vs GER,Under 2.5 Goals,Goals,PreMatch,Unders,1,1.9,,,,,,,
3/11/2026,ODI,IND vs NZ,1st Innings u315.5,50 over Runline,InPlay,Unders,1,1.85,,,,,,,
3/11/2026,T20,DC vs MI,DC over 48.5 in 6,Session Lines,PreMatch,Overs,2,1.85,,,,,,,
3/11/2026,WBBL,HBH vs MLR,Molly Strano o20.5/u39,PPP,PreMatch,Overs,0.5,2,,,,,,,
"""


def test_maps_cricket_rows_since_floor_and_skips_junk():
    tips, stats = eg.parse_rows(FIXTURE, since=date(2026, 11, 1), fixtures=[])
    assert stats["status"] == "ok"
    assert stats["non_cricket"] == 1
    assert stats["skipped"] >= 2  # most sixes + dual PPP
    assert stats["mapped"] == 7
    by_text = {t["text"].split("\n", 1)[1].split(" @", 1)[0]: t for t in tips}

    win = by_text["Sydney Thunder to win"]
    assert win["source"] == "sheet"
    assert win["tipster_key"] == "edgegod"
    assert win["id"].startswith("sheet:edgegod:20261101:")
    assert win["posted_at"] == "2026-11-01T12:00:00Z"
    assert win["pick"] == {
        "kind": "fancy", "market": "match_winner", "team": "Sydney Thunder",
        "side": "over", "line": 0.5, "inn": 0, "intent": "tip", "action": "back",
        "odds": 2.1, "units": 1.5,
    }

    run = by_text["Sydney Thunder over 160.5"]
    assert run["pick"]["market"] == "overs_20"
    assert run["pick"]["side"] == "over"
    assert run["pick"]["line"] == 160.5

    pp = by_text["Daniel Sams 40 Yes"]
    assert pp["pick"]["kind"] == "prop"
    assert pp["pick"]["stat"] == "points"
    assert pp["pick"]["player_name"] == "Daniel Sams"
    assert pp["pick"]["side"] == "over"
    assert pp["pick"]["line"] == 39.5  # yes 40 → over 39.5

    compact = by_text["Hobart o149.5"]
    assert compact["pick"]["team"] == "Hobart"
    assert compact["pick"]["market"] == "overs_20"

    g = by_text["Georgia Redmayne o26.5"]
    assert g["pick"]["stat"] == "points"
    assert g["pick"]["line"] == 26.5

    inn = by_text["1st Innings u315.5"]  # no batting order known: the match's first innings, not IND's
    assert inn["pick"]["market"] == "first_innings_runs"
    assert inn["pick"]["team"] == ""
    assert inn["pick"]["side"] == "under"
    assert inn["pick"]["inn"] == 0

    sess = by_text["DC over 48.5 in 6"]
    assert sess["pick"]["market"] == "overs_6"
    assert sess["pick"]["team"] == "DC"


def test_cursor_skips_seen_ids():
    tips, _ = eg.parse_rows(FIXTURE, since=date(2026, 11, 1), fixtures=[])
    seen = {t["id"] for t in tips}
    again, stats = eg.parse_rows(FIXTURE, since=date(2026, 11, 1), seen=seen, fixtures=[])
    assert again == []
    assert stats["duplicate"] >= 7
    assert stats["mapped"] == 0


def test_rows_before_since_excluded():
    tips, stats = eg.parse_rows(FIXTURE, since=date(2026, 11, 2), fixtures=[])
    assert all(t["posted_at"] >= "2026-11-02" for t in tips)
    assert stats["mapped"] == 4


def test_stable_id_independent_of_row_order():
    a = eg.tip_id_sheet("edgegod", date(2026, 11, 1), "A vs B", "bet", "1", "2")
    b = eg.tip_id_sheet("edgegod", date(2026, 11, 1), "A vs B", "bet", "1", "2")
    c = eg.tip_id_sheet("edgegod", date(2026, 11, 1), "A vs B", "bet", "2", "2")
    assert a == b
    assert a != c
    assert a.startswith("sheet:edgegod:20261101:")


def test_fetch_tips_uses_csv_text_without_network():
    tips, seen = eg.fetch_tips(since=date(2026, 11, 1), csv_text=FIXTURE, diagnostics={}, fixtures=[])
    assert len(tips) == 7
    assert all(i.startswith("sheet:edgegod:") for i in seen)


def test_collect_sheet_branch_and_cursor(monkeypatch):
    from datetime import datetime, timezone

    from value_bets import tips_poll

    monkeypatch.setattr(eg, "fetch_csv", lambda *a, **k: FIXTURE)
    tipster = {"tipster_key": "edgegod", "name": "EdgeGod", "sheet": "edgegod"}
    tips, state = tips_poll.collect(
        [tipster], {"tg": {}, "x": {}}, avatars=False,
        since=datetime(2026, 11, 1, tzinfo=timezone.utc),
    )
    assert len(tips) == 7
    assert all(t["source"] == "sheet" for t in tips)
    assert state["sheet"]["edgegod"]
    tips2, _ = tips_poll.collect([tipster], state, avatars=False)
    assert tips2 == []
    tips3, _ = tips_poll.collect([tipster], state, avatars=False, telegram_only=True)
    assert tips3 == []


HEAD = "DATE,SERIES,MATCH,BET,BET TYPE,PreMatch/InPlay,OVERS/UNDERS/NA,STAKE,ODDS,RESULT,P/L,BANK\n"


def one(row: str, fixtures: list[dict]) -> dict:
    (tip,), _ = eg.parse_rows(HEAD + row + "\n", since=date(2026, 11, 1), fixtures=fixtures)
    return tip


def fx(a, b, day, start="", female=False, bat_first=None):
    return {"a": a, "b": b, "date": date.fromisoformat(day), "start": start, "female": female, **({"bat_first": bat_first} if bat_first else {})}


def test_a_known_fixture_puts_a_prematch_pick_before_its_start_not_at_noon():
    from value_bets.tips_settle import _posted_pre_match

    row = "5/11/2026,BBL,SYT vs ADS,Sydney Thunder to win,Match Odds,PreMatch,NA,1,2.1"
    tip = one(row, [fx("Sydney Thunder", "Adelaide Strikers", "2026-11-05", "2026-11-05T08:15:00Z")])
    assert tip["posted_at"] == "2026-11-05T07:45:00Z"  # 30 minutes before an 08:15 UTC start
    assert tip["start_utc"] == "2026-11-05T08:15:00Z"
    assert _posted_pre_match(tip, None)  # noon UTC was after this start: the rain rules graded it on the cut length
    assert not _posted_pre_match({**tip, "posted_at": "2026-11-05T12:00:00Z"}, None)


def test_an_inplay_row_is_placed_after_the_start():
    row = "5/11/2026,BBL,SYT vs ADS,Sydney Thunder over 160.5,20 over Runline,InPlay,Overs,1,1.85"
    tip = one(row, [fx("Sydney Thunder", "Adelaide Strikers", "2026-11-05", "2026-11-05T08:15:00Z")])
    assert tip["posted_at"] == "2026-11-05T08:45:00Z"


def test_no_fixture_or_two_that_fit_keep_noon_and_no_start():
    row = "5/11/2026,BBL,SYT vs ADS,Sydney Thunder to win,Match Odds,PreMatch,NA,1,2.1"
    assert one(row, [])["posted_at"] == "2026-11-05T12:00:00Z"
    two = [fx("Sydney Thunder", "Adelaide Strikers", "2026-11-05", "2026-11-05T03:00:00Z"),
           fx("Sydney Thunder", "Adelaide Strikers", "2026-11-05", "2026-11-05T08:15:00Z")]
    tip = one(row, two)
    assert tip["posted_at"] == "2026-11-05T12:00:00Z" and "start_utc" not in tip


def test_the_fixture_is_the_same_gender_and_the_sheet_date_first():
    row = "5/11/2026,WBBL,SYT vs ADS,Sydney Thunder to win,Match Odds,PreMatch,NA,1,2.1"
    fixtures = [fx("Sydney Thunder", "Adelaide Strikers", "2026-11-05", "2026-11-05T08:15:00Z"),
                fx("Sydney Thunder Women", "Adelaide Strikers Women", "2026-11-05", "2026-11-05T04:40:00Z", female=True),
                fx("Sydney Thunder Women", "Adelaide Strikers Women", "2026-11-06", "2026-11-06T04:40:00Z", female=True)]
    assert one(row, fixtures)["posted_at"] == "2026-11-05T04:10:00Z"
    # a pick dated the evening before, by the sheet's clock, still finds the next day's fixture
    assert one(row.replace("5/11", "4/11"), fixtures[1:2])["posted_at"] == "2026-11-05T04:10:00Z"


def test_first_innings_line_follows_the_batting_order_not_match_a():
    row = "3/11/2026,ODI,IND vs NZ,1st Innings u315.5,50 over Runline,PreMatch,Unders,1,1.85"
    tip = one(row, [fx("India", "New Zealand", "2026-11-03", bat_first="New Zealand")])
    assert (tip["pick"]["market"], tip["pick"]["team"], tip["pick"]["inn"]) == ("team_total_runs", "NZ", 1)
    tip = one(row, [fx("India", "New Zealand", "2026-11-03", bat_first="India")])
    assert (tip["pick"]["team"], tip["pick"]["inn"]) == ("IND", 1)
    tip = one(row, [])
    assert (tip["pick"]["market"], tip["pick"]["team"], tip["pick"]["inn"]) == ("first_innings_runs", "", 0)


def test_load_fixtures_reads_archive_schedule_and_toss(tmp_path):
    import csv
    import gzip
    import json

    day = tmp_path / "value_bets" / "archive" / "2026-11"
    day.mkdir(parents=True)
    (day / "2026-11-05-sydney-thunder-v-adelaide-strikers.json").write_text(json.dumps(
        {"match": "Sydney Thunder vs Adelaide Strikers", "start_utc": "2026-11-05T08:15:00Z"}))
    (tmp_path / "data" / "fixtures").mkdir(parents=True)
    (tmp_path / "data" / "fixtures" / "upcoming.csv").write_text(
        "start_utc,match_id,series,format,gender,team_a,team_b\n2026-11-06T04:40Z,x,s,T20,female,Perth Scorchers Women,Hobart Hurricanes Women\n")
    (tmp_path / "data" / "matches").mkdir(parents=True)
    with gzip.open(tmp_path / "data" / "matches" / "2026-11.csv.gz", "wt", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, ["date", "gender", "team_a", "team_b", "toss_winner", "toss_decision"])
        w.writeheader()
        w.writerow({"date": "2026-11-05", "gender": "male", "team_a": "India", "team_b": "New Zealand", "toss_winner": "India", "toss_decision": "field"})
    got = eg.load_fixtures({date(2026, 11, 5)}, root=tmp_path)
    assert {(f["a"], f["start"], f["female"], f.get("bat_first")) for f in got} == {
        ("Sydney Thunder", "2026-11-05T08:15:00Z", False, None),
        ("Perth Scorchers Women", "2026-11-06T04:40Z", True, None),
        ("India", "", False, "New Zealand"),
    }


def test_fixtures_are_read_only_for_rows_not_seen(monkeypatch):
    asked = []
    monkeypatch.setattr(eg, "load_fixtures", lambda days, root=eg.ROOT: asked.append(days) or [])
    tips, _ = eg.parse_rows(FIXTURE, since=date(2026, 11, 1))
    assert asked == [{date(2026, 11, 1), date(2026, 11, 2), date(2026, 11, 3)}]
    eg.parse_rows(FIXTURE, since=date(2026, 11, 1), seen={t["id"] for t in tips})
    assert asked[1] == {date(2026, 11, 2), date(2026, 11, 3)}  # only the dates of rows still unread (most sixes, a dual line)
    eg.parse_rows(HEAD + "5/11/2026,Football,SPA vs GER,Under 2.5 Goals,Goals,PreMatch,Unders,1,1.9\n", since=date(2026, 11, 1))
    assert len(asked) == 2  # nothing to time: no read


def test_total_fours_sixes_and_boundaries_are_match_markets_not_a_team():
    row = {"BET TYPE": "Fours/Sixes", "MATCH": "Alpha vs Beta", "ODDS": "1.9", "STAKE": "1"}
    for bet, market, line in (("Total fours o19.5", "match_total_fours", 19.5),
                              ("Total Sixes o8.5", "match_total_sixes", 8.5),
                              ("Total Boundaries o22.5", "match_total_boundaries", 22.5)):
        got = eg.map_bet({**row, "BET": bet})
        assert (got["market"], got["team"], got["line"], got["side"]) == (market, "", line, "over")


def test_a_dual_total_match_runs_cell_is_not_silently_given_one_of_its_lines():
    row = {"BET TYPE": "Total Match Runs", "MATCH": "Alpha vs Beta", "ODDS": "1.9", "STAKE": "1",
           "BET": "Total Match Runs o307.5/301.5"}
    assert eg.map_bet(row) is None


def fours(day: str) -> str:
    return f"{day}/12/2026,T20,OTG vs CANT,Total fours o24.5,Fours/Sixes,PreMatch,Overs,1,1.85,,,\n"


def test_a_row_says_every_date_the_sheet_lists_its_cells_on():
    (moved,), _ = eg.parse_rows(HEAD + fours("26"), fixtures=[])
    assert moved["sheet_days"] == ["20261226"]
    both, _ = eg.parse_rows(HEAD + fours("26") + fours("27"), fixtures=[])  # the same bet listed twice: two bets
    assert [t["sheet_days"] for t in both] == [["20261226", "20261227"]] * 2
    assert len({t["id"] for t in both}) == 2
    (late,), _ = eg.parse_rows(HEAD + fours("26") + fours("27"), since=date(2026, 12, 27), fixtures=[])
    assert late["sheet_days"] == ["20261226", "20261227"]  # a date before the floor is still listed


def test_the_cursor_forgets_a_date_the_sheet_dropped_so_a_date_put_back_is_sent_again():
    def read(csv_text, seen):
        return eg.fetch_tips(csv_text=csv_text, seen=seen, fixtures=[])

    (first,), seen = read(HEAD + fours("27"), set())
    (moved,), seen = read(HEAD + fours("26"), seen)
    assert moved["id"] != first["id"] and moved["sheet_days"] == ["20261226"]
    assert seen == {moved["id"]}
    (back,), seen = read(HEAD + fours("27"), seen)
    assert back["id"] == first["id"] and seen == {first["id"]}
    assert read("not the sheet\n", seen) == ([], seen)  # a bad read forgets nothing
