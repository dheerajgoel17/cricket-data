import json

import synth
from crex_fixture import FIXTURE, card

from cricket_data import crex_balls
from cricket_data.store import Store
from cricket_site import build as B
from cricket_site.crex_doc import balls_doc
from cricket_site.parse import parse_match

INFO = {"dates": ["2026-10-13"], "match_type": "T20", "team_type": "club", "gender": "male",
        "teams": ["India Champions", "West Indies Champions"], "outcome": {"winner": "West Indies Champions"}}


def rows():
    balls = crex_balls.parse_balls(FIXTURE["events"], "13W5", card())
    return crex_balls.rows_for("crex-x", "2026-10-13", balls)


def stored(rs):  # as read back from the CSV store: everything is a string
    return [{k: str(v) for k, v in r.items()} for r in rs]


def people():
    return {n: f"pid{i:04d}" for i, n in enumerate(sorted(set(card().names.values())))}


def test_doc_parses_to_the_scorecard_numbers():
    m = parse_match("crex-x", balls_doc(stored(rows()), dict(INFO, registry={"people": people()})))
    one, two = m["innings"]
    assert (one["team"], one["runs"], one["wkts"], one["balls"]) == ("India Champions", 110, 8, 120)
    assert (two["runs"], two["wkts"]) == (111, 4)
    assert m["q"] == 1  # the chase ended inside 15 overs, but by reaching the target: a natural end, not a cut-short match
    # every batter's line equals Source A's scorecard
    pid = people()
    for k, inn in enumerate(card().innings):
        for b in inn.batters:
            if b.balls or b.runs:
                row = m["innings"][k]["bat"][pid[card().names[b.pid]]]
                assert (row["r"], row["b"], row["f"], row["s"]) == (b.runs, b.balls, b.fours, b.sixes)
    assert m["innings"][0]["parts"], "partnerships come from the deliveries"
    assert [i["f4"] for i in m["innings"]] == [sum(b.fours for b in inn.batters) for inn in card().innings]


def test_extras_reach_the_runs_and_wickets_are_typed():
    doc = balls_doc(stored(rows()), INFO)
    dls = [d for inn in doc["innings"] for o in inn["overs"] for d in o["deliveries"]]
    kinds = {k for d in dls for k in d.get("extras", {})}
    assert kinds == {"wides", "noballs", "legbyes"}
    assert sum(d["runs"]["total"] for d in doc["innings"][0]["overs"][-1]["deliveries"]) >= 0
    assert {w["kind"] for d in dls for w in d.get("wickets", [])} == {"caught", "bowled", "lbw", "run out"}


def test_build_gives_a_provisional_match_innings_and_markets_when_it_has_deliveries(tmp_path):
    docs, _ = synth.make_dataset()
    z = synth.write_zip(docs, tmp_path / "all_json.zip")
    data = tmp_path / "data"
    (data / "provisional").mkdir(parents=True)
    reg = people()
    players = [{"player": n, "player_id": pid, "team": "India Champions", "opponent": "West Indies Champions",
                "runs": "1", "balls": "1"} for n, pid in reg.items()]
    d = {"match_id": "crex-x", "date": "2026-10-13", "match_type": "T20", "team_type": "club", "gender": "male",
         "event": "WCL", "venue": "Sharjah", "team_a": "India Champions", "team_b": "West Indies Champions",
         "winner": "West Indies Champions", "status": "provisional", "players": players}
    (data / "provisional" / "crex-x.json").write_text(json.dumps(d))
    Store(data).upsert_balls("crex-x", "2026-10-13", rows())
    out = tmp_path / "out"
    meta = B.build(z, data, out, None, workers=1)
    assert meta["provisional_matches"] == 1
    M = json.loads((out / "matches.json").read_text())
    m = M["id"].index("prov-x")
    assert M["pv"][m] == 1 and len(M["inn"][m]) == 2 and M["inn"][m][0][1:4] == [110, 8, 120]
    assert M["fi"][m] != -1 and M["q"][m] == 1  # the chase reached the target inside 80% of the overs: complete


def test_a_caught_and_bowled_on_the_balls_does_not_replace_the_scorecards_catches(tmp_path):
    """The deliveries name no fielder, so their only credit is a caught-and-bowled: the scorecard's catches and stumpings stay."""
    data = tmp_path / "data"
    (data / "provisional").mkdir(parents=True)
    reg = people()
    balls = rows()
    caught = next(r for r in balls if r["dismissal"] == "caught")
    caught["dismissal"] = "caught and bowled"
    bowler, keeper, fielder = reg[caught["bowler_name"]], *[p for n, p in sorted(reg.items()) if n != caught["bowler_name"]][:2]
    credits = {bowler: (1, 0), keeper: (1, 1), fielder: (2, 0)}
    players = [{"player": n, "player_id": pid, "team": "West Indies Champions", "opponent": "India Champions",
                "runs": "1", "balls": "1", "catches": str(credits.get(pid, (0, 0))[0]), "stumpings": str(credits.get(pid, (0, 0))[1])}
               for n, pid in reg.items()]
    d = {"match_id": "crex-x", "date": "2026-10-13", "match_type": "T20", "team_type": "club", "gender": "male",
         "event": "WCL", "venue": "Sharjah", "team_a": "India Champions", "team_b": "West Indies Champions",
         "winner": "West Indies Champions", "status": "provisional", "players": players}
    (data / "provisional" / "crex-x.json").write_text(json.dumps(d))
    Store(data).upsert_balls("crex-x", "2026-10-13", balls)
    loaded, stat = B.load_provisional(data, [])
    assert stat["with_deliveries"] == 1
    assert {(r[0], r[4], r[5]) for r in loaded[0]["fld"]} == {(p, ct, st) for p, (ct, st) in credits.items()}


def test_rows_saved_before_the_name_columns_still_build(tmp_path):
    old = [{k: v for k, v in r.items() if not k.endswith("_name")} for r in stored(rows())]
    doc = balls_doc(old, INFO)  # no KeyError: ids stand in for names
    assert parse_match("crex-x", doc)["innings"] == []  # no team name either: nothing usable, the match stays totals-only
    docs, _ = synth.make_dataset()
    z = synth.write_zip(docs, tmp_path / "all_json.zip")
    data = tmp_path / "data"
    (data / "provisional").mkdir(parents=True)
    d = {"match_id": "crex-x", "date": "2026-10-13", "match_type": "T20", "team_type": "club", "gender": "male",
         "event": "WCL", "venue": "Sharjah", "team_a": "India Champions", "team_b": "West Indies Champions",
         "winner": "West Indies Champions", "status": "provisional", "players": []}
    (data / "provisional" / "crex-x.json").write_text(json.dumps(d))
    Store(data).upsert_balls("crex-x", "2026-10-13", [{k: v for k, v in r.items() if not k.endswith("_name")} for r in rows()])
    out = tmp_path / "out"
    assert B.build(z, data, out, None, workers=1)["provisional_matches"] == 1
    M = json.loads((out / "matches.json").read_text())
    assert M["inn"][M["id"].index("prov-x")] == []


def test_team_spelled_differently_from_cricsheet_does_not_break_the_build(tmp_path):
    """Source A and Base can spell a team differently (same normalised name). teams, first innings and innings rows must agree."""
    data = tmp_path / "data"
    (data / "provisional").mkdir(parents=True)
    d = {"match_id": "crex-x", "date": "2026-10-13", "match_type": "T20", "team_type": "club", "gender": "male", "event": "WCL",
         "venue": "Sharjah", "team_a": "India Champions", "team_b": "West Indies Champions", "winner": "West Indies Champions",
         "status": "provisional", "players": [{"player": n, "player_id": pid, "team": "India Champions", "opponent": "West Indies Champions",
                                               "runs": "1", "balls": "1"} for n, pid in people().items()]}
    (data / "provisional" / "crex-x.json").write_text(json.dumps(d))
    Store(data).upsert_balls("crex-x", "2026-10-13", rows())
    prov, _ = B.load_provisional(data, [], {})
    assert prov[0]["first"] == "India Champions"
    canon = {"id": "c1", "date": "2020-01-01", "fmt": 0, "gender": 0, "intl": 0, "event": "", "venue": "V", "city": "",
             "teams": ["India  Champions", "West Indies  Champions"], "winner": "", "res": 2, "overs": 20, "bpo": 6, "days": 1, "first": "",
             "q": 1, "mc": 0, "ts": 0, "ho": 0, "pv": 0, "inn": [], "bat": [], "bowl": [], "parts": [], "xi": [], "xq": 0}
    B.assemble([canon], prov)  # KeyError before the fix: `first` kept Source A's spelling while `teams` took Base's
    m = prov[0]
    assert m["first"] in m["teams"] and all(i[0] in m["teams"] and i[1] in m["teams"] for i in m["inn"])



def _scraped_with_styles(tmp_path, ball_rows, card=True):
    """The fixture match as a scraped one, with its second batting side's bowler on file as a pace bowler."""
    docs, _ = synth.make_dataset()
    z = synth.write_zip(docs, tmp_path / "all_json.zip")
    data = tmp_path / "data"
    for d in ("provisional", "profiles", "mappings"):
        (data / d).mkdir(parents=True)
    reg = people()
    first = parse_match("crex-x", balls_doc(stored(rows()), dict(INFO, registry={"people": reg})))
    (batter, bowler), cell = max(first["innings"][0]["xp"].items(), key=lambda kv: kv[1]["b"])
    players = [{"player": n, "player_id": pid, "team": "India Champions", "opponent": "West Indies Champions", "runs": "1", "balls": "1"}
               for n, pid in reg.items()]
    d = {"match_id": "crex-x", "date": "2026-10-13", "match_type": "T20", "team_type": "club", "gender": "male", "event": "WCL",
         "venue": "Sharjah", "team_a": "India Champions", "team_b": "West Indies Champions", "winner": "West Indies Champions",
         "status": "provisional", "players": players}
    if card:
        d["innings"] = [{"team": i["team"], "runs": i["runs"], "wickets": i["wkts"], "balls": i["balls"]} for i in first["innings"]]
    (data / "provisional" / "crex-x.json").write_text(json.dumps(d))
    (data / "profiles" / "profiles.csv").write_text("source_id,role,bat,bowl,checked\nsBat,,RHB,,2026-01-01\nsBowl,,RHB,RF,2026-01-01\n", encoding="utf-8")
    (data / "mappings" / "player_identity.csv").write_text(f"player_id,source_id,note\n{batter},sBat,\n{bowler},sBowl,\n", encoding="utf-8")
    Store(data).upsert_balls("crex-x", "2026-10-13", ball_rows)
    out = tmp_path / "out"
    B.build(z, data, out, None, workers=1)
    M = json.loads((out / "matches.json").read_text())
    ix = json.loads((out / "index.json").read_text())["players"]["id"]
    splits = [(mw, k) for f in (out / "p").glob("*-mw.json") for mw in [json.loads(f.read_text())["mw"]] for k in range(len(mw.get("p", [])))
              if mw["p"][k] == ix.index(batter) and mw["m"][k] == M["id"].index("prov-x")]
    pairs = [p for f in (out / "p").glob("*-vs.json") for p in json.loads(f.read_text())["vs"].get("p", []) if p == ix.index(batter)]
    return M, M["id"].index("prov-x"), cell, splits, pairs


def test_a_scraped_match_with_checked_balls_gets_the_pace_and_spin_split(tmp_path):
    M, m, cell, splits, pairs = _scraped_with_styles(tmp_path, rows())
    assert M["bb"] == [m] and "bx" not in M
    ((mw, k),) = splits
    assert (mw["pb"][k], mw["sb"][k]) == (cell["b"], 0)  # exactly the balls he faced from that bowler
    assert pairs == []  # named head-to-head records stay official-only


def test_a_scraped_match_with_short_balls_gets_no_split(tmp_path):
    M, m, _, splits, _ = _scraped_with_styles(tmp_path, rows()[:-30])
    assert M["bx"] == [m] and "bb" not in M and splits == []


def test_a_scraped_match_with_no_scorecard_to_check_its_balls_against_gets_no_split(tmp_path):
    M, _, _, splits, _ = _scraped_with_styles(tmp_path, rows(), card=False)
    assert "bb" not in M and splits == []


def stored_ball(seq, **fields):
    return {"innings": "1", "seq": str(seq), "over": "0", "legal": "1", "bat_runs": "0", "extra_type": "", "extra_runs": "0", "total": "0",
            "wicket": "0", "dismissed": "", "dismissal": "", "striker": "s", "non_striker": "n", "bowler": "b", "team_name": "A", **fields}


def test_penalty_runs_ride_on_a_delivery_and_byes_off_a_no_ball_are_split():
    award = {"extra_type": "pen", "legal": "0", "extra_runs": "5", "total": "5"}
    rows = [stored_ball(1, **award), stored_ball(2, extra_type="nb+b", legal="0", extra_runs="5", total="5"),
            stored_ball(3, bat_runs="4", total="4", non_boundary="1"), stored_ball(4, **award)]
    first, second = balls_doc(rows, {})["innings"][0]["overs"][0]["deliveries"]  # the two awards are no deliveries
    assert first["extras"] == {"noballs": 1, "byes": 4, "penalty": 5} and first["runs"] == {"batter": 0, "extras": 10, "total": 10}
    assert second["extras"] == {"penalty": 5} and second["runs"] == {"batter": 4, "extras": 5, "total": 9, "non_boundary": True}
