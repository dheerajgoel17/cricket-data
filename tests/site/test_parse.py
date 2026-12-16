import synth
from synth import D, doc, pid, scripted, to_overs

from cricket_site.parse import FORMAT_NAMES, parse_match, qualifies


def _rows(m, kind="bat"):
    return {(r["pid"], r["inn"]): r for r in m[kind]}


def test_scripted_innings_numbers():
    st = {"A1": dict(runs=15, f4=2, f6=1, out=True), "A2": dict(runs=2, out=True, kind="run out"),
          "A3": dict(runs=0, out=False), "A4": dict(runs=0, out=False)}
    inn = scripted("X", ["A1", "A2", "A3", "A4"], st, ["B1", "B2"], pad_to=120)
    other = scripted("Y", ["C1", "C2"], {"C1": dict(runs=0), "C2": dict(runs=0)}, ["B1"], pad_to=120)
    m = parse_match("m1", doc("2024-01-01", ("X", "Y"), [inn, other]))
    bat = _rows(m)
    a1, a2 = bat[(pid("A1"), 1)], bat[(pid("A2"), 1)]
    assert (a1["r"], a1["f"], a1["s"], a1["b"], a1["o"], a1["k"]) == (15, 2, 1, 2 + 1 + 15 - 8 - 6, 1, 1)
    assert (a2["r"], a2["o"], a2["k"]) == (2, 2, 7)  # run out
    assert m["q"] == 1 and m["fmt"] == 0 and m["first"] == "X"
    i0 = m["innings"][0]
    assert (i0["runs"], i0["wkts"], i0["f4"], i0["f6"], i0["ts"], i0["tops"]) == (17, 2, 2, 1, 15, [pid("A1")])
    assert i0["nsd"] == 1  # A2's 2; zero scores are not single digits
    assert m["innings"][0]["bat"][pid("A1")]["tb"] == 1 and m["innings"][0]["bat"][pid("A1")]["mt"] == 1


def test_bowler_credit_penalty_wides_and_retirements():
    ds = [
        D("A1", "A2", "B1", 4),
        D("A1", "A2", "B1", 0, extras={"wides": 1}),                 # wide: not a ball faced, 1 run conceded
        D("A1", "A2", "B1", runs=2, extras={"noballs": 1}),       # no-ball: faced, 3 conceded, not legal
        D("A1", "A2", "B1", 0, extras={"byes": 2}),                  # byes: not charged to the bowler
        D("A1", "A2", "B1", 0, extras={"penalty": 5}),               # penalty runs count (team + bowler, as in data/players)
        D("A1", "A2", "B2", 0, wickets=[{"player_out": "A2", "kind": "retired hurt"}]),   # not a wicket
        D("A1", "A3", "B2", 0, wickets=[{"player_out": "A1", "kind": "run out"}]),         # wicket, not the bowler's
        D("A3", "A4", "B2", 0, wickets=[{"player_out": "A3", "kind": "caught"}]),
    ]
    inn = {"team": "X", "overs": [{"over": 0, "deliveries": ds}]}
    super_over = {"team": "Y", "super_over": True, "overs": [{"over": 0, "deliveries": [D("C1", "C2", "B1", 6)]}]}
    m = parse_match("m", doc("2024-01-01", ("X", "Y"), [inn, super_over]))
    assert len(m["innings"]) == 1  # super over ignored
    b1, b2 = _rows(m, "bowl")[(pid("B1"), 1)], _rows(m, "bowl")[(pid("B2"), 1)]
    assert (b1["rc"], b1["bb"], b1["w"]) == (4 + 1 + 3 + 5, 3, 0)
    assert (b2["w"], b2["bb"]) == (1, 3)   # only the catch counts
    i0 = m["innings"][0]
    assert i0["wkts"] == 2 and i0["runs"] == 4 + 1 + 3 + 2 + 5   # retired hurt is not a wicket; penalty counts in the total
    assert i0["ex"] == 1 + 1 + 2 + 5 and i0["ro"] == 1  # wides + no-ball extra + byes + penalty; one run out
    assert i0["fow"] == [15, 15]  # the penalty precedes the run out and catch
    assert i0["fowb"] == [5, 6]  # legal balls at each fall (wide was not legal; no-ball was not)
    assert b2["kd"] == [0, 1, 0, 0, 0, 0]  # the catch is KINDS[2] → kd slot 1
    assert b1["kd"] == [0, 0, 0, 0, 0, 0]
    assert i0["mw"] == 1 and m["mw"] == 1  # B2's catch is the only bowler wicket
    a1 = _rows(m)[(pid("A1"), 1)]
    assert (a1["r"], a1["b"]) == (6, 6)      # the wide is not a ball faced; the no-ball, byes and penalty ball are
    assert _rows(m)[(pid("A2"), 1)]["k"] == 0  # retired hurt is not dismissed


def test_partnerships_who_is_out_first():
    st = {"A1": dict(runs=10, out=True), "A2": dict(runs=20, out=True), "A3": dict(runs=0, out=False),
          "A4": dict(runs=0, out=False)}
    inn = scripted("X", ["A1", "A2", "A3", "A4"], st, ["B1"], pad_to=60)
    m = parse_match("m", doc("2024-01-01", ("X", "Y"), [inn, {"team": "Y", "overs": []}]))
    parts = m["innings"][0]["parts"]
    p1 = parts[0]
    a, b = sorted([pid("A1"), pid("A2")])
    assert (p1["a"], p1["b"]) == (a, b) and p1["open"] == 1 and p1["w"] == 1 and p1["runs"] == 10
    assert p1["x"] == (1 if pid("A1") == a else 2)  # A1 is out first
    assert parts[1]["open"] == 0 and parts[1]["w"] == 2 and parts[1]["runs"] == 20
    assert parts[-1]["x"] == 0  # the unbroken last stand


def test_market_bands_and_validity():
    st = {"A": dict(runs=30), "B": dict(runs=49, out=True), "C": dict(runs=50, out=True), "D": dict(runs=99, out=True),
          "E": dict(runs=100, out=True), "F": dict(runs=9, out=True), "G": dict(runs=0, out=True), "H": dict(runs=0, out=False),
          "I": dict(runs=0, out=False)}
    order = ["B", "C", "D", "E", "F", "G", "A", "H", "I"]
    st["B"]["out"] = st["C"]["out"] = st["D"]["out"] = st["E"]["out"] = st["F"]["out"] = st["G"]["out"] = True
    st["A"]["out"] = True
    a = scripted("X", order, st, ["Z"], pad_to=240 if False else 120)
    b = scripted("Y", ["P", "Q"], {"P": dict(runs=0), "Q": dict(runs=0)}, ["Z"], pad_to=96)
    m = parse_match("m", doc("2024-01-01", ("X", "Y"), [a, b]))
    i0 = m["innings"][0]
    assert (i0["n30"], i0["n50"], i0["n100"], i0["n10"], i0["nsd"], i0["nduck"]) == (2, 2, 1, 5, 1, 1)
    assert m["q"] == 1  # exactly 96 balls in the second innings is enough (80% of 120)
    short = scripted("Y", ["P", "Q"], {"P": dict(runs=0), "Q": dict(runs=0)}, ["Z"], pad_to=95)
    m2 = parse_match("m", doc("2024-01-01", ("X", "Y"), [a, short]))
    assert m2["q"] == 0  # one ball short: void


def test_card_market_aggregates_maidens_balls_hundreds_and_highest_stand():
    """The book markets the card carries: maidens from completed overs (byes are not the bowler's), most balls, 50-ball batters, 100-run bowlers and the highest stand (unbroken counts)."""
    overs = []
    for o in range(10):
        overs.append({"over": o, "deliveries": [D("A1", "A2", "B1", 6 if o < 3 else 0) for _ in range(6)]})
    inn = {"team": "X", "overs": overs}
    m = parse_match("card-aggs", doc("2024-01-01", ("X", "Y"), [inn, {"team": "Y", "overs": []}]))
    i0 = m["innings"][0]
    assert (i0["runs"], i0["wkts"]) == (108, 0)
    assert (i0["mb"], i0["b50"], i0["b100"], i0["md"], i0["mp"]) == (60, 1, 1, 7, 108)
    # a wicket splits the stand: 10 then 98, so the highest is 98 (and the unbroken stand still counts)
    wk = D("A1", "A2", "B1", 0, wickets=[{"player_out": "A1", "kind": "bowled"}])
    overs2 = [{"over": 0, "deliveries": [D("A1", "A2", "B1", 1) for _ in range(5)] + [wk]},
              {"over": 1, "deliveries": [D("A3", "A2", "B1", 1) for _ in range(6)]},
              {"over": 2, "deliveries": [D("A3", "A2", "B1", 0) for _ in range(6)]}]
    m2 = parse_match("card-agg-w", doc("2024-01-01", ("X", "Y"), [{"team": "X", "overs": overs2}, {"team": "Y", "overs": []}]))
    i1 = m2["innings"][0]
    assert i1["mp"] == i1["runs"] - 5 and i1["fow"] == [5]


def test_void_rules_odi_hundred_and_test():
    full = lambda n: {"balls": n}  # noqa: E731
    odi = {"fmt": 1, "overs": 50, "bpo": 6, "innings": [full(240), full(239)], "res": 0, "days": 1}
    assert qualifies(odi) == 0
    odi["innings"][1] = full(240)
    assert qualifies(odi) == 1
    hundred = {"fmt": 3, "overs": 20, "bpo": 5, "innings": [full(80), full(80)], "res": 0, "days": 1}
    assert qualifies(hundred) == 1
    hundred["innings"][1] = full(79)
    assert qualifies(hundred) == 0
    # Tests: a result is enough; a draw needs 300 overs (5-day) / 200 (4-day)
    test = {"fmt": 2, "overs": 0, "bpo": 6, "innings": [full(6 * 150), full(6 * 149)], "res": 3, "days": 5}
    assert qualifies(test) == 0
    test["innings"][1] = full(6 * 150)
    assert qualifies(test) == 1
    test.update(res=3, days=4, innings=[full(6 * 100), full(6 * 100)])
    assert qualifies(test) == 1
    test.update(res=0, innings=[full(6 * 10)])
    assert qualifies(test) == 1  # a result always counts


def test_natural_endings_are_complete_and_only_a_cut_short_match_is_void():
    inn = lambda team, balls, wkts: {"team": team, "balls": balls, "wkts": wkts}  # noqa: E731
    t20 = lambda *innings, **kw: {"fmt": 0, "overs": 20, "bpo": 6, "innings": list(innings), "res": 0, "days": 1, "winner": "Y", **kw}  # noqa: E731
    # Y chases 136 and gets there in 81 balls (13.3 overs, 67%): the target was reached, so nothing was lost
    assert qualifies(t20(inn("X", 120, 6), inn("Y", 81, 1))) == 1
    # the chase falls short and the side is all out in 81 balls: also a natural end
    assert qualifies(t20(inn("X", 120, 6), inn("Y", 81, 10), winner="X")) == 1
    # a side all out in 14 overs, the chase done in 12: both innings complete
    assert qualifies(t20(inn("X", 84, 10), inn("Y", 72, 2))) == 1
    # a chase left at 81 balls with wickets in hand and no win (rain stopped it): void
    assert qualifies(t20(inn("X", 120, 6), inn("Y", 81, 4), winner="X")) == 0
    # the same chase won, but on a DLS target: the weather cut it, so it is void
    assert qualifies(t20(inn("X", 120, 6), inn("Y", 81, 1), dls=1)) == 0
    # a first innings stopped at 81 balls, 6 down, is short whatever happens next
    assert qualifies(t20(inn("X", 81, 6), inn("Y", 60, 1))) == 0
    # no result: nothing was won by chasing
    assert qualifies(t20(inn("X", 120, 6), inn("Y", 81, 1), res=2, winner="")) == 0


def test_a_weather_adjusted_result_is_flagged_and_an_ordinary_one_is_not():
    a = scripted("X", ["A", "B"], {"A": dict(runs=5), "B": dict(runs=0)}, ["Z"], pad_to=120)
    b = scripted("Y", ["P", "Q"], {"P": dict(runs=0), "Q": dict(runs=0)}, ["Z"], pad_to=120)
    plain = doc("2024-01-01", ("X", "Y"), [a, b])
    assert parse_match("m", plain)["dls"] == 0
    plain["innings"][1]["target"] = {"overs": 20, "runs": 6}  # a normal chase carries its target over the full 20
    assert parse_match("m", plain)["dls"] == 0
    plain["innings"][1]["target"] = {"overs": 15, "runs": 5}  # set over fewer overs: weather
    assert parse_match("m", plain)["dls"] == 1
    plain["innings"][1].pop("target")
    plain["info"]["outcome"]["method"] = "D/L"
    assert parse_match("m", plain)["dls"] == 1


def test_hundred_and_first_class_are_their_own_formats():
    inn = scripted("X", ["A", "B"], {"A": dict(runs=1), "B": dict(runs=0)}, ["Z"], pad_to=100)
    d = doc("2024-08-01", ("X", "Y"), [inn], mtype="T20", bpo=5)
    assert parse_match("h", d)["fmt"] == 3
    first_class = parse_match("f", doc("2024-08-01", ("X", "Y"), [inn], mtype="MDM"))
    assert FORMAT_NAMES[first_class["fmt"]] == "FC"  # never counted as a Test
    assert synth.make_dataset()[1]["t20"][0]["id"] == "t20_00"


def test_t10_and_60_over_are_their_own_formats_and_void_at_80_percent():
    inn = scripted("X", ["A", "B"], {"A": dict(runs=1), "B": dict(runs=0)}, ["Z"], pad_to=60)
    t10 = parse_match("t10", doc("2024-08-01", ("X", "Y"), [inn], mtype="T20", overs=10, event="Abu Dhabi T10"))
    assert t10["fmt"] == 4
    o60 = parse_match("o60", doc("2024-08-01", ("X", "Y"), [inn], mtype="ODI", overs=60, event="60-over Cup"))
    assert o60["fmt"] == 5
    full = lambda n: {"balls": n}  # noqa: E731
    short_t10 = {"fmt": 4, "overs": 10, "bpo": 6, "innings": [full(48), full(47)], "res": 0, "days": 1}
    assert qualifies({"fmt": 4, "overs": 10, "bpo": 6, "innings": [full(48), full(48)], "res": 0, "days": 1}) == 1
    assert qualifies(short_t10) == 0  # 47 < 80% of 60
    assert qualifies({"fmt": 5, "overs": 60, "bpo": 6, "innings": [full(288), full(288)], "res": 0, "days": 1}) == 1
    assert qualifies({"fmt": 5, "overs": 60, "bpo": 6, "innings": [full(288), full(287)], "res": 0, "days": 1}) == 0


def test_playing_xi_includes_players_who_never_reached_the_crease():
    st = {"A": dict(runs=5, out=True), "B": dict(runs=0, out=False), "C": dict(runs=0, out=False)}
    a = scripted("X", ["A", "B", "C"], st, ["Z"], pad_to=60)
    b = scripted("Y", ["P", "Q"], {"P": dict(runs=0), "Q": dict(runs=0)}, ["Z"], pad_to=60)
    m = parse_match("m", doc("2024-01-01", ("X", "Y"), [a, b], xi_extra={"X": ["Benched DNB"]}))
    assert pid("Benched DNB") in m["xi"]            # named in the XI ...
    assert pid("Benched DNB") not in {r["pid"] for r in m["bat"]}   # ... but no batting row: a void bet


def test_squad_quality_flags_unreliable_xi_lists():
    from cricket_site.parse import squad_quality
    assert squad_quality([11, 11]) == 1 and squad_quality([12, 11]) == 1 and squad_quality([13, 13]) == 1   # impact subs named
    assert squad_quality([11]) == 0 and squad_quality([]) == 0                                              # list missing
    assert squad_quality([11, 8]) == 0 and squad_quality([15, 11]) == 0                                    # half a scorecard / a whole squad
    assert squad_quality([10, 10], lo=10) == 1 and squad_quality([9, 11], lo=10) == 0                       # scraped squads are stricter


def test_fielding_credits_catches_stumpings_and_a_caught_and_bowled_go_to_the_fielding_side():
    w = lambda out, kind, *names: [{"player_out": out, "kind": kind, "fielders": [{"name": n} for n in names]}]  # noqa: E731
    ds = [D("A1", "A2", runs=1), D("A1", "A2", wickets=w("A1", "caught", "C1")), D("A2", "A3", wickets=w("A2", "stumped", "C2")),
          D("A3", "A4", bowl="B1", wickets=w("A3", "caught and bowled", "B1")), D("A4", "A5", bowl="B1", wickets=[{"player_out": "A4", "kind": "caught and bowled"}]),
          D("A5", "A6", wickets=w("A5", "caught", "C1")), D("A6", "A7", wickets=w("A6", "run out", "C2")), D("A7", "A8", wickets=[{"player_out": "A7", "kind": "retired hurt"}])]
    inn = {"team": "X", "overs": to_overs(ds + [D("A8", "A9") for _ in range(120)], ["B1"])}
    other = scripted("Y", ["C1", "C2", "C3"], {"C1": dict(runs=0), "C2": dict(runs=0), "C3": dict(runs=0)}, ["B1"], pad_to=120)
    m = parse_match("f1", doc("2024-01-01", ("X", "Y"), [inn, other], xi_extra={"Y": ["C1", "C2", "C3"]}))  # the fielders are named in the registry
    fld = {r["pid"]: r for r in m["fld"]}
    assert (fld[pid("C1")]["ct"], fld[pid("C1")]["st"]) == (2, 0)  # two catches
    assert (fld[pid("C2")]["ct"], fld[pid("C2")]["st"]) == (0, 1)  # a stumping; the run out gives him nothing
    assert (fld[pid("B1")]["ct"], fld[pid("B1")]["st"]) == (2, 0)  # a caught and bowled, with or without the fielder listed, is the bowler's catch
    assert {r["team"] for r in m["fld"]} == {"Y"} and {r["opp"] for r in m["fld"]} == {"X"} and {r["inn"] for r in m["fld"]} == {1}
    assert [i["wk"] for i in m["innings"]] == [1, 0]  # the keeper-dismissals history counts stumpings (not the keeper's catches)


def test_over_tape_is_cumulative_runs_after_each_completed_over():
    """Session / first-over markets: 6 ones in over 1, 6 fours in over 2 → tape [6, 30]. A 3-ball last over is not a checkpoint."""
    ones = [D("A1", "A2", "B1", 1) for _ in range(6)]
    fours = [D("A1", "A2", "B1", 4) for _ in range(6)]
    tail = [D("A1", "A2", "B1", 1) for _ in range(3)]  # over 3 started, not completed
    inn = {"team": "X", "overs": [
        {"over": 0, "deliveries": ones}, {"over": 1, "deliveries": fours}, {"over": 2, "deliveries": tail}]}
    other = {"team": "Y", "overs": []}
    m = parse_match("ov", doc("2024-01-01", ("X", "Y"), [inn, other]))
    i0 = m["innings"][0]
    assert i0["ov"] == [6, 30] and i0["runs"] == 6 + 24 + 3 and i0["ho"] == 24


def test_fowb_is_legal_balls_at_each_wicket():
    """Worm markers: fowb tracks legal balls when the wicket fell (parallel to fow runs)."""
    ones = [D("A1", "A2", "B1", 1) for _ in range(6)]
    # seventh legal ball: A1 out caught → fow runs=7, fowb=7
    fall = [D("A1", "A2", "B1", 1, wickets=[{"player_out": "A1", "kind": "caught", "fielders": [{"name": "C1"}]}])]
    rest = [D("A3", "A2", "B1", 0) for _ in range(5)]
    inn = {"team": "X", "overs": [
        {"over": 0, "deliveries": ones},
        {"over": 1, "deliveries": fall + rest}]}
    m = parse_match("fowb", doc("2024-01-01", ("X", "Y"), [inn, {"team": "Y", "overs": []}]))
    i0 = m["innings"][0]
    assert i0["fow"] == [7] and i0["fowb"] == [7]


def test_t20_batter_phases_are_hand_computed_and_a_test_has_none():
    """6 PP overs of ones (36), then over 7 of fours (24). Death never starts → zeros, shown as no sample."""
    pp = [D("A1", "A2", "B1", 1) for _ in range(36)]
    mid = [D("A1", "A2", "B1", 4) for _ in range(6)]
    inn = {"team": "X", "overs": to_overs(pp + mid, ["B1"])}
    other = {"team": "Y", "overs": to_overs([D("C1", "C2", "A1") for _ in range(6)], ["A1"])}
    m = parse_match("ph", doc("2024-01-01", ("X", "Y"), [inn, other]))
    a1 = m["innings"][0]["bat"][pid("A1")]
    assert a1["ph"] == [[36, 36, 0, 0], [24, 6, 6, 0], [0, 0, 0, 0]]
    assert m["innings"][0]["ov"][-1] == 60
    test_m = parse_match("ph-t", doc("2024-01-01", ("X", "Y"), [inn, other], mtype="Test"))
    assert test_m["innings"][0]["bat"][pid("A1")]["ph"] is None


def test_officials_and_reviews_resolve_registry_ids_and_match_extras():
    """On-field / TV officials resolve via registry; a delivery review keeps decision + optional umpire's call; LBW and extras tally."""
    people = {n: pid(n) for n in ("A1", "A2", "B1", "Ump A", "Ump B", "TV U", "Ref R", "Unknown")}
    ds = [
        D("A1", "A2", "B1", 0, extras={"wides": 1}),
        D("A1", "A2", "B1", 0, extras={"noballs": 1}),
        D("A1", "A2", "B1", 0, wickets=[{"player_out": "A1", "kind": "lbw"}],
          ),
    ]
    # attach a review on the LBW ball
    ds[2] = {**ds[2], "review": {"by": "X", "umpire": "Ump A", "batter": "A1", "decision": "struck down", "umpires_call": True, "type": "wicket"}}
    ds.append({**D("A2", "A1", "B1", 0, wickets=[{"player_out": "A2", "kind": "bowled"}]),
               "review": {"by": "Y", "umpire": "Ump B", "batter": "A2", "decision": "upheld"}})
    inn = {"team": "X", "overs": [{"over": 0, "deliveries": ds}]}
    other = {"team": "Y", "overs": []}
    d = doc("2024-06-01", ("X", "Y"), [inn, other], people=people)
    d["info"]["officials"] = {
        "umpires": ["Ump A", "Ump B", "Missing Name"],
        "tv_umpires": ["TV U"],
        "reserve_umpires": [],
        "match_referees": ["Ref R"],
    }
    m = parse_match("um1", d)
    assert m["umpires"] == [pid("Ump A"), pid("Ump B")]
    assert m["tv_umpires"] == [pid("TV U")] and m["match_referees"] == [pid("Ref R")]
    assert m["wides"] == 1 and m["noballs"] == 1 and m["lbw"] == 1 and m["bwk"] == 2
    assert m["balls"] == 2  # wide and no-ball are not legal; LBW and bowled are
    assert len(m["reviews"]) == 2
    r0 = m["reviews"][0]
    assert r0["umpire"] == pid("Ump A") and r0["decision"] == 0 and r0["umpires_call"] is True and r0["batter"] == pid("A1")
    assert m["reviews"][1]["decision"] == 1 and m["reviews"][1]["umpires_call"] is None
    # no officials block → empty official lists (reviews still come from deliveries when present)
    bare = doc("2024-06-01", ("X", "Y"), [inn, other], people=people)
    m2 = parse_match("um2", bare)
    assert m2["umpires"] == [] and m2["tv_umpires"] == [] and len(m2["reviews"]) == 2
    # deliveries without review → reviews list empty
    plain = doc("2024-06-01", ("X", "Y"), [
        {"team": "X", "overs": [{"over": 0, "deliveries": [D("A1", "A2", "B1", 1)]}]},
        {"team": "Y", "overs": []},
    ], people=people)
    assert parse_match("um3", plain)["reviews"] == []


def test_progression_is_runs_after_10_20_30_50_75_100_150_balls_faced_and_none_before_he_got_there():
    """A1: 4, 4, 6 then twenty singles (23 balls; two wides do not count as balls faced): 21 after 10, 31 after 20, never faced 30. A4 faces the 94 dot-ball padding: 0 at 10 to 75, never 100."""
    st = {"A1": dict(runs=34, f4=2, f6=1, out=True, wides=2), "A2": dict(runs=3, out=True), "A3": dict(runs=0, out=False), "A4": dict(runs=0, out=False)}
    inn = scripted("X", ["A1", "A2", "A3", "A4"], st, ["B1", "B2"], pad_to=120)
    other = scripted("Y", ["C1", "C2"], {"C1": dict(runs=0), "C2": dict(runs=0)}, ["B1"], pad_to=120)
    bat = _rows(parse_match("pr", doc("2024-01-01", ("X", "Y"), [inn, other])))
    assert bat[(pid("A1"), 1)]["pr"] == [21, 31, None, None, None, None, None]
    assert bat[(pid("A2"), 1)]["pr"] == [None] * 7  # three balls: out before ten
    assert bat[(pid("A4"), 1)]["pr"] == [0, 0, 0, 0, 0, None, None]


def test_chase_target_runs():
    """Base innings.target.runs is published as tg; bat-first stays None."""
    a = scripted("X", ["A1", "A2"], {"A1": dict(runs=50, out=True), "A2": dict(runs=10, out=False)}, ["B1"], pad_to=60)
    b = scripted("Y", ["C1", "C2"], {"C1": dict(runs=40, out=False), "C2": dict(runs=0, out=False)}, ["B1"], pad_to=60)
    b["target"] = {"runs": 61, "overs": 20}
    m = parse_match("m", doc("2024-06-01", ("X", "Y"), [a, b], winner="Y"))
    assert m["innings"][0].get("tg") is None
    assert m["innings"][1]["tg"] == 61


def test_matchup_pace_spin_and_hand_from_lookups():
    """style_of / hand_of fill mw / bw; unknown style is skipped (never guessed)."""
    from cricket_site.parse import pack_mw, style_bucket

    assert style_bucket("RF") == "pace" and style_bucket("OB") == "spin" and style_bucket("") is None
    ds = [
        D("A1", "A2", "Pace1", 4),
        D("A1", "A2", "Pace1", 1),
        D("A1", "A2", "Spin1", 6),
        D("A1", "A2", "Spin1", 0),
        D("A1", "A2", "Unk1", 2),  # unknown style: excluded from pace/spin
        D("A1", "A2", "Pace1", 0, wickets=[{"player_out": "A1", "kind": "bowled"}]),
    ]
    inn = {"team": "X", "overs": [{"over": 0, "deliveries": ds}]}
    people = {n: pid(n) for n in ("A1", "A2", "Pace1", "Spin1", "Unk1")}
    styles = {pid("Pace1"): "RF", pid("Spin1"): "OB"}  # Unk1 missing
    hands = {pid("A1"): "LHB"}
    m = parse_match("m", doc("2024-01-01", ("X", "Y"), [inn], people=people),
                    style_of=lambda i: styles.get(i, ""), hand_of=lambda i: hands.get(i, ""))
    a1 = _rows(m)[(pid("A1"), 1)]
    assert a1["mw"] is not None
    pace, spin = a1["mw"]
    assert pace[0] == 5 and pace[1] == 3 and pace[2] == 1  # r,b,out vs pace (4+1+0)
    assert spin[0] == 6 and spin[1] == 2 and spin[2] == 0
    # Unk1's 2 runs are not in either bucket
    assert pace[0] + spin[0] == 11
    pace_b = _rows(m, "bowl")[(pid("Pace1"), 1)]
    assert pace_b["bw"] is not None
    lhb, rhb = pace_b["bw"]
    assert lhb[1] >= 1 and rhb[1] == 0  # only LHB faced
    assert pack_mw({"pace": {"r": 0, "b": 0, "out": 0, "f": 0, "s": 0, "d": 0},
                    "spin": {"r": 0, "b": 0, "out": 0, "f": 0, "s": 0, "d": 0}}) is None
