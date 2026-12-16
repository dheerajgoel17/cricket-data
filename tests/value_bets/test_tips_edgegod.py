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
    tips, stats = eg.parse_rows(FIXTURE, since=date(2026, 11, 1))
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

    inn = by_text["1st Innings u315.5"]
    assert inn["pick"]["market"] == "team_total_runs"
    assert inn["pick"]["team"] == "IND"
    assert inn["pick"]["side"] == "under"
    assert inn["pick"]["inn"] == 1

    sess = by_text["DC over 48.5 in 6"]
    assert sess["pick"]["market"] == "overs_6"
    assert sess["pick"]["team"] == "DC"


def test_cursor_skips_seen_ids():
    tips, _ = eg.parse_rows(FIXTURE, since=date(2026, 11, 1))
    seen = {t["id"] for t in tips}
    again, stats = eg.parse_rows(FIXTURE, since=date(2026, 11, 1), seen=seen)
    assert again == []
    assert stats["duplicate"] >= 7
    assert stats["mapped"] == 0


def test_rows_before_since_excluded():
    tips, stats = eg.parse_rows(FIXTURE, since=date(2026, 11, 2))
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
    tips, seen = eg.fetch_tips(since=date(2026, 11, 1), csv_text=FIXTURE, diagnostics={})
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
