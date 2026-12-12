from copy import deepcopy

from value_bets import tips_parse, tips_settle

POST = ("Will Cover The Match 1 In Play Today 🏏\n"
        "I Also Have Taken A Pre Match Pick For This Match\n"
        "~ 1st Over Runs In Both The Innings Over 14.5 @ Evens (All The 4 Openers Are Aggressive So Worth A Try)\n#BBL16")
MARKET = tips_parse.FIRST_OVER_BOTH_INNINGS
TEAMS = ("Melbourne Renegades", "Perth Scorchers")


def opening_tape():
    def inn(team, first):
        return {"team": team, "overs": [{"over": 0, "deliveries": first}]}

    def ball(total=0, kind=None):
        return {"runs": {"total": total}, "extras": {kind: total} if kind else {}}

    return {"innings": [inn(TEAMS[0], [ball(4), ball(1, "wides"), ball(2, "noballs"), *[ball() for _ in range(5)]]),
                        inn(TEAMS[1], [ball(6), ball(2, "byes"), *[ball() for _ in range(4)]]),
                        {**inn(TEAMS[0], [ball(6) for _ in range(6)]), "super_over": True}]}


def test_parses_full_original_and_not_generic_total():
    pick = tips_parse.parse_tip_text(POST)
    assert (pick["kind"], pick["market"], pick["side"], pick["line"], pick["odds"], pick["inn"], pick["team"]) == (
        "fancy", MARKET, "over", 14.5, 2.0, 0, "")
    assert pick["intent"] == "tip" and not pick.get("match_a")
    under = tips_parse.parse_tip_text("First over runs in both innings under 15.5 @ 1.90")
    assert (under["market"], under["side"], under["line"], under["odds"]) == (MARKET, "under", 15.5, 1.9)
    assert (tips_parse.parse_tip_text("1st over runs under 9.5 @ 1.90") or {}).get("market") != MARKET
    assert (tips_parse.parse_tip_text("Total match runs over 315.5") or {}).get("market") != MARKET


def test_includes_extras_and_excludes_super_over_and_incomplete_tape():
    tape = opening_tape()
    score = {"bpo": 6, "innings": [{"team": team} for team in TEAMS]}
    assert tips_settle._opening_overs(tape, score) == 15
    for alter in (
        lambda doc: doc["innings"][0]["overs"][0]["deliveries"].pop(),
        lambda doc: doc["innings"][0]["overs"][0].update(over=1),
        lambda doc: doc["innings"][0].update(team=TEAMS[1]),
        lambda doc: doc["innings"][0]["overs"][0]["deliveries"][0].update(runs={}),
    ):
        broken = deepcopy(tape)
        alter(broken)
        assert tips_settle._opening_overs(broken, score) is None


def test_rereads_legacy_open_card_but_does_not_guess_fixture():
    row = {"id": "x:1", **tips_parse.parse_tip_text(POST), "posted_at": "2026-12-12T07:10:00Z", "market": "total",
           "status": "open", "text": POST}
    assert tips_settle.reread(row)["market"] == MARKET
    assert tips_settle.reread({**row, "status": "won"}) is None
    assert not any(k in tips_settle.reread(row) for k in ("match_a", "match_b", "match_key"))


def test_settles_only_unique_fixture_with_final_score_and_opening_tape():
    raw = "Melbourne Renegades vs Perth Scorchers\nFirst over runs in both innings over 14.5 @ Evens"
    tip = {**tips_parse.parse_tip_text(raw), "id": "x:1", "posted_at": "2026-12-12T07:10:00Z", "text": raw}
    fixture = {"match_id": "bbl1", "date": "2026-12-12", "match_type": "T20", "gender": "male",
               "team_a": TEAMS[0], "team_b": TEAMS[1], "result": "win"}
    innings = [{"team": t, "balls": 96, "runs": r} for t, r in zip(TEAMS, (125, 130), strict=True)]
    sc = {"fmt": 0, "overs": 20, "res": 0, "bpo": 6, "innings": innings, "first_over_runs": 15}
    def grade(t, score, fixtures=(fixture,)):
        return tips_settle.settle_one(t, [], list(fixtures), scorecard=lambda _: score)

    assert (grade(tip, sc)["status"], grade(tip, sc)["result_value"]) == ("won", 15)
    assert grade({**tip, "side": "under"}, sc)["status"] == "lost"
    assert grade({**tip, "match_a": "", "match_b": ""}, sc) is None
    assert grade(tip, sc, (fixture, {**fixture, "match_id": "same-day-rematch"})) is None
    assert grade(tip, sc, (fixture, {**fixture, "match_id": "next-day-rematch", "date": "2026-12-13"}))["result_value"] == 15
    for score in ({**sc, "dls": True}, {**sc, "overs": 18}, {**sc, "res": 2}, {**sc, "first_over_runs": None},
                  {**sc, "innings": innings[:1]}):
        assert grade(tip, score) is None


def test_canonical_scorecard_carries_exact_opening_total(tmp_path):
    import json
    import zipfile

    doc = opening_tape()
    doc["info"] = {"match_type": "T20", "dates": ["2026-12-12"], "teams": list(TEAMS), "overs": 20, "balls_per_over": 6,
                   "outcome": {"winner": TEAMS[1]}}
    for inn in doc["innings"]:
        for over in inn["overs"]:
            for ball in over["deliveries"]:
                ball.update(batter="A", non_striker="B", bowler="C")
                ball["runs"].update(batter=0, extras=0)
                if ball["extras"]:
                    ball["runs"]["extras"] = ball["runs"]["total"]
                else:
                    ball["runs"]["batter"] = ball["runs"]["total"]
    base = tmp_path / "base.zip"
    with zipfile.ZipFile(base, "w") as archive:
        archive.writestr("bb1.json", json.dumps(doc))
    with zipfile.ZipFile(base) as archive:
        score = tips_settle._scorecard({"match_id": "bb1"}, [], archive)
    assert score["first_over_runs"] == 15
    assert tips_settle._match_total(score, "first_over_runs", 14.5) == (15, False)
