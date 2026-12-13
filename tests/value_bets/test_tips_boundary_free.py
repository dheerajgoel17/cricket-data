import copy

from value_bets import tips_ai, tips_parse, tips_poll, tips_repair, tips_settle

POST = "Total Boundaries Over Not 12\nPS vs MR\n5 units"
MARKET = "match_total_boundary_free_overs"


def test_tradecric_boundary_free_is_not_total_boundaries_or_overs():
    assert (tips_parse.parse_tip_text(POST) or {}).get("market") != MARKET
    parsed = tips_parse.parse_tip_text(tips_parse.tip_market_text(POST, "tc_edge"))
    assert (parsed["kind"], parsed["market"], parsed["side"], parsed["line"], parsed["odds"]) == (
        "fancy", MARKET, "under", 11.5, 2.0)
    assert tips_parse.parse_tip_text("Total boundaries under 40.5")["market"] == "match_total_boundaries"
    assert tips_parse.parse_tip_text("Total overs without a boundary 12 Not")["market"] == MARKET
    assert tips_ai.validate(POST, {"market": "match_total_boundaries", "line": "12", "side": "under"}) is None


def test_open_tradecric_reclassified_without_touching_closed_rows():
    row = {"id": "x:123", "status": "open", "tipster_key": "tc_edge", "text": POST,
           "kind": "fancy", "market": "match_total_overs", "side": "under", "line": 11.5, "odds": 2.0}
    result = tips_settle.reread(row)
    assert result["market"] == MARKET
    assert not {"line", "odds", "units"}.intersection(result)
    assert tips_settle.boundary_free_repair({**row, "status": "won", "result_value": None}, reopen_scored=True) is None
    assert tips_settle.boundary_free_repair({**row, "parent_id": "x:other"}) is None
    corrected = tips_settle.boundary_free_repair({**row, "status": "lost", "result_value": 40}, reopen_scored=True)
    assert corrected["status"] == "open" and corrected["result_value"] is None
    assert tips_settle.reread({**row, "status": "won"}) is None


def test_position_update_cannot_create_a_tip_from_the_embedded_quote():
    rows = tips_poll._read_rows({"tipster_key": "tc_edge"}, source="telegram", ext_id="tg:c:2",
                               text="Exited the position @ 1.37\nNZ Backed @ 2.15",
                               posted_at="2026-12-11T22:00:00Z", parent_id="tg:c:1")
    assert len(rows) == 1 and "pick" not in rows[0]
    assert tips_parse.cashout_odds(rows[0]["text"]) == 1.37
    assert tips_parse.cashout_odds("Exited the position\nNZ Backed @ 2.15") is None


def test_complete_tape_counts_overs_not_boundary_hits():
    def over(n, boundary):
        balls = [{"runs": {"batter": 0, "total": 0}} for _ in range(6)]
        if boundary:
            balls[0]["runs"] = {"batter": 4, "total": 4}
            balls[1]["runs"] = {"batter": 6, "total": 6}
        return {"over": n, "deliveries": balls}
    doc = {"innings": [{"team": team, "overs": [over(n, n < 15) for n in range(20)]} for team in ("A", "B")]}
    score = {"bpo": 6, "fmt": 0, "res": 0, "overs": 20,
             "innings": [{"team": team, "runs": 150, "balls": 120} for team in ("A", "B")]}
    assert tips_settle._boundary_free_overs(doc, score) == 10
    assert tips_settle._match_total({**score, "boundary_free_overs": 10}, "boundary_free_overs", 11.5) == (10, False)
    assert tips_settle._match_total({**score, "dls": True}, "boundary_free_overs", 11.5) == (None, True)
    assert tips_settle._match_total({**score, "overs": 18}, "boundary_free_overs", 11.5) == (None, True)
    partial = copy.deepcopy(doc)
    partial["innings"][0]["overs"][-1]["deliveries"].pop()
    assert tips_settle._boundary_free_overs(partial, score) is None
    unclear = copy.deepcopy(doc)
    unclear["innings"][0]["overs"][-1]["deliveries"][0]["runs"]["extras"] = 4
    assert tips_settle._boundary_free_overs(unclear, score) is None
    b = doc["innings"][0]["overs"][0]["deliveries"][2]
    b["runs"] = {"batter": 0, "extras": 5, "total": 5}
    b["extras"] = {"wides": 5}
    doc["innings"][0]["overs"][0]["deliveries"].append({"runs": {"batter": 0, "total": 0}})
    score["innings"][0]["runs"] += 5
    assert tips_settle._boundary_free_overs(doc, score) == 10


def test_boundary_free_normal_chase_and_revised_playing_conditions():
    def over(n, runs):
        return {"over": n, "deliveries": [{"runs": {"batter": x, "total": x}} for x in runs]}

    a = [over(n, [6, 4, 0, 0, 0, 0]) for n in range(20)]
    b = [over(n, [6, 6, 0, 0, 0, 0]) for n in range(17)] + [over(17, [4, 0, 0])]
    b[3] = over(3, [1, 0, 0, 0, 0, 0])
    doc = {"innings": [{"team": "A", "overs": a}, {"team": "B", "overs": b}]}
    score = {"bpo": 6, "fmt": 0, "res": 0, "overs": 20, "winner": "B",
             "innings": [{"team": "A", "runs": 200, "balls": 120, "wkts": 6},
                         {"team": "B", "runs": 197, "balls": 105, "wkts": 6}]}
    assert tips_settle._boundary_free_overs(doc, score) == 1
    score["boundary_free_overs"] = 1
    assert tips_settle._match_total(score, "boundary_free_overs", 11.5) == (None, False)
    doc["innings"][0]["overs"][0] = over(0, [6, 0, 0, 0, 0, 0])
    score["innings"][0]["runs"] = 196
    assert tips_settle._boundary_free_overs(doc, score) == 1
    assert tips_settle._match_total(score, "boundary_free_overs", 11.5) == (1, False)
    assert tips_settle._match_total({**score, "dls": True}, "boundary_free_overs", 11.5) == (None, True)
    assert tips_settle._match_total({**score, "overs": 18}, "boundary_free_overs", 11.5) == (None, True)
    assert tips_settle._match_total({**score, "res": 2}, "boundary_free_overs", 11.5) == (None, False)
    b[-1] = over(17, [2, 1, 1])
    assert tips_settle._boundary_free_overs(doc, score) == 2  # a played partial over counts too
    b[-1] = over(17, [4, 0])
    assert tips_settle._boundary_free_overs(doc, score) is None  # missing ball


def test_linked_receipt_must_match_the_fixture_innings_and_action():
    pick = {"market": "overs_10", "side": "under", "line": 84.5, "team": "PS", "match_a": "PS", "match_b": "MR",
            "inn": 1, "action": "back"}
    parent = {"pick": pick}
    assert tips_poll.drop_receipts([{"pick": pick}], [parent]) == []
    for change in ({"inn": 2}, {"action": "lay"}, {"match_b": "BH"}):
        other = {"pick": {**pick, **change}}
        assert tips_poll.drop_receipts([other], [parent]) == [other]


def test_sixes_market_lines_do_not_include_fixture_in_team():
    for text, market, team in (
        ("MI Emirates Total Sixes Over 7.5", "team_total_sixes", "MI Emirates"),
        ("Match Sixes Over 15.5", "match_total_sixes", ""),
        ("Total Sixes Over 15.5", "match_total_sixes", ""),
    ):
        p = tips_parse.parse_tip_text("SW v MIE\n" + text)
        assert (p["market"], p["team"], p["match_a"], p["match_b"]) == (market, team, "SW", "MIE")
    assert tips_settle._team_match("MIE", ("MI Emirates", "Sharjah Warriorz"), False) == "MI Emirates"


def test_sixes_through_canonical_match_without_ball_zip(monkeypatch, tmp_path):
    canonical = {"match_id": "1557468", "team_a": "MI Emirates", "team_b": "Sharjah Warriorz",
                 "date": "2026-12-11", "match_type": "T20", "gender": "male", "result": "win",
                 "winner": "Sharjah Warriorz", "source": "cricsheet", "balls_per_over": 6}
    report = {**canonical, "match_id": "crex-14SG", "source": "crex",
              "innings": [{"team": "MI Emirates", "runs": 166, "wickets": 8, "balls": 120, "sixes": 6},
                          {"team": "Sharjah Warriorz", "runs": 167, "wickets": 4, "balls": 116, "sixes": 10}]}

    class TestStore:
        def __init__(self, root):
            self.root = root

        def read(self, kind, month):
            if month != "2026-12":
                return []
            if kind == "players":
                return [{"date": canonical["date"], "match_id": canonical["match_id"], "team": i["team"],
                         "balls": i["balls"], "runs": i["runs"], "fours": 0, "sixes": i["sixes"]} for i in report["innings"]]
            return [canonical] if kind == "matches" else []

        def days_by_match(self):
            return {}

    monkeypatch.setattr(tips_settle, "Store", TestStore)
    monkeypatch.setattr(tips_settle, "pending_provisional", lambda store: [])
    monkeypatch.setattr(tips_settle, "_provisional_docs", lambda store: [report])
    tips = [{"id": str(i), "posted_at": "2026-12-11T14:00:00Z", **tips_parse.parse_tip_text("SW v MIE\n" + text)}
            for i, text in enumerate(("MI Emirates Total Sixes Over 7.5", "Match Sixes Over 15.5"))]
    def grade():
        return [(i, row["status"], row["result_value"]) for i, row in tips_settle.settlement_patches(tips, tmp_path, tmp_path)]
    assert grade() == [("0", "lost", 6), ("1", "won", 16)]
    report["gender"] = "female"
    assert grade() == []


def test_void_and_straight_loss_caption_never_submit_a_quoted_position():
    original = "BAN W 20 Over Runs 148 Yes"
    assert tips_parse.parse_tip_text(original)["intent"] == "tip"
    for summary in ("Straight loss. Expected them to score around 85 in 10 overs", "Void"):
        text = summary + "\n" + original
        assert tips_poll._read_rows({"tipster_key": "tc_edge"}, source="twitter", ext_id="x:2", text=text) == []


def test_holder_pp_yes_is_a_performance_market_and_needs_a_number():
    pick = tips_parse.parse_tip_text("WI v NZ\nJason Holder PP Yes 52")
    assert (pick["kind"], pick["player_name"], pick["stat"], pick["line"]) == ("prop", "Jason Holder", "points", 51.5)
    assert not (tips_parse.parse_tip_text("Jason Holder PP Yes") or {}).get("line")


def test_weather_void_is_scoped_to_the_verified_innings_and_market():
    fixture = {"match_id": "1539521", "date": "2026-12-10", "match_type": "T20", "gender": "female"}
    score = {"bpo": 6, "innings": [{"team": "New Zealand Women", "balls": 120}, {"team": "Bangladesh Women", "balls": 114}]}
    assert tips_settle._confirmed_rain_cut(fixture, score, "Bangladesh Women", 20)
    assert not tips_settle._confirmed_rain_cut(fixture, score, "Bangladesh Women", 19)
    assert not tips_settle._confirmed_rain_cut(fixture, score, "New Zealand Women", 20)
    assert not tips_settle._confirmed_rain_cut({**fixture, "match_id": "rematch"}, score, "Bangladesh Women", 20)


def test_holder_repair_does_not_infer_source_or_accept_rematch():
    tip = {"posted_at": "2026-12-09T12:51:55+00:00", "tipster_name": "Rocking Bets", "kind": "prop",
           "stat": "runs", "status": "lost", "side": "over", "line": 29.5, "result_value": 7,
           "match_a": "Sharjah Warriorz", "match_b": "Abu Dhabi Knight Riders",
           "text": "Holder player performance 30 yes"}
    assert tips_repair.holder_candidate(tip)
    assert not tips_repair.holder_candidate({**tip, "text": "Holder runs 30 yes"})
    assert not tips_repair.holder_candidate({**tip, "posted_at": "2026-12-12T12:51:55+00:00"})


def test_bbl_opener_suffix_does_not_become_part_of_the_team_name():
    text = "Total Boundaries Over Not 12\nPS v MR BBL Opener\n5 units"
    parsed = tips_parse.parse_tip_text(tips_parse.tip_market_text(text, "tc_edge"))
    tip = {**parsed, "text": text, "posted_at": "2026-12-11T17:58:00Z"}
    match = {"match_id": "1545498", "date": "2026-12-12", "source": "cricsheet", "match_type": "T20",
             "gender": "male", "team_a": "Melbourne Renegades", "team_b": "Perth Scorchers",
             "event": "Big Bash League", "result": "win"}
    def scorecard(_):
        return {"fmt": 0, "bpo": 6, "overs": 20, "res": 0, "boundary_free_overs": 13,
                "winner": match["team_b"], "innings": [
                    {"team": match["team_a"], "balls": 120, "wkts": 6, "runs": 163},
                    {"team": match["team_b"], "balls": 105, "wkts": 6, "runs": 164}]}

    assert (parsed["match_a"], parsed["match_b"]) == ("PS", "MR BBL Opener")
    out = tips_settle.settle_one(tip, [], [match], scorecard=scorecard)
    assert (out["status"], out["result_value"], out["match_b"]) == ("lost", 13, "Perth Scorchers")
    legacy = {**tip, "match_a": None, "match_b": None, "match_key": "PS v MR BBL Opener"}
    assert tips_settle.settle_one(legacy, [], [match], scorecard=scorecard)["status"] == "lost"

    for impostor in (
        {**match, "gender": "female"},
        {**match, "event": "Other competition"},
        {**match, "date": "2026-12-13"},
    ):
        assert tips_settle.settle_one(tip, [], [impostor], scorecard=scorecard) is None
    assert tips_settle.settle_one(tip, [], [match, {**match, "match_id": "different"}], scorecard=scorecard) is None
    assert tips_settle.settle_one({**tip, "match_b": "XX BBL Opener"}, [], [match], scorecard=scorecard) is None
