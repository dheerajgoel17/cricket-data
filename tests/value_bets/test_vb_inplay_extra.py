"""In-play lines from the books that list started matches (Feed K and Feed E): market names as probed on a started Test and a started T20."""
import datetime as dt

from value_bets import inplay_extra as ix

NOW = dt.datetime(2026, 11, 9, 8, 0, tzinfo=dt.timezone.utc)


def k_offer(label, outcomes):
    return {"criterion": {"label": label, "englishLabel": label}, "outcomes": outcomes}


def k_out(label, odds, line=None, participant=None, status="OPEN"):
    o = {"label": label, "englishLabel": label, "odds": odds, "status": status}
    if line is not None:
        o["line"] = line
    if participant:
        o["participant"] = participant
    return o


def test_feed_k_reads_team_totals_other_over_unders_and_picks_and_leaves_the_match_winner_out():
    ev = {"homeName": "Pakistan", "awayName": "Sri Lanka"}
    offers = [
        k_offer("Match Odds", [k_out("1", 2600), k_out("X", 2150), k_out("2", 4333)]),
        k_offer("Draw No Bet - Match Odds", [k_out("1", 1500), k_out("2", 2400)]),
        k_offer("Total Runs - Home Team, Innings 1", [k_out("Over", 1840, line=420500), k_out("Under", 1800, line=420500)]),
        k_offer("Total Runs - Away Team, Innings 2", [k_out("Over", 2000, line=250500), k_out("Under", 1700, line=250500)]),
        k_offer("Total Runs - Home Team, Innings 1, Overs 1-45", [k_out("Over", 1900, line=189500), k_out("Under", 1900, line=189500)]),
        k_offer("Total Runs - Home Team, Innings 1, at Fall of Wicket 4", [k_out("Over", 1900, line=195500), k_out("Under", 1900, line=195500, status="SUSPENDED")]),
        k_offer("Next Batter Out - Pakistan, Innings 1, Wicket 4", [k_out("Saud Shakeel", 3000, participant="Saud Shakeel"), k_out("Babar Azam", 4500, participant="Babar Azam")]),
        k_offer("Wicket - Home Team, Innings 1, Over 42", [k_out("Yes", 11000), k_out("No", 1050)]),
        k_offer("Saud Shakeel - Total Runs - Innings 1", [k_out("Over 31.5", 1850, participant="Saud Shakeel"), k_out("Under 31.5", 1850, participant="Saud Shakeel")]),
    ]
    lines = ix.k_lines(ev, offers, "BookK")
    by = {(x["kind"], x.get("team") or x.get("player") or x.get("market")): x for x in lines}
    assert not any("Match Odds" in str(x) for x in lines)
    t1 = by[("team_runs", "Pakistan")]
    assert (t1["inn"], t1["line"], t1["over"], t1["under"], t1["book"]) == (1, 420.5, 1.84, 1.8, "BookK")
    assert (by[("team_runs", "Sri Lanka")]["inn"], by[("team_runs", "Sri Lanka")]["line"]) == (2, 250.5)
    assert by[("ou", "Pakistan First 45 Overs Runs 1st Innings")]["line"] == 189.5
    # a suspended side leaves the line with one price, not a made-up one
    fall = by[("ou", "Pakistan Runs at Fall of Wicket 4 1st Innings")]
    assert (fall["over"], fall["under"]) == (1.9, None)
    pl = by[("player_runs", "Saud Shakeel")]
    assert (pl["line"], pl["over"], pl["under"], pl.get("inn")) == (31.5, 1.85, 1.85, 1)
    nxt = by[("pick", "Next Batter Out - Pakistan, Innings 1, Wicket 4")]
    assert nxt["outcomes"] == [{"label": "Saud Shakeel", "price": 3.0}, {"label": "Babar Azam", "price": 4.5}]
    yn = by[("pick", "Wicket - Pakistan, Innings 1, Over 42")]
    assert yn["outcomes"] == [{"label": "Yes", "price": 11.0}, {"label": "No", "price": 1.05}]


def test_feed_k_reads_player_fours_sixes_wickets_points_with_innings_scope():
    ev = {"homeName": "South Africa (W)", "awayName": "India (W)"}
    offers = [
        k_offer("Total Fours - Dercksen, Annerie - 2nd Innings", [
            k_out("Over 2.5", 1830, participant="Dercksen, Annerie"), k_out("Under 2.5", 1870, participant="Dercksen, Annerie")]),
        k_offer("Player's Total Sixes - Innings 1", [
            k_out("Over 0.5", 1900, participant="Sune Luus"), k_out("Under 0.5", 1800, participant="Sune Luus")]),
        k_offer("Bowler's Total Wickets - Innings 2", [
            k_out("Over 1.5", 2000, participant="Deepti Sharma"), k_out("Under 1.5", 1700, participant="Deepti Sharma")]),
        k_offer("Player Performance - Innings 1", [
            k_out("Over 40.5", 1850, participant="Marizanne Kapp"), k_out("Under 40.5", 1850, participant="Marizanne Kapp")]),
        k_offer("Total Runs - Home Team, Innings 2", [k_out("Over", 1900, line=250500), k_out("Under", 1800, line=250500)]),
    ]
    lines = ix.k_lines(ev, offers, "Dafabet")
    by = {(x["kind"], x.get("player") or x.get("team") or x.get("market")): x for x in lines}
    fours = by[("ou", "Annerie Dercksen · Fours")]
    assert (fours["line"], fours["over"], fours["under"], fours.get("inn"), fours["book"]) == (2.5, 1.83, 1.87, 2, "Dafabet")
    assert (by[("ou", "Sune Luus · Sixes")]["inn"], by[("ou", "Sune Luus · Sixes")]["line"]) == (1, 0.5)
    assert (by[("ou", "Deepti Sharma · Wickets")]["inn"], by[("ou", "Deepti Sharma · Wickets")]["line"]) == (2, 1.5)
    assert (by[("ou", "Marizanne Kapp · Points")]["inn"], by[("ou", "Marizanne Kapp · Points")]["line"]) == (1, 40.5)
    assert by[("team_runs", "South Africa (W)")]["inn"] == 2


def test_feed_k_sessions_and_side_totals_take_the_shared_names():
    labels = ["Total Runs - Home Team", "Total Runs - Away Team, Over 7", "Total Runs - Home Team, Over 1, Delivery 2", "Total Runs - Home Team, Overs 1-12",
              "Total Runs - Away Team at Fall of Wicket 3", "Total Runs - Home Team, Innings 2, Over 42",
              "Total Runs - South", "Total Runs - South, Overs 1-20", "Total Runs - South, Over 19, Delivery 1"]
    offers = [{"criterion": {"englishLabel": label}, "outcomes": [{"englishLabel": s, "line": 12500, "odds": 1900, "status": "OPEN"} for s in ("Over", "Under")]} for label in labels]
    got = [(x["kind"], x.get("team") or x.get("market")) for x in ix.k_lines({"homeName": "North", "awayName": "South"}, offers, "BookK")]
    # team_runs before other ou (line-budget priority); order inside each band is stable
    assert got == [("team_runs", "North"), ("team_runs", "South"),
                   ("ou", "South Runs in Over 7"), ("ou", "North Over 1 Delivery 2 Runs"), ("ou", "North First 12 Overs Runs"),
                   ("ou", "South Runs at Fall of Wicket 3"), ("ou", "North Runs in Over 42 2nd Innings"),
                   ("ou", "South First 20 Overs Runs"), ("ou", "South Over 19 Delivery 1 Runs")]


def e_out(name, dec, status="A"):
    return {"outcome": {"name": name, "outcomeStatusCode": status, "children": [{"price": {"priceDec": str(dec)}}]}}


def e_market(name, template, outcomes, status="A"):
    return {"market": {"name": name, "templateMarketName": template, "marketStatusCode": status, "children": outcomes}}


def test_feed_e_reads_team_innings_player_runs_other_over_unders_and_picks_and_leaves_the_match_winner_out():
    ev = {"name": "Bangladesh v Malaysia", "children": [
        e_market("Match Winner", "Match Betting", [e_out("Bangladesh", 1.01), e_out("Malaysia", 13)]),
        e_market("Malaysia Over/Under 104.5 Runs", "Malaysia Team Innings Runs", [e_out("Over", 1.9), e_out("Under", 1.8)]),
        e_market("Malaysia Overs 0-10 Over/Under 26.5 Runs", "Overs Runs", [e_out("Over", 1.85), e_out("Under", 1.85)]),
        e_market("Malaysia Over/Under 2.5 Runs In Over 17", "Over Runs", [e_out("Over", 2.0), e_out("Under", 1.7)]),
        e_market("Malaysia Runs In Over 3 odd or even", "Odd/Even", [e_out("Odd", 1.9), e_out("Even", 1.9)]),
        e_market("Some Player - Over/Under 18.5 Runs", "Batsman Runs", [e_out("Over", 1.9), e_out("Under", 1.9)]),
        e_market("Closed - Over/Under 1.5 Runs In Over 1", "Over Runs", [e_out("Over", 1.9), e_out("Under", 1.9)], status="S"),
    ]}
    lines = ix.e_lines(ev, "BookE")
    by = {(x["kind"], x.get("team") or x.get("player") or x.get("market")): x for x in lines}
    assert len(lines) == 5 and not any(x.get("market") == "Match Winner" for x in lines)
    t = by[("team_runs", "Malaysia")]
    assert (t["line"], t["over"], t["under"], t["inn"], t["book"]) == (104.5, 1.9, 1.8, 1, "BookE")
    assert by[("ou", "Malaysia Overs 0-10 Runs")]["line"] == 26.5
    assert by[("ou", "Malaysia Runs In Over 17")]["line"] == 2.5
    assert by[("pick", "Malaysia Runs In Over 3 odd or even")]["outcomes"] == [{"label": "Odd", "price": 1.9}, {"label": "Even", "price": 1.9}]
    assert by[("player_runs", "Some Player")]["line"] == 18.5


def test_feed_e_batters_filed_under_a_side_template_are_batters_and_stretches_are_not_side_totals():
    ou = [e_out("Over", 1.9), e_out("Under", 1.9)]
    ev = {"name": "Auckland v Wellington", "children": [e_market(name, "Home Team Innings Runs", ou) for name in (
        "Cam Fletcher - Over/Under 24.5 Runs 1st innings", "Max O Dowd - Over/Under 53.5 Runs", "Auckland Aces Over/Under 288.5 Runs 1st innings",
        "Auckland Aces - Over/Under 250.5 Runs 2nd innings", "Auckland Aces Overs 0-10 Over/Under 37.5 Runs 1st innings", "Auckland Aces Over 1 Delivery 6 Over/Under 0.5 Runs")]}
    got = [(x["kind"], x.get("player") or x.get("team") or x.get("market"), x["line"]) for x in ix.e_lines(ev, "BookE")]
    assert got == [("player_runs", "Cam Fletcher", 24.5), ("player_runs", "Max O Dowd", 53.5), ("team_runs", "Auckland Aces", 288.5),
                   ("team_runs", "Auckland Aces", 250.5), ("ou", "Auckland Aces Overs 0-10 Runs 1st innings", 37.5), ("ou", "Auckland Aces Over 1 Delivery 6 Runs", 0.5)]


def test_all_matches_counts_each_source_and_a_failing_one_costs_only_itself(monkeypatch):
    monkeypatch.setattr(ix, "k_matches", lambda now, wanted=None: (_ for _ in ()).throw(RuntimeError("down")))
    monkeypatch.setattr(ix, "e_matches", lambda now, wanted=None: [{"home": "A", "away": "B", "league": "", "kickoff": None, "lines": [{"kind": "pick"}]}])
    monkeypatch.setattr(ix, "i_matches", lambda now, wanted=None: [])
    monkeypatch.setattr(ix.feedf, "live_matches", lambda now, schedule: [])
    monkeypatch.setattr(ix.feedg, "live_matches", lambda now, wanted=None: [])
    monkeypatch.setattr(ix.feedl, "live_matches", lambda now, wanted=None: [])
    matches, counts = ix.all_matches(NOW)
    assert counts == {"feedk": 0, "feede": 1, "feedi": 0, "feedf": 0, "feedg": 0, "feedl": 0} and len(matches) == 1


def test_matches_live_on_our_fixture_list_are_read_first_whatever_level_the_book_leaves_off(tmp_path):
    csv_path = tmp_path / "upcoming.csv"
    csv_path.write_text("start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url,result\n"
                        "2026-11-09T05:00Z,1,U19 Asia Cup,ODI,male,Bangladesh U19,Malaysia U19,V,Live,/u,\n"
                        "2026-11-09T04:30Z,2,Series,Test,male,Pakistan,Sri Lanka,V,Live,/u,\n"
                        "2026-11-20T04:30Z,3,Series,T20,male,India,Australia,V,Upcoming,/u,\n")
    wanted = ix.live_fixtures(str(csv_path))
    assert wanted == [("Bangladesh U19", "Malaysia U19"), ("Pakistan", "Sri Lanka")]  # live ones only
    assert ix.live_fixtures(str(tmp_path / "missing.csv")) == []
    started = [("Karachi Region Blues", "Multan Region"), ("Bangladesh", "Malaysia"), ("Sri Lanka", "Pakistan"), ("New Zealand A", "India A")]
    got = ix.wanted_first(started, wanted, lambda x: x)
    assert got[:2] == [("Bangladesh", "Malaysia"), ("Sri Lanka", "Pakistan")]  # the U19 pair without its level, the Test either way round
    assert got[2:] == [("Karachi Region Blues", "Multan Region"), ("New Zealand A", "India A")]  # the rest keep their order
    assert ix.wanted_first(started, [], lambda x: x) == started
