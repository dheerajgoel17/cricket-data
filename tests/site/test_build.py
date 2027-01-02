import io
import json
import re
import zipfile
from datetime import datetime, timezone

import synth

from cricket_site import build as B
from cricket_site.parse import FORMAT_NAMES, INN_FIELDS


def _out(tmp_path):
    docs, exp = synth.make_dataset()
    z = synth.write_zip(docs, tmp_path / "all_json.zip")
    data = tmp_path / "data"
    (data / "provisional").mkdir(parents=True)
    out = tmp_path / "out"
    return z, data, out, exp


def _load(out):
    M = json.loads((out / "matches.json").read_text())
    for name in ("ov", "fow", "fowb"):  # optional columns live in their own files (store.loadColumns)
        f = out / f"matches-{name}.json"
        if f.exists():
            M.update(json.loads(f.read_text()))
    IX = json.loads((out / "index.json").read_text())
    return M, IX


def test_matches_optional_columns_are_written_as_their_own_column_files(tmp_path):
    z, data, out, exp = _out(tmp_path)
    B.build(z, data, out, None, workers=1)
    M = json.loads((out / "matches.json").read_text())
    assert not ({"ov", "fow", "fowb"} & set(M))  # the home first load no longer carries the tapes
    assert {"inn", "tg", "dd"} <= set(M)  # core columns stay where the engine reads them
    for name in ("ov", "fow", "fowb"):
        doc = json.loads((out / f"matches-{name}.json").read_text())
        assert list(doc) == [name]
        assert len(doc[name]) == len(M["id"]) and doc[name] == _load(out)[0][name]


def test_the_match_file_in_two_parts_puts_back_together(tmp_path):
    cols = {"id": ["m1", "m2"], "a": [0, 2], "b": [1, 3],
            "inn": [[[0, *range(1, 24)], [1, *range(31, 54), 7, 9]], [[5, *([None] * 23)]]]}
    core, rest = B.split_matches(cols)
    assert core["it"] == [[0, 1], [-6]]  # side a, side b, then a team that is neither
    assert "inn" not in core and core["id"] == cols["id"] and core["stamp"] == rest["stamp"]
    assert len(rest["cols"]) == len(INN_FIELDS) - 1 and rest["tops"] == [[], [7, 9], []]
    k = 0
    for m, sides in enumerate(core["it"]):
        for i, side in enumerate(sides):
            team = cols["a"][m] if side == 0 else cols["b"][m] if side == 1 else -1 - side
            assert [team, *(col[k] for col in rest["cols"]), *rest["tops"][k]] == cols["inn"][m][i]
            k += 1
    assert B.split_matches({**cols, "id": ["m1", "m3"]})[0]["stamp"] != core["stamp"]


def test_a_cut_chase_keeps_its_length_beside_the_over_tapes(tmp_path):
    docs, _ = synth.make_dataset()
    docs["t20_03"]["innings"][1]["target"] = {"runs": 61, "overs": 12.3}
    docs["t20_03"]["innings"][1]["powerplays"] = [{"from": 0.1, "to": 3.6, "type": "mandatory"}]  # shortened before the chase
    docs["t20_04"]["innings"][1]["target"] = {"runs": 61, "overs": 12}
    docs["t20_04"]["innings"][1]["powerplays"] = [{"from": 0.1, "to": 5.6, "type": "mandatory"}]  # the full six: cut during the chase
    data = tmp_path / "data"
    (data / "provisional").mkdir(parents=True)
    out = tmp_path / "out"
    B.build(synth.write_zip(docs, tmp_path / "all.zip"), data, out, None, workers=1)
    M, _ix = _load(out)
    # only the chases that were not the format's own length; 0 = no one target held from the first ball
    assert M["tgo"] == {str(M["id"].index("t20_03")): 12.3, str(M["id"].index("t20_04")): 0}
    assert "tgo" not in json.loads((out / "matches.json").read_text())


def test_build_outputs_and_meta(tmp_path):
    z, data, out, exp = _out(tmp_path)
    meta = B.build(z, data, out, None, workers=1)
    assert meta["matches"] == 15 and meta["newest_base"] == "2025-04-05"
    assert meta["provisional_included"] is False
    M, IX = _load(out)
    assert IX["formats"] == FORMAT_NAMES
    assert all((out / f).exists() for f in ("meta.json", "index.json", "matches.json", "fixtures.json", "props.json"))
    # T20 summary markets: the 5-over game is void, the 10 full games are valid
    t20 = [m for m in range(len(M["id"])) if M["f"][m] == 0]
    assert sorted(M["q"][m] for m in t20) == [0] + [1] * 10
    byid = {M["id"][m]: m for m in range(len(M["id"]))}
    for e in exp["t20"]:
        m = byid[e["id"]]
        inn = M["inn"][m]
        assert sum(i[4] for i in inn) == e["fours"] and sum(i[5] for i in inn) == e["sixes"]
        assert sum(i[6] for i in inn) == e["n30"] and sum(i[7] for i in inn) == e["n50"] and M["ts"][m] == e["top"]
        assert len(M["ov"][m]) == len(inn) and all(len(tape) == 20 for tape in M["ov"][m])  # a completed T20 over tape
        assert len(M["fow"][m]) == len(inn) and len(M["fowb"][m]) == len(inn)
        assert all(len(M["fow"][m][k]) == len(M["fowb"][m][k]) for k in range(len(inn)))
        assert all(i[15] is not None and i[16] is not None for i in inn)  # extras and run-outs from deliveries
    # an "X tour of Y" event makes Y the host, and Alpha's matches there are away
    hosts = IX["hosts"]
    m0 = byid["t20_00"]
    assert hosts[M["h"][m0]] == "Beta"


def test_day_rows_are_written_for_the_match_and_survive_a_published_id(tmp_path):
    from cricket_data.store import Store

    z, data, out, exp = _out(tmp_path)
    (data / "days").mkdir(parents=True)
    rows = [{"match_id": "t20_00", "date": "2025-04-05", "team_a": "Alpha", "team_b": "Beta", "session": "",
             "day": "1", "runs": "295", "wickets": "9", "balls": "431"},
            {"match_id": "t20_00", "date": "2025-04-05", "team_a": "Alpha", "team_b": "Beta", "session": "1",
             "day": "1", "runs": "150", "wickets": "3", "balls": "200"}]
    assert Store(data).upsert_days("t20_00", "2025-04-05", rows) is True
    B.build(z, data, out, None, workers=1)
    M, _ = _load(out)
    byid = {M["id"][m]: m for m in range(len(M["id"]))}
    assert M["dd"][byid["t20_00"]] == [[1, 295, 9, 431, 0], [1, 150, 3, 200, 1]]  # the whole day first, then its session
    # a match Base later publishes keeps its days: the fixture (date ± one day, two sides) finds them without the old id
    by_id, by_pair = B._days_index({"crex-x": rows})
    assert B._match_days({"id": "base-1", "date": "2025-04-06", "teams": ["Beta", "Alpha"]}, by_id, by_pair) == [[1, 295, 9, 431, 0], [1, 150, 3, 200, 1]]
    assert B._match_days({"id": "base-2", "date": "2025-04-05", "teams": ["Beta", "Gamma"]}, by_id, by_pair) == []


def test_umpire_shards_and_index_from_officials(tmp_path):
    """A Base match with officials + one review writes um/NN.json and index.umpires; provisional empties stay honest."""
    import zipfile

    from cricket_site.parse import parse_match

    people = {n: synth.pid(n) for n in ("A1", "A2", "B1", "Ump A", "Ump B", "TV U")}
    ds = [
        synth.D("A1", "A2", "B1", 0, extras={"wides": 1}),
        {**synth.D("A1", "A2", "B1", 0, wickets=[{"player_out": "A1", "kind": "lbw"}]),
         "review": {"by": "X", "umpire": "Ump A", "batter": "A1", "decision": "struck down", "umpires_call": False}},
        synth.D("A2", "A1", "B1", 1),
    ]
    # pad enough legal balls for a valid T20 pair so assemble keeps the match
    while sum(1 for d in ds if "wides" not in d.get("extras", {}) and "noballs" not in d.get("extras", {})) < 96:
        ds.append(synth.D("A2", "A1", "B1", 0))
    inn = {"team": "X", "overs": synth.to_overs(ds, ["B1"])}
    other = synth.scripted("Y", ["C1", "C2"], {"C1": dict(runs=0), "C2": dict(runs=0)}, ["B1"], pad_to=96)
    people.update({n: synth.pid(n) for n in ("C1", "C2")})
    d = synth.doc("2024-07-01", ("X", "Y"), [inn, other], people=people, venue="Ground")
    d["info"]["officials"] = {"umpires": ["Ump A", "Ump B"], "tv_umpires": ["TV U"], "reserve_umpires": [], "match_referees": []}
    assert parse_match("um_t", d)["reviews"]
    zpath = tmp_path / "all_json.zip"
    with zipfile.ZipFile(zpath, "w") as z:
        z.writestr("um_t.json", json.dumps(d))
    data, out = tmp_path / "data", tmp_path / "out"
    data.mkdir()
    (data / "provisional").mkdir()
    meta = B.build(zpath, data, out, None, workers=1)
    assert meta["umpires"] == 3
    IX = json.loads((out / "index.json").read_text())
    assert IX["um"] == 1 and "umpires" in IX and IX["reviews"][0] == "struck down"
    assert "Ump A" in IX["umpires"]["nm"]
    ua = IX["umpires"]["nm"].index("Ump A")
    uid = IX["umpires"]["id"][ua]
    sh = int(uid, 16) % IX["nshard"]
    um = json.loads((out / "um" / f"{sh:02d}.json").read_text())
    assert ua in um["stand"]["u"] and ua in um["rev"]["u"]
    M = json.loads((out / "matches.json").read_text())
    assert M["wd"][0] >= 1 and M["lb"][0] == 1 and ua in M["um"][0]


def test_player_shards_hold_rows_and_partnerships(tmp_path):
    z, data, out, exp = _out(tmp_path)
    B.build(z, data, out, None, workers=1)
    M, IX = _load(out)
    brook = IX["players"]["id"].index(synth.pid(synth.BROOK))
    sixes_t20 = []
    n_shard = IX["nshard"]
    shard = json.loads((out / "p" / f"{int(synth.pid(synth.BROOK), 16) % n_shard:02d}.json").read_text())
    b = shard["bat"]
    for k in range(len(b["p"])):
        if b["p"][k] == brook and M["f"][b["m"][k]] == 0 and M["q"][b["m"][k]] != 0:
            sixes_t20.append((M["d"][b["m"][k]], b["s"][k]))
    assert [s for _, s in sorted(sixes_t20)] == synth.BROOK_F6
    kd_ok = False
    for s in range(n_shard):
        pth = out / "p" / f"{s:02d}.json"
        if not pth.exists():
            continue
        w = json.loads(pth.read_text()).get("bowl") or {}
        if not w.get("kd"):
            continue
        assert all(w["kd"][k] is None or (isinstance(w["kd"][k], list) and len(w["kd"][k]) == 6) for k in range(len(w["p"])))
        kd_ok = any(isinstance(w["kd"][k], list) and sum(w["kd"][k]) == w["w"][k] for k in range(len(w["p"])) if w["w"][k])
        if kd_ok:
            break
    assert kd_ok, "bowler-credited kinds (kd) should sum to wickets on a ball-by-ball spell"
    # partnerships live in the shard of the lower player index
    duck = IX["players"]["id"].index(synth.pid(synth.DUCKETT))
    lo, hi = sorted((brook, duck))
    sh = int(IX['players']['id'][lo], 16) % n_shard
    assert "pt" not in json.loads((out / "p" / f"{sh:02d}.json").read_text())
    pt = json.loads((out / "p" / f"{sh:02d}-pt.json").read_text())["pt"]
    rows = [k for k in range(len(pt["a"])) if (pt["a"][k], pt["b"][k]) == (lo, hi) and pt["o"][k] == 1]
    assert len(rows) == 15  # one opening stand in each of 10 T20s, 4 ODIs and the short T20


def test_competition_files_hold_exactly_the_rows_of_the_player_files_for_their_matches(tmp_path):
    z, data, out, exp = _out(tmp_path)
    B.build(z, data, out, None, workers=1)
    M, IX = _load(out)
    assert IX["ev"] and all(IX["events"][e] for e in IX["ev"])  # every named competition has a file, the unnamed group none
    for e in IX["ev"]:
        ev = json.loads((out / "ev" / f"{e}.json").read_text())
        for kind in ("bat", "bowl", "fld"):
            want = []
            for s in range(IX["nshard"]):
                sh = out / "p" / f"{s:02d}.json"
                d = json.loads(sh.read_text()).get(kind) if sh.exists() else None
                want += [tuple(d[c][k] for c in sorted(d)) for k in range(len(d["p"])) if M["e"][d["m"][k]] == e] if d else []
            d = ev.get(kind, {})
            got = [tuple(d[c][k] for c in sorted(d)) for k in range(len(d.get("p", [])))]
            assert sorted(got) == sorted(want), (e, kind)


def test_progression_shard_has_one_row_per_innings_of_ten_balls_and_agrees_with_the_batting_rows(tmp_path):
    z, data, out, exp = _out(tmp_path)
    B.build(z, data, out, None, workers=1)
    M, IX = _load(out)
    assert IX["pp"] == 1
    brook = IX["players"]["id"].index(synth.pid(synth.BROOK))
    sh = int(synth.pid(synth.BROOK), 16) % IX["nshard"]
    bat = json.loads((out / "p" / f"{sh:02d}.json").read_text())["bat"]
    assert "pr" not in json.loads((out / "p" / f"{sh:02d}.json").read_text())  # the player files do not grow
    final = {(bat["p"][k], bat["m"][k], bat["i"][k]): (bat["r"][k], bat["b"][k]) for k in range(len(bat["p"]))}
    pr = json.loads((out / "pp" / f"{sh:02d}.json").read_text())
    mine = [k for k in range(len(pr["p"])) if pr["p"][k] == brook]
    assert mine
    for k in mine:
        runs, balls = final[(pr["p"][k], pr["m"][k], pr["i"][k])]
        assert (pr["r"][k], pr["b"][k]) == (runs, balls) and balls >= 10
        at = (10, 20, 30, 50, 75, 100, 150)
        marks = [pr[f"x{i + 1}"][k] for i in range(len(at))]
        assert marks[0] is not None and marks[0] <= runs
        assert all(a is None or (0 <= a <= runs) for a in marks)
        seen = [a for a in marks if a is not None]
        assert seen == sorted(seen)  # runs only go up
        assert all((m is not None) == (balls >= b) for m, b in zip(marks, at, strict=True))  # a mark is there exactly when he faced that many balls


def test_phase_companion_is_on_the_player_file_and_agrees_with_the_innings(tmp_path):
    z, data, out, _ = _out(tmp_path)
    B.build(z, data, out, None, workers=1)
    _, IX = _load(out)
    assert IX["ph"] == 1
    brook = IX["players"]["id"].index(synth.pid(synth.BROOK))
    sh = int(synth.pid(synth.BROOK), 16) % IX["nshard"]
    d = json.loads((out / "p" / f"{sh:02d}.json").read_text())
    assert "pr" not in d and "ph" not in d  # the phase family is its own file
    ph = json.loads((out / "p" / f"{sh:02d}-ph.json").read_text())["ph"]
    mine = [k for k in range(len(ph["p"])) if ph["p"][k] == brook]
    assert mine
    bat = d["bat"]
    for k in mine:
        balls = next(bat["b"][i] for i in range(len(bat["p"])) if bat["p"][i] == ph["p"][k] and bat["m"][i] == ph["m"][k] and bat["i"][i] == ph["i"][k])
        faced = ph["b0"][k] + ph["b1"][k] + ph["b2"][k]
        assert faced == balls
        assert ph["r0"][k] + ph["r1"][k] + ph["r2"][k] <= next(bat["r"][i] for i in range(len(bat["p"])) if bat["p"][i] == ph["p"][k] and bat["m"][i] == ph["m"][k] and bat["i"][i] == ph["i"][k])


def _prov(match_id, date, team_a, team_b, players, **kw):
    d = {"match_id": match_id, "date": date, "match_type": "T20", "team_type": "international", "gender": "male", "event": "X",
         "venue": "Beta Oval", "team_a": team_a, "team_b": team_b, "winner": team_a, "status": "provisional", "players": players}
    d.update(kw)
    return d


def test_provisional_matches_feed_player_rows_but_not_match_markets(tmp_path):
    z, data, out, _ = _out(tmp_path)
    bro = synth.pid(synth.BROOK)
    pl = [{"player": "Harry Brook", "player_id": bro, "team": "Alpha", "opponent": "Beta", "runs": "40", "balls": "20",
           "fours": "3", "sixes": "2", "wickets": "0", "balls_bowled": "0", "runs_conceded": "0"},
          {"player": "Unknown Guy", "player_id": "", "team": "Alpha", "opponent": "Beta", "runs": "5", "balls": "4"}]
    new = _prov("crex-new", "2025-06-01", "Alpha", "Beta", pl)
    dup = _prov("crex-dup", "2024-01-11", "Alpha", "Beta", pl)  # Base already has Alpha v Beta on 2024-01-10 (+/-1 day)
    for d in (new, dup):
        (data / "provisional" / f"{d['match_id']}.json").write_text(json.dumps(d))
    meta = B.build(z, data, out, None, workers=1)
    assert meta["provisional_matches"] == 1 and meta["provisional_included"] and meta["newest_provisional"] == "2025-06-01"
    assert meta["provisional_rows_unlinked"] == 1
    M, IX = _load(out)
    m = M["id"].index("prov-new")
    assert M["pv"][m] == 1 and M["q"][m] == -1 and M["inn"][m] == [] and M["fi"][m] == -1
    brook = IX["players"]["id"].index(bro)
    shard = json.loads((out / "p" / f"{int(bro, 16) % IX['nshard']:02d}.json").read_text())["bat"]
    rows = [(shard["r"][k], shard["s"][k], shard["o"][k], shard["k"][k]) for k in range(len(shard["p"]))
            if shard["p"][k] == brook and shard["m"][k] == m]
    assert rows == [(40, 2, 0, -1)]  # no batting position / dismissal for scraped games
    xi = json.loads((out / "p" / f"{int(bro, 16) % IX['nshard']:02d}.json").read_text())["xi"]
    assert (brook, m) in list(zip(xi["p"], xi["m"], strict=True))  # named in the scraped squad: in the XI
    assert "prov-dup" not in M["id"]


def test_a_complete_scorecard_without_balls_still_qualifies_for_match_fours(tmp_path):
    """Afghanistan men's games never land in Base: the scorecard totals must still feed Match Fancy."""
    z, data, out, _ = _out(tmp_path)

    def side(team, opp, fours, pid0):
        bat = {"player": f"{team} bat", "player_id": pid0, "team": team, "opponent": opp,
               "runs": "40", "balls": "30", "fours": str(fours), "sixes": "1"}
        bowl = {"player": f"{team} bowl", "player_id": f"{int(pid0, 16) + 1:08x}", "team": team, "opponent": opp,
                "runs": "0", "balls": "0", "wickets": "2", "balls_bowled": "120", "runs_conceded": "50"}
        rest = [{"player": f"{team} {i}", "player_id": f"{int(pid0, 16) + 2 + i:08x}", "team": team, "opponent": opp,
                 "runs": "0", "balls": "0"} for i in range(9)]
        return [bat, bowl, *rest]

    pl = side("Alpha", "Beta", 8, "11111111") + side("Beta", "Alpha", 5, "22222222")
    d = _prov("crex-afg-zim", "2026-10-29", "Alpha", "Beta", pl, status="cricsheet_withheld",
              toss_winner="Beta", toss_decision="field")
    (data / "provisional" / f"{d['match_id']}.json").write_text(json.dumps(d))
    B.build(z, data, out, None, workers=1)
    M, _ = _load(out)
    m = M["id"].index("prov-afg-zim")
    assert M["pv"][m] == 1 and M["q"][m] == 1
    inn = M["inn"][m]
    assert len(inn) == 2 and sum(i[4] for i in inn) == 13  # f4
    assert inn[0][1] == 40  # Alpha batted first (Beta fielded)


def test_a_stated_innings_summary_replaces_the_sum_of_the_player_rows():
    """The WBBL 2026 opener: batters' runs gave Stars 176/3, the card states 192/4 (16 extras, one run-out)."""
    def row(team, opp, **kw):
        return {"player": f"{team}{len(kw)}", "player_id": "", "team": team, "opponent": opp, "runs": "0", "balls": "0", **{k: str(v) for k, v in kw.items()}}

    pl = [row("Stars", "Hurricanes", runs=176, balls=110), row("Hurricanes", "Stars", runs=165, balls=118),
          row("Hurricanes", "Stars", balls_bowled=120, wickets=3), row("Stars", "Hurricanes", balls_bowled=120, wickets=8)]
    d = {"team_a": "Stars", "team_b": "Hurricanes", "winner": "Stars", "toss_winner": "Hurricanes", "toss_decision": "field", "players": pl}
    plain = {"overs": 0, "bpo": 6, "res": 0, "days": 1}
    B._inn_from_totals(plain, d, 0, {})
    assert [(i[2], i[3], i[4], i[16]) for i in plain["inn"]] == [(176, 3, 120, None), (165, 8, 120, None)]  # runs, wkts, balls, extras: unknown
    stated = {"overs": 0, "bpo": 6, "res": 0, "days": 1}
    B._inn_from_totals(stated, {**d, "innings": [{"team": "Stars", "runs": 192, "wickets": 4, "balls": 120}, {"team": "Hurricanes", "runs": 174, "wickets": 8, "balls": 120}]}, 0, {})
    assert [(i[2], i[3], i[4], i[16]) for i in stated["inn"]] == [(192, 4, 120, 16), (174, 8, 120, 9)]  # extras = stated total - batters: 16 and 9


def test_stated_fow_and_fowb_land_on_a_totals_only_match():
    """A totals-only provisional match takes its falls from the card's own batter rows (ball, then score), not from the lists stored beside them."""
    def row(team, opp, **kw):
        return {"player": f"{team}{len(kw)}", "player_id": "", "team": team, "opponent": opp, "runs": "0", "balls": "0", **{k: str(v) for k, v in kw.items()}}

    pl = [row("Stars", "Hurricanes", runs=176, balls=110), row("Hurricanes", "Stars", runs=165, balls=118),
          row("Hurricanes", "Stars", balls_bowled=120, wickets=3), row("Stars", "Hurricanes", balls_bowled=120, wickets=8)]
    d = {"team_a": "Stars", "team_b": "Hurricanes", "winner": "Stars", "toss_winner": "Hurricanes", "toss_decision": "field", "players": pl,
         "innings": [{"team": "Stars", "runs": 192, "wickets": 4, "balls": 120, "fow": [12, 36, 72, 110],  # balls stored as scores, as old files did
                      "card": {"bat": ["a.1.2.0.0.12.10.1.z", "b.2.3.0.0.36.40.1.z", "c.3.4.0.0.72.90.1.z", "d.4.5.0.0.110.150.1.z"]}},
                     {"team": "Hurricanes", "runs": 174, "wickets": 8, "balls": 120, "fow": [6], "fowb": [2]}]}  # no card: nothing to trust
    m = {"overs": 0, "bpo": 6, "res": 0, "days": 1}
    B._inn_from_totals(m, d, 0, {})
    assert m["fow"] == [[10, 40, 90, 150], []]
    assert m["fowb"] == [[12, 36, 72, 110], []]
    assert m["inn"][0][INN_FIELDS.index("mp") + 1] == 60  # packed rows carry the opponent after the team; highest stand 150 - 90, above 192 - 150


def test_a_one_innings_no_result_provisional_keeps_its_scorecard():
    def row(team, opp, **kw):
        return {"player": f"{team}{len(kw)}", "player_id": "", "team": team, "opponent": opp,
                "runs": "0", "balls": "0", **{k: str(v) for k, v in kw.items()}}

    pl = [row("Dolphins", "Titans", runs=13, balls=8, fours=1, sixes=1),
          row("Dolphins", "Titans", runs=15, balls=10, fours=1, sixes=1),
          row("Titans", "Dolphins", balls_bowled=18, runs_conceded=28)]
    d = {"team_a": "Titans", "team_b": "Dolphins", "winner": "", "result": "no result", "toss_winner": "Titans",
         "toss_decision": "field", "players": pl, "innings": [{"team": "Dolphins", "runs": 28, "wickets": 0, "balls": 18}]}
    m = {"overs": 0, "bpo": 6, "res": 2, "days": 1}
    B._inn_from_totals(m, d, 0, {})
    assert len(m["inn"]) == 1 and (m["inn"][0][2], m["inn"][0][3]) == (28, 0) and m["first"] == "Dolphins"


def test_a_scraped_scorecard_counts_run_outs_so_an_all_out_innings_is_a_natural_end():
    """Bowlers' wickets alone read an all-out innings as 9 down when a run-out ended it; 80% of overs then voided a complete match."""
    def row(team, opp, **kw):
        return {"player": f"{team}{len(kw)}", "player_id": "", "team": team, "opponent": opp, "runs": "0", "balls": "0", **{k: str(v) for k, v in kw.items()}}

    def card(beta_wickets, beta_run_outs):
        pl = [row("Alpha", "Beta", runs=150, balls=100), row("Beta", "Alpha", runs=60, balls=70),
              row("Beta", "Alpha", balls_bowled=120, wickets=2),                              # Beta bowls Alpha's full 20 overs
              row("Alpha", "Beta", balls_bowled=72, wickets=beta_wickets, run_outs=beta_run_outs)]  # Beta is bowled out in 12 overs
        return {"team_a": "Alpha", "team_b": "Beta", "winner": "Alpha", "toss_winner": "Alpha", "toss_decision": "bat", "players": pl}

    for wickets, run_outs, wkts, q in ((7, 3, 10, 1), (9, 0, 9, 0), (9, 4, 10, 1)):  # all out by 7 + 3 run-outs; 9 down in 12 overs is a cut-short match; 13 is capped at 10
        m = {"overs": 0, "bpo": 6, "res": 0, "days": 1}
        B._inn_from_totals(m, card(wickets, run_outs), 0, {})
        assert (m["inn"][1][3], m["inn"][1][4], m["q"]) == (wkts, 72, q)


def test_a_scraped_players_catches_and_stumpings_are_kept_and_a_row_with_no_side_is_skipped_not_fatal(tmp_path):
    z, data, out, _ = _out(tmp_path)
    bro = synth.pid(synth.BROOK)
    pl = [{"player": "Harry Brook", "player_id": bro, "team": "Alpha", "opponent": "Beta", "runs": "10", "balls": "8", "catches": "2", "stumpings": "1"},
          {"player": "Harry Brook", "player_id": bro, "team": "", "opponent": "", "runs": "0", "balls": "0", "catches": "1"},  # fielding, no side
          {"player": "Harry Brook", "player_id": bro, "team": "", "opponent": "", "runs": "5", "balls": "6"}]  # batting, no side: used to KeyError in assemble
    (data / "provisional" / "crex-new.json").write_text(json.dumps(_prov("crex-new", "2025-06-01", "Alpha", "Beta", pl)))
    B.build(z, data, out, None, workers=1)  # used to be a KeyError on the empty side
    M, IX = _load(out)
    m, brook = M["id"].index("prov-new"), IX["players"]["id"].index(bro)
    shard = json.loads((out / "p" / f"{int(bro, 16) % IX['nshard']:02d}.json").read_text())
    sh = shard["fld"]
    assert [(sh["ct"][k], sh["st"][k]) for k in range(len(sh["p"])) if sh["p"][k] == brook and sh["m"][k] == m] == [(2, 1)]
    bat = shard["bat"]
    assert [bat["r"][k] for k in range(len(bat["p"])) if bat["p"][k] == brook and bat["m"][k] == m] == [10]


def test_event_host_parses_tour_events():
    national = {"England", "India", "West Indies"}
    assert B.event_host("India tour of England, 2021", national) == "England"
    assert B.event_host("Women's T20 Quadrangular Series (in India)", national) == "India"
    assert B.event_host("ICC World Cup", national) is None
    assert B.event_host("Pakistan tour of England and Ireland", national) is None


def test_committed_js_fixture_is_in_sync(tmp_path):
    """site/tests/fixtures is generated by scripts/make_site_fixture.py; fail loudly when it drifts from the builder."""
    import importlib.util
    from pathlib import Path

    root = Path(__file__).resolve().parents[2]
    spec = importlib.util.spec_from_file_location("make_site_fixture", root / "scripts" / "make_site_fixture.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    mod.generate(tmp_path)
    for name in ("matches.json", "index.json", "expectations.json"):
        committed = root / "site" / "tests" / "fixtures" / ("data" if name != "expectations.json" else "") / name
        fresh = tmp_path / ("data" if name != "expectations.json" else "") / name
        assert committed.read_text() == fresh.read_text(), f"{name} is stale: run python scripts/make_site_fixture.py"


def _prov_game(date, runs, team_a="Alpha", team_b="Beta", extra_players=0):
    pl = [{"player": f"P{i}", "player_id": "", "team": team_a if i < 11 else team_b, "opponent": team_b if i < 11 else team_a,
           "runs": str(runs if i == 0 else 0), "balls": "10"} for i in range(22 + extra_players)]
    return _prov(f"crex-{date}-{runs}", date, team_a, team_b, pl)


def test_consecutive_day_games_between_the_same_sides_are_not_mistaken_for_duplicates(tmp_path):
    z, data, out, _ = _out(tmp_path)  # Base has the short Alpha v Beta game on 2024-06-01 (Brook 10 + Duckett 20 + Kohli 30 + Gill 3 = 63 batter runs)
    canonical_runs = 10 + 20 + 30 + 3
    next_day = _prov_game("2024-06-02", 99)           # different totals the next day: a genuinely different game
    same_game = _prov_game("2024-05-31", canonical_runs)  # same totals one day earlier (time-zone shift): the same game
    for d in (next_day, same_game):
        (data / "provisional" / f"{d['match_id']}.json").write_text(json.dumps(d))
    meta = B.build(z, data, out, None, workers=1)
    assert meta["provisional_matches"] == 1
    M, _ = _load(out)
    assert any("-99" in i for i in M["id"]) and not any(i.endswith(f"-{canonical_runs}") for i in M["id"])


def test_half_scraped_scorecards_are_marked_unreliable(tmp_path):
    z, data, out, _ = _out(tmp_path)
    ok = _prov_game("2025-07-01", 5)
    thin = _prov("crex-thin", "2025-07-02", "Alpha", "Beta", [{"player": "Solo", "player_id": "", "team": "Alpha", "opponent": "Beta", "runs": "3", "balls": "4"}])
    for d in (ok, thin):
        (data / "provisional" / f"{d['match_id']}.json").write_text(json.dumps(d))
    B.build(z, data, out, None, workers=1)
    M, _ = _load(out)
    xq = {M["id"][i]: M["xq"][i] for i in range(len(M["id"]))}
    assert xq["prov-2025-07-01-5"] == 1 and xq["prov-thin"] == 0


def test_crex_names_link_scraped_players_that_link_players_missed_and_photos_are_keyed_by_cricsheet_id(tmp_path, monkeypatch):
    from cricket_site import crex_assets as ca

    sitemaps = {"player": "<urlset><url><loc>https://src.test/player/harry-brook-1IG</loc></url><url><loc>https://src.test/player/ben-duckett-ZZ</loc></url></urlset>",
                "team": "<urlset><url><loc>https://src.test/team/alpha-A1</loc></url></urlset>",
                "series": "<urlset><url><loc>https://src.test/series/alpha-tour-of-beta-2024-S1</loc></url><url><loc>https://src.test/series/alpha-tour-of-beta-2025-S2</loc></url></urlset>"}
    monkeypatch.setattr(ca, "fetch_sitemap", lambda kind: sitemaps[kind])
    z, data, out, _ = _out(tmp_path)
    pl = [{"player": "Harry Brook", "player_id": "", "team": "Alpha", "opponent": "Beta", "runs": "40", "balls": "20", "fours": "3", "sixes": "2"},
          {"player": "Nobody Known", "player_id": "", "team": "Alpha", "opponent": "Beta", "runs": "5", "balls": "4"}] + [
          {"player": f"F{i}", "player_id": "", "team": "Alpha" if i < 10 else "Beta", "opponent": "Beta" if i < 10 else "Alpha", "runs": "0", "balls": "0"} for i in range(20)]
    d = _prov("crex-new", "2025-06-01", "Alpha", "Beta", pl)
    (data / "provisional" / "crex-new.json").write_text(json.dumps(d))
    meta = B.build(z, data, out, None, workers=1, photos=True, crex_cache=tmp_path / "cache")
    assert meta["provisional_rows_linked"] == 1 and meta["provisional_rows_unlinked"] == 21
    M, IX = _load(out)
    brook = synth.pid(synth.BROOK)
    shard = json.loads((out / "p" / f"{int(brook, 16) % IX['nshard']:02d}.json").read_text())["bat"]
    m = M["id"].index("prov-new")
    assert any(shard["m"][k] == m and shard["r"][k] == 40 for k in range(len(shard["p"])) if IX["players"]["id"][shard["p"][k]] == brook)
    ph = json.loads((out / "photos.json").read_text())
    assert ph["p"][brook] == "c:1IG" and ph["p"][synth.pid(synth.DUCKETT)] == "c:ZZ"   # keyed by Base id, so a shifting index cannot mismatch photos
    assert ph["l"] == {"alpha tour of beta 2024": "S2", "alpha tour of beta 2025": "S2"}   # league logos: the newest season of the same series, the keys folded with one space (as the site folds); "Beta tour of Alpha" is another series and has none
    assert (tmp_path / "cache" / "crex_match.json").exists()


def test_bookmaker_feed_is_odds_only_never_a_fixture_or_start_time(tmp_path):
    (tmp_path / "fixtures").mkdir()
    (tmp_path / "fixtures" / "upcoming.csv").write_text(
        "start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url\n"
        "2026-10-23T05:00Z,afg-u19-x-14SY,Afghanistan U19 vs Bangladesh U19,ODI,male,Afghanistan U19,Bangladesh U19,Oman,Live,u\n"
        "2026-10-23T11:30Z,afg-zim-x,ODI Tri-Nation,ODI,male,Afghanistan,Zimbabwe,Sharjah,Upcoming,u\n")
    vb = tmp_path / "vb"
    vb.mkdir()
    (vb / "value_bets_latest.json").write_text(json.dumps({"events_in_window": [
        {"event": "male|afghanistan|bangladesh|2026-10-23", "start_ist": "2026-10-23 10:30 IST", "format": None},
        {"event": "male|dolphins|badgers|2026-10-23", "start_ist": "2026-10-23 21:30 IST", "format": "T20"}]}))
    fx = B.build_fixtures(tmp_path, vb, {})
    assert [(f["a"], f["start"], f["source"]) for f in fx] == [
        ("Afghanistan U19", "2026-10-23T05:00Z", "src"), ("Afghanistan", "2026-10-23T11:30Z", "src")]


def test_a_priced_match_the_schedule_has_not_reached_yet_gets_a_stop_gap_fixture_until_the_schedule_lists_it(tmp_path):
    (tmp_path / "fixtures").mkdir()
    csv_p = tmp_path / "fixtures" / "upcoming.csv"
    head = "start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url,result\n"
    csv_p.write_text(head + "2040-10-29T11:15Z,x,S,T20,male,Karnali Yaks,Biratnagar Kings,V,Upcoming,u,\n")
    vb = tmp_path / "value_bets" / "out"
    vb.mkdir(parents=True)
    arc = tmp_path / "value_bets" / "archive" / "2040-10"
    arc.mkdir(parents=True)
    def book(name, **k):
        (arc / f"{name}.json").write_text(json.dumps({"match": "Afghanistan vs Zimbabwe", "start_utc": "2040-10-29T14:30:00Z", "fixture": None, "lines": [{"fmt": "T20"}], **k}))

    book("2040-10-29-afghanistan-v-zimbabwe")
    book("2040-10-29-old", match="A vs B", fixture={"id": "x"})   # already linked to a schedule row once: not a stop-gap
    book("2000-10-29-a-v-b", match="A vs B", start_utc="2000-10-29T14:30:00Z")   # long over
    (arc / "broken.json").write_text("{")
    fx = B.build_fixtures(tmp_path, vb, {})
    assert [(f["id"], f["fmt"], f["gender"], f["source"]) for f in fx] == [
        ("2040-10-29-karnali-yaks-v-biratnagar-kings", "T20", "male", "src"), ("2040-10-29-afghanistan-v-zimbabwe", "T20", "male", "books")]
    csv_p.write_text(head + "2040-10-29T14:30Z,y,S,T20,male,Afghanistan,Zimbabwe,Sharjah,Upcoming,u,\n")
    (f,) = B.build_fixtures(tmp_path, vb, {})
    assert (f["source"], f["venue"]) == ("src", "Sharjah")


def test_schedule_coverage_prevents_odds_only_fixtures_from_resurfacing(tmp_path):
    from datetime import datetime, timezone

    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    (fixtures / "upcoming.csv").write_text("start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url,result\n")
    (fixtures / "coverage.txt").write_text("2026-11-27T06:00Z 2026-12-01T06:00Z\n")
    archive = tmp_path / "archive" / "2026-11"
    archive.mkdir(parents=True)
    entries = {
        "2026-11-28-sri-lanka-w-v-pakistan-w": ("Sri Lanka (W) vs Pakistan (W)", "2026-11-28T05:00Z", "T20", None),
        "moved": ("Eagles vs Tuskers", "2026-11-28T07:00Z", "T20", None),
        "stumps": ("India vs Australia", "2026-11-28T05:00Z", "Test", {"id": "test", "fmt": "Test"}),
        "beyond": ("England vs Pakistan", "2026-12-02T05:00Z", "T20", None),
    }
    for name, (match, start, fmt, fixture) in entries.items():
        (archive / f"{name}.json").write_text(json.dumps({
            "match": match, "start_utc": start, "fixture": fixture, "lines": [{"fmt": fmt}],
        }))
    for hour in (6, 8):  # the missing fixture stays hidden on either side of its nominal start
        now = datetime(2026, 11, 28, hour, tzinfo=timezone.utc)
        rows = B.build_fixtures(tmp_path, tmp_path / "out", {}, now)
        assert [(r["a"], r["status"]) for r in rows] == [("India", "Started"), ("England", "Upcoming")]
    (fixtures / "coverage.txt").unlink()
    assert {r["a"] for r in B.build_fixtures(tmp_path, tmp_path / "out", {}, now)} == {"India", "England", "Eagles"}


def test_book_lines_are_copied_into_the_site_data_and_a_missing_or_broken_file_never_fails_the_build(tmp_path):
    z, data, out, _ = _out(tmp_path)
    vb = tmp_path / "vb"
    vb.mkdir()
    doc = {"generated_at_utc": "2026-10-26T10:00:00Z", "lines": [{"pid": "ab12", "stat": "runs", "fmt": "T20", "line": 17.5, "books": [{"source": "smarkets", "over": 1.9, "under": 2.0}]}],
           "events": [{"match": "A vs B", "start_utc": "2026-10-27T07:00:00Z", "markets": ["batter_runs"], "sources": ["smarkets"], "n": 2}],
           "fancy": [{"match": "A vs B", "key": "match_runs", "scope": "match", "team": None, "line": 300.5, "over": 1.9, "under": 1.9}],
           "moves": [{"t": "line", "match": "A vs B", "pid": "ab12", "stat": "runs", "source": "smarkets", "open": 16.5, "line": 17.5, "at": "2026-10-26T09:00:00Z", "n": 1}]}
    (vb / "book_lines.json").write_text(json.dumps(doc))
    B.build(z, data, out, vb, workers=1)
    assert json.loads((out / "lines.json").read_text()) == doc
    (vb / "book_lines.json").write_text('{"lines": [')  # half-written
    B.build(z, data, tmp_path / "out2", vb, workers=1)
    assert json.loads((tmp_path / "out2" / "lines.json").read_text()) == {"generated_at_utc": "", "lines": [], "events": [], "fancy": [], "moves": []}
    B.build(z, data, tmp_path / "out3", None, workers=1)  # no value-bets output at all
    assert json.loads((tmp_path / "out3" / "lines.json").read_text())["lines"] == []


def _src_players(monkeypatch, *slugs):
    from cricket_site import crex_assets as ca

    sitemaps = {"player": "<urlset>" + "".join(f"<url><loc>https://src.test/player/{s}</loc></url>" for s in slugs) + "</urlset>",
                "team": "<urlset><url><loc>https://src.test/team/alpha-A1</loc></url></urlset>"}
    monkeypatch.setattr(ca, "fetch_sitemap", lambda kind: sitemaps[kind])


def _vb(tmp_path, lines):
    vb = tmp_path / "vb" / "out"
    vb.mkdir(parents=True)
    (vb / "book_lines.json").write_text(json.dumps({"generated_at_utc": "t", "lines": lines, "events": [], "fancy": []}))
    return vb


def _line(pid, player, book_name=None):
    return {"pid": pid, "player": player, **({"book_name": book_name} if book_name else {}), "stat": "runs", "fmt": "T20", "line": 10.5,
            "books": [{"source": "bet365", "kind": "bookmaker", "over": 1.9, "under": 1.9}]}


def test_the_identity_table_links_the_books_and_hand_checked_links_and_gives_them_to_photos_and_scraped_names(tmp_path, monkeypatch):
    _src_players(monkeypatch, "harry-brook-1IG", "shubman-gill-SG", "run-machine-RM")
    z, data, out, _ = _out(tmp_path)
    brook, gill, kohli = (synth.pid(n) for n in (synth.BROOK, "G Gill", synth.KOHLI))
    (data / "mappings").mkdir()
    (data / "mappings" / "player_identity.csv").write_text(f"player_id,source_id,note\n{kohli},RM,checked by hand: V Kohli is Run Machine\n")
    vb = _vb(tmp_path, [_line(gill, "G Gill", "Shubman Gill"), _line(brook, "HC Brook", "Harry Brook")])
    pl = [{"player": "Run Machine", "player_id": "", "team": "Alpha", "opponent": "Beta", "runs": "33", "balls": "20"}] + [
          {"player": f"F{i}", "player_id": "", "team": "Alpha" if i < 10 else "Beta", "opponent": "Beta" if i < 10 else "Alpha", "runs": "0", "balls": "0"} for i in range(21)]
    (data / "provisional" / "crex-new.json").write_text(json.dumps(_prov("crex-new", "2025-06-01", "Alpha", "Beta", pl)))
    meta = B.build(z, data, out, vb, workers=1, photos=True, crex_cache=tmp_path / "cache")
    ident = json.loads((out / "identity.json").read_text())
    assert ident["s"] == {brook: "1IG", gill: "SG", kohli: "RM"}, "Brook by the photo matcher, Gill by the name the books use, Kohli by hand"
    assert ident["b"] == {gill: ["Shubman Gill"], brook: ["Harry Brook"]}
    assert (meta["identity_linked"], meta["identity_review"]) == (3, 0) and not (out / "identity_review.json").exists()
    ph = json.loads((out / "photos.json").read_text())["p"]
    assert (ph[gill], ph[kohli], ph[brook]) == ("c:SG", "c:RM", "c:1IG"), "a linked player gets his source photo"
    assert [r for r in json.loads((out / "crex_index.json").read_text())["players"] if r[0] == "RM"] == [["RM", "run machine", kohli]]
    assert meta["provisional_rows_linked"] == 1, "the scraped name 'Run Machine' is Kohli now"
    M, IX = _load(out)
    shard = json.loads((out / "p" / f"{int(kohli, 16) % IX['nshard']:02d}.json").read_text())["bat"]
    m = M["id"].index("prov-new")
    assert any(shard["m"][k] == m and shard["r"][k] == 33 for k in range(len(shard["p"])) if IX["players"]["id"][shard["p"][k]] == kohli)


def test_a_priced_player_who_could_not_be_linked_goes_to_the_review_list_and_a_stale_list_is_removed(tmp_path, monkeypatch):
    _src_players(monkeypatch, "harry-brook-1IG", "vaibhav-sooryavanshi-DBT")
    z, data, out, _ = _out(tmp_path)
    gill = synth.pid("G Gill")
    vb = _vb(tmp_path, [_line(gill, "V Gill", "Vaibhav Gillanshi")])
    meta = B.build(z, data, out, vb, workers=1, photos=True, crex_cache=tmp_path / "cache")
    (r,) = json.loads((out / "identity_review.json").read_text())
    assert (r["pid"], r["name"], r["books"], r["why"]) == (gill, "G Gill", ["Vaibhav Gillanshi"], "no source player has this name") and meta["identity_review"] == 1
    assert gill not in json.loads((out / "identity.json").read_text())["s"]
    B.build(z, data, out, None, workers=1, photos=True, crex_cache=tmp_path / "cache")  # nothing priced any more
    assert not (out / "identity_review.json").exists()


def test_the_sitemap_lists_the_fixtures_with_a_date_and_robots_keeps_crawlers_off_the_api(tmp_path):
    A = {"pids": [], "pstat": {}, "ms": [{"venue": "Ground", "event": "", "teams": []} for _ in range(8)], "events": [], "team_ix": {}, "venues": ["Ground"]}
    out = tmp_path / "public" / "data"
    out.mkdir(parents=True)
    n = B.build_sitemap(out, A, {}, "https://example.test/", [{"id": "2026-10-29-afghanistan-v-zimbabwe"}])
    sm = (tmp_path / "public" / "sitemap.xml").read_text()
    assert "<loc>https://example.test/fixture/2026-10-29-afghanistan-v-zimbabwe</loc><lastmod>" in sm and n == len(sm.split("<url>")) - 1
    assert "<loc>https://example.test/venue/0</loc>" in sm
    assert "<loc>https://example.test/blog</loc>" in sm and "<loc>https://example.test/blog/tipster-report-month</loc>" in sm and "/blog/tipster-report-week-2026-11-02<" in sm and "/blog/tipster-report-month-2026-11<" in sm
    assert "/privacy" not in sm and "/terms" not in sm and "/disclaimer" not in sm and "/docs" not in sm and "/privacy-policy" not in sm
    robots = (tmp_path / "public" / "robots.txt").read_text()
    assert "Disallow: /api/" in robots and "Disallow: /data/" in robots
    assert robots.index("User-agent: Twitterbot") < robots.index("Disallow: /api/")
    assert "User-agent: Twitterbot\nAllow: /" in robots
    # Google renders the app: it may read the data files and the gate, and no other /api/ route
    assert "User-agent: Googlebot\nUser-agent: Google-InspectionTool\nAllow: /\nAllow: /api/gate\nDisallow: /api/\n\n" in robots
    for bot in ("GPTBot", "ClaudeBot", "CCBot", "Google-Extended", "Bytespider", "SemrushBot"):  # training crawlers and SEO scrapers
        assert f"User-agent: {bot}\nDisallow: /\n" in robots
    for bot in ("ChatGPT-User", "OAI-SearchBot", "Claude-User", "Claude-SearchBot", "PerplexityBot", "Perplexity-User"):  # assistants and AI search follow the `*` rules: pages yes, /api/ and /data/ no
        assert f"User-agent: {bot}" not in robots
    assert "User-agent: Bingbot" not in robots and "User-agent: Googlebot\nDisallow: /\n" not in robots  # search engines stay allowed


def test_a_priced_test_day_is_not_a_second_fixture_beside_the_schedules_test(tmp_path):
    from datetime import datetime, timezone

    arc = tmp_path / "value_bets" / "archive" / "2026-10"
    arc.mkdir(parents=True)
    vb = tmp_path / "value_bets" / "out"
    vb.mkdir(parents=True)

    def book(name, start):
        (arc / f"{name}.json").write_text(json.dumps({"match": "Bangladesh vs West Indies", "start_utc": start, "fixture": None, "lines": [{"fmt": "Test"}]}))

    book("day2", "2026-10-29T03:30:00Z")   # the books' list for the Test's second day
    book("later", "2026-11-10T03:30:00Z")  # a different match of the series
    now = datetime(2026, 10, 29, 3, 0, tzinfo=timezone.utc)
    test = [{"start": "2026-10-28T03:30Z", "fmt": "Test", "a": "Bangladesh", "b": "West Indies"}]
    assert [r["start"] for r in B._unscheduled_priced(vb, test, now=now)] == ["2026-11-10T03:30Z"]  # day 2 is the schedule's Test
    t20 = [{**test[0], "fmt": "T20"}]
    assert [r["start"] for r in B._unscheduled_priced(vb, t20, now=now)] == ["2026-10-29T03:30Z", "2026-11-10T03:30Z"]  # a T20 a day apart is another match


def test_duplicate_unscheduled_archive_starts_across_midnight_publish_one_fixture(tmp_path):
    from datetime import datetime, timezone

    arc = tmp_path / "archive" / "2026-11"
    arc.mkdir(parents=True)
    for start in ("2026-11-10T21:50:00Z", "2026-11-11T01:50:00Z", "2026-11-12T01:50:00Z"):
        (arc / f"{start[:10]}.json").write_text(json.dumps({
            "match": "SCG Gov XI vs ADF Tour", "start_utc": start, "fixture": None, "lines": [],
        }))
    rows = B._unscheduled_priced(tmp_path / "out", [], now=datetime(2026, 11, 11, 2, tzinfo=timezone.utc))
    assert [r["start"] for r in rows] == ["2026-11-10T21:50Z", "2026-11-12T01:50Z"]
    assert len(list(arc.glob("*.json"))) == 3


def test_a_priced_test_the_schedule_dropped_comes_back_from_its_archive(tmp_path):
    from datetime import datetime, timezone

    arc = tmp_path / "value_bets" / "archive" / "2026-10"
    arc.mkdir(parents=True)
    vb = tmp_path / "value_bets" / "out"
    vb.mkdir(parents=True)
    (arc / "2026-10-27-south-africa-v-australia.json").write_text(json.dumps({
        "match": "South Africa vs Australia", "start_utc": "2026-10-27T08:30:00Z",
        "fixture": {"id": "2026-10-27-south-africa-v-australia", "start": "2026-10-27T08:30Z", "fmt": "Test",
                    "gender": "male", "a": "South Africa", "b": "Australia", "venue": "Newlands, Cape Town",
                    "series": "Australia tour of South Africa 2026"},
        "lines": [{"fmt": "Test"}],
    }))
    now = datetime(2026, 10, 30, 12, 0, tzinfo=timezone.utc)
    got = B._unscheduled_priced(vb, [], now=now)
    assert [(r["a"], r["status"], r["venue"], r["series"]) for r in got] == [
        ("South Africa", "Started", "Newlands, Cape Town", "Australia tour of South Africa 2026")]
    listed = [{"start": "2026-10-27T08:30Z", "fmt": "Test", "a": "South Africa", "b": "Australia"}]
    assert B._unscheduled_priced(vb, listed, now=now) == []


def test_a_saved_one_day_match_filed_as_a_test_is_not_kept_as_one(tmp_path):
    arc = tmp_path / "value_bets" / "archive" / "2026-12"
    arc.mkdir(parents=True)
    vb = tmp_path / "value_bets" / "out"
    vb.mkdir(parents=True)
    (arc / "2026-12-12-central-hinds-women-v-canterbury-magicians-women.json").write_text(json.dumps({
        "match": "Central Hinds Women vs Canterbury Magicians Women", "start_utc": "2026-12-12T21:30:00Z",
        "competition": "Hallyburton Johnstone Shield. Women", "lines": [{"fmt": "Test"}],
    }))
    # 10 hours after the start it is listed, as the one-day match it is
    got = B._unscheduled_priced(vb, [], now=datetime(2026, 12, 13, 7, 30, tzinfo=timezone.utc))
    assert [(r["fmt"], r["status"]) for r in got] == [("ODI", "Started")]
    # 43 hours after, with no result, it is gone: a one-day match stays 24 hours, a Test would stay 6 days
    assert B._unscheduled_priced(vb, [], now=datetime(2026, 12, 14, 16, 30, tzinfo=timezone.utc)) == []


def test_a_match_named_by_its_sides_joins_the_series_of_its_siblings():
    rows = [{"start": "2026-10-27T14:30Z", "a": "Afghanistan", "b": "Zimbabwe", "series": "Afghanistan vs Zimbabwe in UAE 2026"},
            {"start": "2026-11-01T14:30Z", "a": "Afghanistan", "b": "Zimbabwe", "series": "AFG vs ZIM"},
            {"start": "2026-11-01T14:30Z", "a": "Oman", "b": "Nepal", "series": "OMN vs NEP"},                      # no sibling: stays as it is
            {"start": "2027-03-01T14:30Z", "a": "Afghanistan", "b": "Zimbabwe", "series": "AFG vs ZIM"}]            # months away: another series
    B._name_series(rows)
    assert [r["series"] for r in rows] == ["Afghanistan vs Zimbabwe in UAE 2026", "Afghanistan vs Zimbabwe in UAE 2026", "OMN vs NEP", "AFG vs ZIM"]


def test_a_scraped_matchs_event_takes_the_base_name_of_the_same_league_so_a_live_season_sits_with_its_history():
    canonical = [{"event": "Women's Big Bash League", "gender": 1}, {"event": "Big Bash League", "gender": 0}, {"event": "Indian Premier League", "gender": 0},
                 {"event": "Alpha tour of Beta, 2024", "gender": 0}, {"event": "Alpha tour of Beta, 2025", "gender": 0}, {"event": "", "gender": 0}]
    table = B.canonical_events(canonical)
    assert B.base_event("Womens Big Bash League", 1, table) == "Women's Big Bash League"       # no apostrophe in the scrape
    assert B.base_event("Big Bash League 2026-27", 0, table) == "Big Bash League"              # a season in the name
    assert B.base_event("Big Bash League", 1, table) == "Big Bash League"                      # a women's match is never put in the men's league: left as scraped
    assert B.base_event("Women's Big Bash League", 1, table) == "Women's Big Bash League"
    assert B.base_event("IPL 2026", 0, table) == "IPL 2026"                                    # another name for it: left as scraped
    assert B.base_event("Alpha tour of Beta, 2026", 0, table) == "Alpha tour of Beta, 2026"    # two Base names share one league key: no guess
    assert B.base_event("", 0, table) == ""


def test_a_priced_match_the_books_name_differently_is_not_a_second_fixture(tmp_path):
    """The schedule says "Dolphins v Rocks", the archive file of the books' pull "Dolphins vs Boland" (no schedule row linked): one fixture, the schedule's."""
    from datetime import datetime, timezone

    arc = tmp_path / "value_bets" / "archive" / "2026-11"
    arc.mkdir(parents=True)
    vb = tmp_path / "value_bets" / "out"
    vb.mkdir(parents=True)
    (arc / "2026-11-01-dolphins-v-boland.json").write_text(json.dumps({"match": "Dolphins vs Boland", "start_utc": "2026-11-01T08:00:00Z", "fixture": None, "lines": [{"fmt": "T20"}]}))
    now = datetime(2026, 11, 1, 9, 0, tzinfo=timezone.utc)
    sched = [{"start": "2026-11-01T08:00Z", "fmt": "T20", "a": "Dolphins", "b": "Rocks"}]
    assert B._unscheduled_priced(vb, sched, now=now) == []
    assert [r["a"] for r in B._unscheduled_priced(vb, [], now=now)] == ["Dolphins"]  # with no schedule row it is still the stop-gap
    (tmp_path / "fixtures").mkdir()
    (tmp_path / "fixtures" / "upcoming.csv").write_text("start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url,result\n"
                                                         "2026-11-01T08:00Z,x,CSA,T20,male,Dolphins,Rocks,Kingsmead,Upcoming,,\n")
    assert [f["id"] for f in B.build_fixtures(tmp_path, vb, {})] == ["2026-11-01-dolphins-v-rocks"]


def test_a_started_priced_match_nothing_lists_is_started_not_live(tmp_path):
    """1 Nov 2026: two pro50 matches the books priced (fancy only, no schedule row, no live-feed row) were published as Live by the clock alone and showed a LIVE badge with no score and no players."""
    from datetime import datetime, timezone

    arc = tmp_path / "value_bets" / "archive" / "2026-11"
    arc.mkdir(parents=True)
    vb = tmp_path / "value_bets" / "out"
    vb.mkdir(parents=True)

    def book(name, match, start, **k):
        (arc / f"{name}.json").write_text(json.dumps({"match": match, "start_utc": start, "fixture": None, "lines": [], "fancy": [{"key": "match_runs"}], **k}))

    book("2026-11-01-eagles-v-tuskers", "Eagles vs Tuskers", "2026-11-01T07:30:00Z")
    book("2026-11-01-mid-west-rhinos-v-mountaineers", "MID West Rhinos vs Mountaineers", "2026-11-01T07:30:00Z")
    book("2026-11-01-later", "Lions vs Titans", "2026-11-01T12:00:00Z")
    book("2026-10-31-over", "Dolphins vs Boland", "2026-10-31T07:30:00Z")                                            # past its 24 h keep window: gone
    book("2026-11-01-resulted", "Namibia vs Ireland", "2026-11-01T05:00:00Z", fixture={"start": "2026-11-01T05:00Z", "fmt": "T20", "gender": "male", "a": "Namibia", "b": "Ireland", "result": "Namibia won by 3 wickets"})
    now = datetime(2026, 11, 1, 10, 30, tzinfo=timezone.utc)                                                          # 3 hours after the first two began
    got = {r["a"]: (r["status"], r["source"]) for r in B._unscheduled_priced(vb, [], now=now)}
    assert got == {"Eagles": ("Started", "books"), "MID West Rhinos": ("Started", "books"), "Lions": ("Upcoming", "books"), "Namibia": ("Completed", "books")}
    # the schedule's own row replaces the stop-gap and carries the schedule's word, Live included
    sched = [{"start": "2026-11-01T07:30Z", "fmt": "", "a": "Eagles", "b": "Tuskers", "status": "Live", "source": "src"}]
    assert "Eagles" not in {r["a"] for r in B._unscheduled_priced(vb, sched, now=now)}


def _archive_test(arc, name, match, start, **extra):
    (arc / f"{name}.json").write_text(json.dumps({"id": name, "match": match, "start_utc": start, "lines": [{"fmt": "Test"}], **extra}))


def test_a_priced_test_the_schedule_has_dropped_is_started_until_its_fixture_has_a_result_and_gone_a_day_after_it_ended(tmp_path):
    from datetime import datetime, timezone

    arc = tmp_path / "value_bets" / "archive" / "2026-10"
    arc.mkdir(parents=True)
    vb = tmp_path / "value_bets" / "out"
    vb.mkdir(parents=True)
    start = "2026-10-28T09:00:00Z"
    fixture = {"start": start, "fmt": "Test"}
    _archive_test(arc, "2026-10-28-sa-v-aus", "South Africa vs Australia", start, fixture={**fixture, "a": "South Africa", "b": "Australia", "result": ""})              # at stumps
    _archive_test(arc, "2026-10-28-ban-v-wi", "Bangladesh vs West Indies", start, fixture={**fixture, "a": "Bangladesh", "b": "West Indies", "result": "West Indies won by 5 wickets"},
                  settled_at="2026-10-31T10:00:00Z", results=[{"pid": "a", "stat": "runs", "value": 3}])
    _archive_test(arc, "2026-10-28-ind-v-eng", "India vs England", start)                                                                                               # never on the schedule
    by = lambda now: {f["a"]: (f["status"], f["result"]) for f in B._unscheduled_priced(vb, [], now=now)}  # noqa: E731
    day5 = datetime(2026, 11, 1, 9, 0, tzinfo=timezone.utc)   # the Test with a result ended 31 Oct 10:00: listed until 1 Nov 10:00
    assert by(day5) == {"South Africa": ("Started", ""), "Bangladesh": ("Completed", "West Indies won by 5 wickets"), "India": ("Started", "")}
    assert set(by(datetime(2026, 11, 1, 11, 0, tzinfo=timezone.utc))) == {"South Africa", "India"}   # a Test with no result yet keeps its 6 days
    assert by(datetime(2026, 11, 3, 10, 0, tzinfo=timezone.utc)) == {}


def test_a_priced_test_expires_from_the_start_it_publishes(tmp_path):
    from datetime import datetime, timezone

    arc = tmp_path / "archive" / "2026-11"
    arc.mkdir(parents=True)
    vb = tmp_path / "out"
    start = "2026-11-02T03:00Z"
    _archive_test(arc, "2026-11-02-a-v-b", "A vs B", "2026-11-02T08:00Z", fixture={"start": start, "fmt": "Test"})
    before = datetime(2026, 11, 8, 2, 59, tzinfo=timezone.utc)
    assert [(r["start"], r["status"]) for r in B._unscheduled_priced(vb, [], now=before)] == [(start, "Started")]
    after = datetime(2026, 11, 8, 4, 50, tzinfo=timezone.utc)
    assert B._unscheduled_priced(vb, [], now=after) == []


def test_a_scheduled_test_leaves_the_fixtures_a_day_after_it_ended_and_nothing_else_does(tmp_path):
    from datetime import datetime, timezone

    (tmp_path / "fixtures").mkdir()
    head = "start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url,result\n"
    (tmp_path / "fixtures" / "upcoming.csv").write_text(head
        + "2026-10-28T09:00Z,a,S,Test,male,South Africa,Australia,Newlands,Live,u,\n"            # ended 31 Oct 10:00 (settled_at)
        + "2026-10-28T09:00Z,b,S,Test,male,Bangladesh,West Indies,Mirpur,Live,u,\n"              # whole-match result stored before settled_at existed
        + "2026-10-28T09:00Z,c,S,Test,male,India,England,Mumbai,Live,u,\n"                       # no result yet
        + "2026-11-05T09:00Z,d,S,Test,male,South Africa,Australia,Durban,Upcoming,u,\n"          # the next Test of the series, a match of its own
        + "2026-10-31T09:00Z,e,S,T20,male,South Africa,Australia,Newlands,Completed,u,won\n")    # limited overs: not this rule's business
    arc = tmp_path / "value_bets" / "archive" / "2026-10"
    arc.mkdir(parents=True)
    vb = tmp_path / "value_bets" / "out"
    vb.mkdir(parents=True)
    start = "2026-10-28T09:00:00Z"
    _archive_test(arc, "2026-10-28-south-africa-v-australia", "South Africa vs Australia", start, settled_at="2026-10-31T10:00:00Z", results=[{"pid": "a", "stat": "runs", "value": 3}])
    _archive_test(arc, "2026-10-28-bangladesh-v-west-indies", "Bangladesh vs West Indies", start, results=[{"pid": "a", "stat": "runs", "value": 3}])
    listed = lambda now: sorted((f["a"], f["start"][:10]) for f in B.build_fixtures(tmp_path, vb, {}, now=now))  # noqa: E731
    everything = [("Bangladesh", "2026-10-28"), ("India", "2026-10-28"), ("South Africa", "2026-10-28"), ("South Africa", "2026-10-31"), ("South Africa", "2026-11-05")]
    assert listed(datetime(2026, 11, 1, 9, 0, tzinfo=timezone.utc)) == everything                       # 23 h after the result, and day 5 starts 1 Nov 09:00
    assert listed(datetime(2026, 11, 1, 11, 0, tzinfo=timezone.utc)) == [x for x in everything if x != ("South Africa", "2026-10-28")]
    assert listed(datetime(2026, 11, 2, 10, 0, tzinfo=timezone.utc)) == [("India", "2026-10-28"), ("South Africa", "2026-10-31"), ("South Africa", "2026-11-05")]   # no end recorded: start of day 5 + 24 h
    assert listed(datetime(2026, 11, 4, 10, 0, tzinfo=timezone.utc))[0] == ("India", "2026-10-28"), "a Test with no result keeps its place until the schedule itself lets go"


def test_the_weather_flag_is_published_per_match_for_the_data_guard(tmp_path):
    z, data, out, _ = _out(tmp_path)
    pl = [{"player": "A One", "player_id": "", "team": "Alpha", "opponent": "Beta", "runs": "40", "balls": "20"}]
    for mid, margin in (("crex-wet", "5 runs (DLS method)"), ("crex-dry", "5 runs")):
        (data / "provisional" / f"{mid}.json").write_text(json.dumps(_prov(mid, "2025-06-01" if mid == "crex-wet" else "2025-06-02", "Alpha", "Beta", pl, result_margin=margin)))
    B.build(z, data, out, None, workers=1)
    M, _ = _load(out)
    assert len(M["dls"]) == len(M["id"]) and set(M["dls"]) <= {0, 1}
    assert (M["dls"][M["id"].index("prov-wet")], M["dls"][M["id"].index("prov-dry")]) == (1, 0)


def test_untracked_formats_and_series_are_not_published(tmp_path):
    """Matches in config/untracked.json stay in the data and the archive but get no fixture row; emptying the file turns them back on."""
    cfg = tmp_path / "u.json"
    cfg.write_text('{"formats": ["FC"], "series": ["Ranji"]}', encoding="utf-8")
    assert B._untracked(cfg) == ({"FC"}, ["ranji"])
    assert B._untracked(tmp_path / "missing.json") == (set(), [])
    assert "FC" in B._untracked()[0]  # the shipped config hides first-class
    (tmp_path / "fixtures").mkdir()
    (tmp_path / "fixtures" / "upcoming.csv").write_text(
        "start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url,result\n"
        "2026-11-05T00:00Z,1,Shield,FC,male,Victoria,Queensland,V,Live,/u,\n"
        "2026-11-09T00:00Z,2,Shield,FC,male,Tasmania,South Australia,V,Upcoming,/u,\n", encoding="utf-8")
    got = B.build_fixtures(tmp_path, None, {}, datetime(2026, 11, 6, tzinfo=timezone.utc))
    assert [(f["a"], f["status"]) for f in got] == [("Victoria", "Live")]  # in play: listed whatever the config hides


def _minted_game(date, mid, name, pid, n=22):
    """A scraped game where one player carries an id `link-players` minted (nothing in Base names him)."""
    pl = [{"player": name if i == 0 else f"P{i}", "player_id": pid if i == 0 else "", "team": "Alpha" if i < 11 else "Beta", "opponent": "Beta" if i < 11 else "Alpha",
           "runs": "21" if i == 0 else "0", "balls": "10"} for i in range(n)]
    return _prov(mid, date, "Alpha", "Beta", pl)


def test_a_player_only_scraped_matches_know_is_matched_by_his_full_name(tmp_path, monkeypatch):
    """Dewan Marais had no face: Base's names are initials and the photo matcher only looked at Base players, so a minted id (name = the id) never met the source's list."""
    _src_players(monkeypatch, "dewan-marais-9PP", "harry-brook-1IG")
    z, data, out, _ = _out(tmp_path)
    (data / "provisional" / "crex-m.json").write_text(json.dumps(_minted_game("2025-06-01", "crex-m", "Dewan Marais", "deadbeef")))
    people = B.provisional_people(data, {})
    assert people["deadbeef"] == {"name": "Dewan Marais", "n": 1, "last": "2025-06-01"} and "" not in people
    assert B.provisional_people(data, {"deadbeef": "D Marais"}) == {}, "a player Base names is Base's to match"
    B.build(z, data, out, None, workers=1, photos=True, crex_cache=tmp_path / "cache")
    ph = json.loads((out / "photos.json").read_text())["p"]
    assert ph["deadbeef"] == "c:9PP" and ph[synth.pid(synth.BROOK)] == "c:1IG"


def test_a_source_player_the_list_dropped_keeps_his_face_and_a_remembered_namesake_never_breaks_a_link_that_works(tmp_path, monkeypatch):
    """1500+ players had a photo link in an earlier build and none now: the source's list drifts. Pass 1 is the old behaviour, so a remembered name only adds."""
    _src_players(monkeypatch, "ben-duckett-ZZ")                      # today's list: Duckett only; Brook's page dropped off it
    z, data, out, _ = _out(tmp_path)
    remembered = [("harry brook", "1IG"), ("ben duckett", "ZZ"), ("brian duckett", "BD")]  # a remembered namesake of Duckett, same surname and first initial
    monkeypatch.setattr(B, "source_memory", lambda: (remembered, set()))
    B.build(z, data, out, None, workers=1, photos=True, crex_cache=tmp_path / "cache")
    ph = json.loads((out / "photos.json").read_text())["p"]
    assert ph[synth.pid(synth.BROOK)] == "c:1IG", "remembered, so the face we hold is kept"
    assert ph[synth.pid(synth.DUCKETT)] == "c:ZZ", "matched on today's list alone; the remembered Brian Duckett cannot make him ambiguous"
    assert any(r[0] == "1IG" for r in json.loads((out / "crex_index.json").read_text())["players"])


def test_a_stock_avatar_is_not_a_photo_the_commons_photo_replaces_it_and_the_identity_link_stays(tmp_path, monkeypatch):
    _src_players(monkeypatch, "harry-brook-1IG", "ben-duckett-ZZ")
    z, data, out, _ = _out(tmp_path)
    monkeypatch.setattr(B, "source_memory", lambda: ([], {"1IG"}))   # the picture stored for 1IG is one many players share
    vb = _vb(tmp_path, [_line(synth.pid(synth.BROOK), "HC Brook", "Harry Brook")])
    meta = B.build(z, data, out, vb, workers=1, photos=True, crex_cache=tmp_path / "cache")
    ph = json.loads((out / "photos.json").read_text())["p"]
    assert synth.pid(synth.BROOK) not in ph and ph[synth.pid(synth.DUCKETT)] == "c:ZZ"
    assert json.loads((out / "identity.json").read_text())["s"][synth.pid(synth.BROOK)] == "1IG", "live matching still knows who he is"
    assert (meta["priced_players"], meta["priced_with_photo"]) == (1, 0)


def test_faces_swaps_a_stock_avatar_for_the_commons_photo_or_nothing():
    cx = {"p": {"a": "c:S1", "b": "c:S2", "c": "w:x.jpg", "d": "c:S4", "e": "c:S1"}, "w": {"a": "w:A.jpg"}}
    assert B.faces(cx, {"a", "b", "c", "d"}, {"S1", "S2"}) == {"a": "w:A.jpg", "c": "w:x.jpg", "d": "c:S4"}
    assert B.faces({"p": {"a": "c:S1"}}, {"a"}, {"S1"}) == {}, "a cache from before this existed has no `w`"
    assert B.faces(cx, {"a", "b", "c", "d"}, set()) == {"a": "c:S1", "b": "c:S2", "c": "w:x.jpg", "d": "c:S4"}


def test_a_minted_priced_player_whose_page_belongs_to_the_base_player_gets_the_same_face(tmp_path, monkeypatch):
    """Priced as 'Ben Duckett' under a minted id while Base lists him as BM Duckett: one source page, so one picture; the link stays with Base's id."""
    _src_players(monkeypatch, "ben-duckett-ZZ")
    z, data, out, _ = _out(tmp_path)
    (data / "provisional" / "crex-m.json").write_text(json.dumps(_minted_game("2025-06-01", "crex-m", "Ben Duckett", "deadbeef")))
    vb = _vb(tmp_path, [_line("deadbeef", "Ben Duckett")])
    meta = B.build(z, data, out, vb, workers=1, photos=True, crex_cache=tmp_path / "cache")
    ph = json.loads((out / "photos.json").read_text())["p"]
    ident = json.loads((out / "identity.json").read_text())["s"]
    assert ph["deadbeef"] == ph[synth.pid(synth.DUCKETT)] == "c:ZZ"
    assert list(ident.values()).count("ZZ") == 1, "the identity table keeps one id per source player"
    assert (meta["priced_players"], meta["priced_with_photo"]) == (1, 1) and not (out / "identity_review.json").exists()


def test_a_book_that_names_a_youth_match_by_its_competition_alone_is_not_a_second_fixture(tmp_path):
    """10 Nov 2026: a book listed "India vs United Arab Emirates" in "U19 Asia Cup"; the schedule has India U19 / United Arab Emirates U19, so the archive file became a senior T20 stop-gap with no score."""
    from datetime import datetime, timezone

    arc = tmp_path / "value_bets" / "archive" / "2026-11"
    arc.mkdir(parents=True)
    vb = tmp_path / "value_bets" / "out"
    vb.mkdir(parents=True)
    for name, match in (("2026-11-10-india-v-united-arab-emirates", "India vs United Arab Emirates"), ("2026-11-10-india-u19-v-uae-u19", "India U19 vs UAE U19")):
        (arc / f"{name}.json").write_text(json.dumps({"match": match, "competition": "U19 Asia Cup", "start_utc": "2026-11-10T05:00:00Z", "fixture": None, "events": [{}]}))
    now = datetime(2026, 11, 10, 6, 0, tzinfo=timezone.utc)
    listed = [{"start": "2026-11-10T05:00Z", "fmt": "ODI", "a": "India U19", "b": "United Arab Emirates U19"}]
    assert B._unscheduled_priced(vb, listed, now=now) == []
    assert [r["a"] for r in B._unscheduled_priced(vb, [], now=now)] == ["India U19"]  # the single fallback keeps the youth tag


def test_a_feed_that_names_a_priced_match_with_other_team_names_is_not_a_second_fixture(tmp_path):
    """9 Nov 2026: "Bangla Tigers v Royal Champs" is the schedule's United Tigers v Royal Desert Champions (same start; the same feed's other pairings line up the same way), and "West Indies A v England Lions" is West Indies A v England A."""
    from datetime import datetime, timezone

    arc = tmp_path / "value_bets" / "archive" / "2026-11"
    arc.mkdir(parents=True)
    vb = tmp_path / "value_bets" / "out"
    vb.mkdir(parents=True)
    for name, match, start in (("2026-11-09-bangla-tigers-v-royal-champs", "Bangla Tigers vs Royal Champs", "2026-11-09T16:00:00Z"),
                               ("2026-11-09-west-indies-a-v-england-lions", "West Indies A vs England Lions", "2026-11-09T18:00:00Z"),
                               ("2026-11-10-delhi-bulls-v-emirates-eagles", "Delhi Bulls vs Emirates Eagles", "2026-11-10T16:00:00Z")):
        (arc / f"{name}.json").write_text(json.dumps({"match": match, "competition": "", "start_utc": start, "fixture": None, "events": [{}]}))
    now = datetime(2026, 11, 10, 20, 0, tzinfo=timezone.utc)
    listed = [{"start": "2026-11-09T16:00Z", "fmt": "T10", "a": "United Tigers", "b": "Royal Desert Champions"},
              {"start": "2026-11-09T18:00Z", "fmt": "ODI", "a": "West Indies A", "b": "England A"},
              {"start": "2026-11-10T16:00Z", "fmt": "T10", "a": "UAE Bulls", "b": "Emirates Eagles"}]
    assert B._unscheduled_priced(vb, listed, now=now) == []


def test_a_player_only_scraped_matches_know_is_named_in_the_index(tmp_path):
    """Team grid showed "5e72ffe1": index `nm` fell back to the id for players Base has not named. The scorecard's spelling is the name; Base's still wins."""
    z, data, out, _ = _out(tmp_path)
    bro = synth.pid(synth.BROOK)
    pl = [{"player": "MD Aftab", "player_id": "5e72ffe1", "team": "Alpha", "opponent": "Beta", "runs": "12", "balls": "9"},
          {"player": "Harry B", "player_id": bro, "team": "Alpha", "opponent": "Beta", "runs": "3", "balls": "2"}]
    (data / "provisional" / "crex-n.json").write_text(json.dumps(_prov("crex-n", "2025-06-01", "Alpha", "Beta", pl)))
    B.build(z, data, out, None, workers=1)
    _, IX = _load(out)
    nm = dict(zip(IX["players"]["id"], IX["players"]["nm"], strict=True))
    assert nm["5e72ffe1"] == "MD Aftab"
    assert nm[bro] == "HC Brook" and nm[bro] != "Harry B"


def test_checked_profile_missing_from_sitemap_is_linked_and_gets_a_photo(tmp_path):
    mappings = tmp_path / "mappings"
    mappings.mkdir()
    (mappings / "player_source_profiles.csv").write_text("source_id,name\nS1,checked player\nS2,old name\n", encoding="utf-8")
    (mappings / "player_identity.csv").write_text("player_id,source_id,note\np1,S1,verified profile\n", encoding="utf-8")
    cx = {"p": {}, "names": {}, "index": {"players": [["S2", "current name", None]]}}

    B.add_checked_source_profiles(cx, tmp_path)
    B.add_checked_source_profiles(cx, tmp_path)
    table, review, _ = B.link_identity(cx, {"p1": "C Player"}, None, tmp_path)

    assert table["s"] == {"p1": "S1"}
    assert not review
    assert cx["index"]["players"] == [["S2", "current name", None], ["S1", "checked player", "p1"]]
    assert B.faces(cx, {"p1"}, set()) == {"p1": "c:S1"}


def test_a_team_stored_under_two_names_is_one_side(tmp_path, monkeypatch):
    from cricket_site import sides

    monkeypatch.setitem(sides.ONE_TEAM, "Alpha Aces", "Alpha")
    z, data, out, _ = _out(tmp_path)
    for d in (_prov_game("2025-08-01", 7, team_a="Alpha Aces"), _prov_game("2024-05-31", 10 + 20 + 30 + 3, team_a="Alpha Aces")):  # the second is Base's 2024-06-01 game
        (data / "provisional" / f"{d['match_id']}.json").write_text(json.dumps(d))
    meta = B.build(z, data, out, None, workers=1)
    assert meta["provisional_matches"] == 1
    _, IX = _load(out)
    assert "Alpha Aces" not in json.dumps(IX["teams"])
    assert sides.one_team("Alpha Aces Women") == "Alpha" and sides.one_team("Tuskers") == "Tuskers"


def test_completed_fixture_uses_only_its_own_exact_source_card(tmp_path):
    prov = tmp_path / "provisional"
    prov.mkdir()
    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    (fixtures / "upcoming.csv").write_text(
        "start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url,result\n"
        "2026-12-10T22:30Z,game-2,S,T20,female,Alpha Women,Beta Women,V,Completed,u,Beta won by 3 runs\n"
        "2026-12-11T22:30Z,game-3,S,T20,female,Alpha Women,Beta Women,V,Completed,u,Alpha won by 4 runs\n"
    )
    doc = {"match_id": "crex-game-2", "date": "2026-12-11", "gender": "female", "match_type": "T20",
           "team_a": "Alpha Women", "team_b": "Beta Women", "innings": [
               {"team": "Beta Women", "runs": 176, "wickets": 8, "balls": 120},
               {"team": "Alpha Women", "runs": 173, "wickets": 10, "balls": 119}],
           "players": [{"team": "Beta Women", "player": "B Batter", "source_player_id": "p1", "runs": "53", "balls": "35"}]}
    (prov / "crex-game-2.json").write_text(json.dumps(doc))
    (prov / "crex-game-3.json").write_text(json.dumps(doc))  # even a copied card for the rematch is not accepted
    first, second = B.build_fixtures(tmp_path, None, {})
    saved = first["archivedFinal"]
    assert [t["display"] for t in saved["teams"]] == ["176/8", "173/10"]
    assert saved["card"][1]["overs"] == 19.5
    assert saved["card"][0]["batters"][0]["team"] == "Beta Women"
    assert "dismissal" not in saved["card"][0]["batters"][0]
    assert saved["card"][0]["xi"] == []
    assert "archivedFinal" not in second


def test_a_saved_scraped_card_says_how_each_batter_got_out_in_batting_order(tmp_path):
    """From the scorecard rows when the scrape kept them, else from the stored deliveries; "not out" only when every wicket is accounted for."""
    from cricket_data.store import Store

    (tmp_path / "provisional").mkdir()
    names = {"p1": "A One", "p2": "B Two", "p3": "C Three", "p4": "D Four"}
    players = [{"team": "Alpha", "player": names[i], "source_player_id": i, "runs": r, "balls": b}
               for i, r, b in (("p3", "7", "5"), ("p1", "30", "20"), ("p2", "4", "6"), ("p4", "0", "0"))]
    innings = [{"team": "Alpha", "runs": 45, "wickets": 2, "balls": 120}, {"team": "Beta", "runs": 40, "wickets": 0, "balls": 120}]
    doc = {"match_id": "crex-g1", "date": "2026-12-11", "gender": "male", "match_type": "T20", "team_a": "Alpha", "team_b": "Beta",
           "innings": innings, "players": players}
    row = {"match_id": "g1", "status": "Completed", "format": "T20", "gender": "male", "team_a": "Alpha", "team_b": "Beta",
           "start_utc": "2026-12-11T12:00Z", "result": "Alpha won by 5 runs"}

    def card():
        (tmp_path / "provisional" / "crex-g1.json").write_text(json.dumps(doc))
        return [(x["name"], x.get("dismissal"), x.get("out")) for x in B._completed_fixture_card(tmp_path, row)["card"][0]["batters"]]

    assert [(n, d) for n, d, _ in card()] == [("C Three", None), ("A One", None), ("B Two", None)]  # nothing known: nothing claimed

    def ball(seq, striker, non, dismissed="", kind=""):
        return {"match_id": "crex-g1", "date": "2026-12-11", "innings": "1", "seq": str(seq), "over": "0", "striker": striker, "non_striker": non,
                "striker_name": names[striker], "non_striker_name": names[non], "team_name": "Alpha", "bowler": "z", "bowler_name": "Z Bowl",
                "bat_runs": "0", "extra_runs": "0", "total": "0", "extra_type": "", "wicket": "1" if dismissed else "0",
                "dismissed": dismissed, "dismissed_name": names.get(dismissed, ""), "dismissal": kind}

    Store(tmp_path).upsert_balls("crex-g1", "2026-12-11", [ball(1, "p1", "p2"), ball(2, "p2", "p1", "p2", "caught"), ball(3, "p3", "p1", "p4", "run out")])
    assert card() == [("A One", "not out", False), ("B Two", "c b Z Bowl", True), ("C Three", "not out", False), ("D Four", "run out", True)]
    innings[0]["wickets"] = 3  # a wicket the deliveries do not show: the others may not be "not out"
    assert [d for _, d, _ in card()] == [None, "c b Z Bowl", None, "run out"]

    keys = {"p1": "A One", "p2": "B Two", "p3": "C Three", "f": "F Field", "z": "Z Bowl"}
    innings[0]["card"] = {"bat": ["p2.4.6.0.0.10.7.2.z.f", "p1.30.20.0.0", "p3.7.5.0.0.40.90.5.z"], "names": keys}
    innings[1]["card"] = {"bat": [], "names": {}}
    assert card() == [("B Two", "c F Field b Z Bowl", True), ("A One", "not out", False), ("C Three", "lbw b Z Bowl", True)]


def test_stop_gap_row_gets_archived_final_from_stamped_match_id(tmp_path):
    """A priced archive stop-gap keeps a scorecard via fixture.match_id after the schedule drops the row."""
    from datetime import datetime, timezone

    prov = tmp_path / "provisional"
    prov.mkdir()
    vb = tmp_path / "out"
    (vb.parent / "archive" / "2026-12").mkdir(parents=True)
    (vb.parent / "archive" / "2026-12" / "2026-12-10-alpha-v-beta.json").write_text(json.dumps({
        "id": "2026-12-10-alpha-v-beta", "match": "Alpha vs Beta", "competition": "S",
        "start_utc": "2026-12-10T16:00:00Z",
        "fixture": {"id": "2026-12-10-alpha-v-beta", "start": "2026-12-10T16:00Z", "fmt": "T20",
                    "gender": "male", "a": "Alpha", "b": "Beta", "venue": "V", "series": "S",
                    "match_id": "alpha-v-beta-1st-t20-AB99", "result": "Alpha won by 7 wickets"},
        "lines": [{"pid": "p1", "player": "A", "fmt": "T20", "stat": "runs", "line": 10.5, "books": []}],
    }))
    (prov / "crex-alpha-v-beta-1st-t20-AB99.json").write_text(json.dumps({
        "match_id": "crex-alpha-v-beta-1st-t20-AB99", "date": "2026-12-10", "gender": "male", "match_type": "T20",
        "team_a": "Alpha", "team_b": "Beta",
        "innings": [{"team": "Beta", "runs": 140, "wickets": 8, "balls": 120},
                    {"team": "Alpha", "runs": 141, "wickets": 3, "balls": 108}],
        "players": [],
    }))
    now = datetime(2026, 12, 10, 20, tzinfo=timezone.utc)
    rows = B._unscheduled_priced(vb, [], now=now)
    assert len(rows) == 1 and rows[0]["match_id"].endswith("AB99") and rows[0]["status"] == "Completed"
    B._attach_completed_cards(rows, tmp_path, {})
    assert rows[0]["archivedFinal"]["teams"][0]["display"] == "140/8"
    assert rows[0]["result"] == "Alpha won by 7 wickets"


def test_archived_card_accepts_only_unique_stable_source_code_and_verified_result(tmp_path):
    p = tmp_path / "provisional"
    p.mkdir()
    row = {"match_id": "red-v-blue-2nd-one-day-AB12", "start_utc": "2026-12-11T08:30Z", "status": "Completed",
           "result": "", "format": "ODI", "gender": "female", "team_a": "Red Women", "team_b": "Blue Women"}
    archive = p / "crex-red-v-blue-2nd-match-AB12.json"
    doc = {"match_id": archive.stem, "date": "2026-12-11", "gender": "female", "match_type": "ODM",
           "team_a": "Red Women", "team_b": "Blue Women", "winner": "Red Women", "result": "win", "result_margin": "41 runs",
           "innings": [{"team": "Red Women", "runs": 343, "wickets": 10, "balls": 287},
                       {"team": "Blue Women", "runs": 302, "wickets": 10, "balls": 285}]}
    archive.write_text(json.dumps(doc))
    card = B._completed_fixture_card(tmp_path, row)
    assert card["summary"] == "Red Women won by 41 runs"
    assert [x["display"] for x in card["teams"]] == ["343/10", "302/10"]
    for wrong in ({"format": "T20"}, {"team_b": "Orange Women"}, {"start_utc": "2026-12-14T08:30Z"}, {"gender": "male"}):
        assert B._completed_fixture_card(tmp_path, {**row, **wrong}) is None
    (p / "crex-other-AB12.json").write_text("{}")
    assert B._completed_fixture_card(tmp_path, row) is None


def test_completed_fixture_uses_explicit_base_id_only(tmp_path):
    import zipfile

    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    (fixtures / "upcoming.csv").write_text(
        "start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url,result\n"
        "2026-12-10T10:00Z,bad-venue,S,T20,male,Alpha,Beta,Other,Completed,,Alpha won by 120 runs\n"
        "2026-12-10T12:00Z,exact,S,T20,male,Alpha,Beta,Venue City,Completed,,Alpha won by 120 runs\n"
        "2026-12-11T12:00Z,rematch,S,T20,male,Alpha,Beta,Venue City,Completed,,Alpha won by 120 runs\n"
    )
    mapping = tmp_path / "mappings"
    mapping.mkdir()
    links = mapping / "fixture_base_scorecards.csv"
    links.write_text("schedule_match_id,base_match_id\nexact,10\n")
    def overs(bat, bowler, runs):
        return [{"over": n, "deliveries": [
            {"batter": bat, "non_striker": "Other", "bowler": bowler, "runs": {"total": runs, "batter": runs}}
            for _ in range(6)]} for n in range(20)]
    doc = {"info": {"match_type": "T20", "gender": "male", "dates": ["2026-12-10"],
                    "teams": ["Alpha", "Beta"], "venue": "Venue", "overs": 20,
                    "outcome": {"winner": "Alpha", "by": {"runs": 120}},
                    "registry": {"people": {"A": "a1", "B": "b1", "Other": "o1"}}},
           "innings": [{"team": "Alpha", "overs": overs("A", "B", 1)},
                       {"team": "Beta", "overs": overs("B", "A", 0)}]}
    z = tmp_path / "base.zip"
    with zipfile.ZipFile(z, "w") as archive:
        archive.writestr("10.json", json.dumps(doc))
    # The historically public route may de-dupe same-day duplicates. Validate
    # the source-id matcher directly as well as its normal fixture builder.
    source = B._verified_base_finals(tmp_path, z)
    assert set(source) == {"exact"}
    row = {"match_id": "exact", "start_utc": "2026-12-10T12:00Z", "format": "T20", "gender": "male",
           "status": "Completed", "team_a": "Alpha", "team_b": "Beta", "venue": "Venue City", "result": ""}
    assert B._completed_base_card({**row, "venue": "Other"}, source["exact"]) is None
    assert B._completed_base_card({**row, "start_utc": "2026-12-11T12:00Z"}, source["exact"]) is None
    assert B._completed_base_card({**row, "gender": "female"}, source["exact"]) is None
    assert B._completed_base_card({**row, "result": "Alpha won by 119 runs"}, source["exact"]) is None
    card = B._completed_base_card(row, source["exact"])
    assert all(x["dismissal"] and x["out"] == (x["dismissal"] != "not out") for i in card["card"] for x in i["batters"])
    assert card["summary"] == "Alpha won by 120 runs" and card["archiveSource"] == "cricsheet"
    assert [t["display"] for t in card["teams"]] == ["120/0", "0/0"]
    assert card["card"][0]["batters"][0]["name"] == "A"
    assert all(not i["xi"] for i in card["card"])

    p = fixtures / "upcoming.csv"
    p.write_text("\n".join(line for line in p.read_text().splitlines() if "bad-venue" not in line) + "\n")
    before = B.build_fixtures(tmp_path, None, {})
    after = B.build_fixtures(tmp_path, None, {}, base_zip=z)
    assert all("archivedFinal" not in r for r in before)
    assert after[0]["archivedFinal"] == card
    assert "archivedFinal" not in after[1]
    links.write_text(links.read_text() + "rematch,10\n")
    assert B._verified_base_finals(tmp_path, z) == {}


def test_a_washed_out_match_keeps_its_innings_after_the_official_record_arrives(tmp_path):
    """One innings, no result, no hand link: the reconcile log's checked link is enough, and the elevens come with it."""
    import json
    import zipfile

    (tmp_path / "fixtures").mkdir()
    (tmp_path / "fixtures" / "upcoming.csv").write_text(
        "start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url,result\n"
        "2026-12-12T16:00Z,washed,S,T20,male,Alpha,Beta,Venue City,Completed,,No Result\n"
    )
    (tmp_path / "reconcile_log.csv").write_text(
        "checked_on,provisional_id,canonical_id,date,status,winner_ok,players_compared,player_mismatches,action\n"
        "2026-12-13,crex-washed,10,2026-12-12,provisional,true,4,0,landed_deleted\n"
        "2026-12-13,crex-doubtful,11,2026-12-12,provisional,true,4,3,landed_deleted\n"
    )
    overs = [{"over": n, "deliveries": [{"batter": "A", "non_striker": "Other", "bowler": "B", "runs": {"total": 1, "batter": 1}} for _ in range(6)]} for n in range(20)]
    xi = {"Alpha": [f"A{i}" for i in range(11)], "Beta": [f"B{i}" for i in range(11)]}
    doc = {"info": {"match_type": "T20", "gender": "male", "dates": ["2026-12-12"], "teams": ["Alpha", "Beta"], "venue": "Venue", "overs": 20,
                    "outcome": {"result": "no result"}, "players": xi, "registry": {"people": {"A": "a1", "B": "b1", "Other": "o1"}}},
           "innings": [{"team": "Alpha", "overs": overs}]}
    z = tmp_path / "base.zip"
    with zipfile.ZipFile(z, "w") as archive:
        for name in ("10.json", "11.json"):
            archive.writestr(name, json.dumps(doc))

    assert set(B._verified_base_finals(tmp_path, z)) == {"washed"}  # figures that disagree are never linked
    card = B.build_fixtures(tmp_path, None, {}, base_zip=z)[0]["archivedFinal"]
    assert card["summary"] == "No Result"
    assert [(t["name"], t["display"]) for t in card["teams"]] == [("Alpha", "120/0")]
    assert [s["team"] for s in card["squads"]] == ["Alpha", "Beta"] and len(card["squads"][1]["players"]) == 11
    assert all(not i["xi"] for i in card["card"])
    row = {"match_id": "washed", "start_utc": "2026-12-12T16:00Z", "format": "T20", "gender": "male", "status": "Completed",
           "team_a": "Alpha", "team_b": "Beta", "venue": "Venue City", "result": "Alpha won by 5 runs"}
    assert B._completed_base_card(row, B._verified_base_finals(tmp_path, z)["washed"]) is None  # a winner the record does not have


def test_one_league_under_its_sponsors_names_is_one_league_and_a_books_short_team_name_is_the_team():
    from cricket_site.parse import one_event
    from cricket_site.sides import same_pair, side_key

    assert {one_event(n) for n in ("NatWest T20 Blast", "Vitality Blast Men", "Vitality Blast", "T20 Blast")} == {"Vitality Blast"}
    assert one_event("Specsavers County Championship") == one_event("LV= County Championship") == "County Championship"
    assert one_event("Vitality Blast Women") == "Vitality Blast Women"  # a women's competition is its own
    for trophy in ("Syed Mushtaq Ali Trophy", "Vijay Hazare Trophy", "Ranji Trophy", "Senior Women's T20 Trophy"):  # a trophy's divisions are one competition
        assert {one_event(n) for n in (trophy, f"{trophy} Elite", f"{trophy} Plate")} == {trophy}
    assert one_event("Asian Cricket Council Elite League") == "Asian Cricket Council Elite League"  # "Elite" as part of a name stays

    def pair(a, b):
        return frozenset((side_key(a), side_key(b)))

    assert same_pair(pair("North West", "Western Province"), pair("North West Dragons", "Western Province"))
    assert same_pair(pair("Peshawar Whites", "Abbottabad Region"), pair("Peshawar Region Whites", "Abbottabad Region"))
    assert not same_pair(pair("Peshawar Blues", "Abbottabad Region"), pair("Peshawar Whites", "Abbottabad Region"))
    assert side_key("North West Warriors") != side_key("North West")  # the Irish side is not the South African one


def test_matchup_companions_on_player_shards(tmp_path):
    """With profiles + identity overrides, bat mw / bowl bw companions land on shards; index.mw = 1."""
    z, data, out, exp = _out(tmp_path)
    (data / "profiles").mkdir(parents=True)
    (data / "mappings").mkdir(parents=True)
    # Brook faces BETA_BOWL; mark first two as pace / spin and Brook as RHB so bowling bw has a hand
    rows = [
        (synth.BROOK, "sBrook", "RHB", ""),
        (synth.BETA_BOWL[0], "sPace", "RHB", "RF"),
        (synth.BETA_BOWL[1], "sSpin", "RHB", "OB"),
    ]
    (data / "profiles" / "profiles.csv").write_text(
        "source_id,role,bat,bowl,checked\n" + "".join(f"{sid},,{bat},{bowl},2026-01-01\n" for _n, sid, bat, bowl in rows),
        encoding="utf-8")
    (data / "mappings" / "player_identity.csv").write_text(
        "player_id,source_id,note\n" + "".join(f"{synth.pid(n)},{sid},\n" for n, sid, _a, _b in rows),
        encoding="utf-8")
    meta = B.build(z, data, out, None, workers=1)
    assert meta["profiles"] >= 1
    IX = json.loads((out / "index.json").read_text())
    assert IX.get("mw") == 1
    n_shard = IX["nshard"]
    brook = IX["players"]["id"].index(synth.pid(synth.BROOK))
    sh = int(synth.pid(synth.BROOK), 16) % n_shard
    shard = json.loads((out / "p" / f"{sh:02d}.json").read_text())
    assert "mw" not in shard  # the matchup family is its own file
    mw = json.loads((out / "p" / f"{sh:02d}-mw.json").read_text())["mw"]
    assert mw["p"]
    # at least one innings has pace or spin balls
    assert any(mw["pb"][k] or mw["sb"][k] for k in range(len(mw["p"])) if mw["p"][k] == brook)


def _store_matches(data_dir, rows):
    """The store's own file shape: data/matches/<month>.csv.gz, which the builder reads for a row's month."""
    import csv as _csv
    import gzip
    (data_dir / "matches").mkdir(parents=True, exist_ok=True)
    fields = sorted({k for r in rows for k in r})
    buf = io.StringIO(newline="")
    w = _csv.DictWriter(buf, fieldnames=fields, lineterminator="\n")
    w.writeheader()
    w.writerows(rows)
    with gzip.open(data_dir / "matches" / "2026-12.csv.gz", "wt", encoding="utf-8", newline="") as fh:
        fh.write(buf.getvalue())


def test_a_finished_row_with_no_source_doc_gets_its_card_from_base_by_identity(tmp_path):
    """A fixture the source never scraped has no provisional doc, so the stamped path finds nothing. Base has the match under its
    own id: the same day, both sides, the same gender and format is the candidate, and the card validator still decides."""
    def overs(bat, bowler, runs):
        return [{"over": n, "deliveries": [
            {"batter": bat, "non_striker": "Other", "bowler": bowler, "runs": {"total": runs, "batter": runs}}
            for _ in range(6)]} for n in range(20)]
    doc = {"info": {"match_type": "T20", "gender": "male", "dates": ["2026-12-10"],
                    "teams": ["Alpha", "Beta"], "venue": "Venue", "overs": 20,
                    "outcome": {"winner": "Alpha", "by": {"runs": 120}},
                    "registry": {"people": {"A": "a1", "B": "b1", "Other": "o1"}}},
           "innings": [{"team": "Alpha", "overs": overs("A", "B", 1)},
                       {"team": "Beta", "overs": overs("B", "A", 0)}]}
    z = tmp_path / "base.zip"
    with zipfile.ZipFile(z, "w") as archive:
        archive.writestr("10.json", json.dumps(doc))
    _store_matches(tmp_path, [{"match_id": "10", "date": "2026-12-10", "team_a": "Alpha", "team_b": "Beta",
                               "gender": "male", "match_type": "T20"}])
    row = {"start": "2026-12-10T12:00Z", "fmt": "T20", "gender": "male", "a": "Alpha", "b": "Beta", "venue": "",
           "series": "Alpha v Beta", "status": "Started", "result": "", "source": "books"}
    B._attach_completed_cards([row], tmp_path, {}, z)
    assert row["status"] == "Completed"
    assert row["archivedFinal"]["summary"] == "Alpha won by 120 runs"
    assert row["result"] == "Alpha won by 120 runs"
    # The identity-only path does not require the schedule's venue spelling to match Base's ground name.
    other = {**row, "venue": "Different Ground Name", "status": "Started", "result": ""}
    other.pop("archivedFinal")
    B._attach_completed_cards([other], tmp_path, {}, z)
    assert other["status"] == "Completed" and other["archivedFinal"]["summary"] == "Alpha won by 120 runs"
    # The venue rule still refuses a row that names a different ground.
    entry = (B.parse_match("10", doc), doc["info"], B.sheet.from_doc(doc))
    assert B._completed_base_card({"status": "Completed", "start_utc": "2026-12-10T12:00Z", "format": "T20", "gender": "male",
                                   "team_a": "Alpha", "team_b": "Beta", "venue": "Other Ground", "result": ""}, entry) is None
    assert B._completed_base_card({"status": "Completed", "start_utc": "2026-12-10T12:00Z", "format": "T20", "gender": "male",
                                   "team_a": "Alpha", "team_b": "Beta", "venue": "", "result": ""}, entry)["summary"] == "Alpha won by 120 runs"
    # Two matches that day with the same two sides: no card, rather than the wrong one.
    _store_matches(tmp_path, [
        {"match_id": "10", "date": "2026-12-10", "team_a": "Alpha", "team_b": "Beta", "gender": "male", "match_type": "T20"},
        {"match_id": "11", "date": "2026-12-10", "team_a": "Alpha", "team_b": "Beta", "gender": "male", "match_type": "T20"}])
    twin = {**row, "archivedFinal": None, "status": "Started", "result": ""}
    twin.pop("archivedFinal")
    B._attach_completed_cards([twin], tmp_path, {}, z)
    assert "archivedFinal" not in twin and twin["status"] == "Started"


def test_super_smash_book_spellings_are_one_t20_fixture_under_base_names(tmp_path):
    """The books list a New Zealand match before the schedule does, each under its own nicknames and none with a format."""
    arc = tmp_path / "archive" / "2026-12"
    arc.mkdir(parents=True)

    def put(slug, match, start, competition, fancy=0):
        (arc / f"2026-12-27-{slug}.json").write_text(json.dumps(
            {"match": match, "start_utc": start, "competition": competition, "fixture": None, "lines": [], "fancy": [{}] * fancy}), encoding="utf-8")

    put("auckland-aces-v-northern-districts-knights", "Auckland Aces vs Northern Districts Knights", "2026-12-27T03:15:00Z", None, fancy=1)
    put("auckland-v-northern-districts", "Auckland vs Northern Districts", "2026-12-27T03:15:00Z", "super-smash", fancy=3)
    put("central-districts-stags-v-wellington-firebirds", "Central Districts Stags vs Wellington Firebirds", "2026-12-27T02:45:00Z", None)
    put("central-v-wellington", "Central vs Wellington", "2026-12-27T02:45:00Z", "Super Smash")
    put("central-hinds-women-v-wellington-blaze-women", "Central Hinds (Women) vs Wellington Blaze (Women)", "2026-12-27T00:00:00Z", "Super Smash. Women")

    team_ix = {(t, g): i for i, (t, g) in enumerate((t, g) for t in ("Auckland", "Northern Brave", "Central Stags", "Wellington") for g in (0, 1))}
    rows = B.build_fixtures(tmp_path, tmp_path / "out", team_ix, datetime(2026, 12, 23, tzinfo=timezone.utc))

    assert [(r["fmt"], r["gender"], r["a"], r["b"]) for r in rows] == [
        ("T20", "female", "Central Stags", "Wellington"), ("T20", "male", "Central Stags", "Wellington"), ("T20", "male", "Auckland", "Northern Brave")]
    assert all(r["a_ix"] >= 0 and r["b_ix"] >= 0 for r in rows)
    assert rows[2]["id"] == "2026-12-27-auckland-v-northern-districts"  # the page opens the file holding the most lines


def test_a_womens_book_match_is_not_the_mens_schedule_row_of_the_same_sides(tmp_path):
    arc = tmp_path / "archive" / "2026-12"
    arc.mkdir(parents=True)
    (arc / "2026-12-27-auckland-hearts-wom-v-northern-brave-wom.json").write_text(json.dumps(
        {"match": "Auckland Hearts (Wom) vs Northern Brave (Wom)", "start_utc": "2026-12-27T00:30:00Z", "competition": "Super Smash, Women", "fixture": None, "lines": []}), encoding="utf-8")
    mens = [{"start": "2026-12-27T03:15Z", "fmt": "T20", "gender": "male", "a": "Auckland", "b": "Northern Brave"}]
    rows = B._unscheduled_priced(tmp_path / "out", mens, now=datetime(2026, 12, 23, tzinfo=timezone.utc))
    assert [(r["gender"], r["a"], r["b"], r["fmt"]) for r in rows] == [("female", "Auckland", "Northern Brave", "T20")]


def test_south_african_book_spellings_are_one_first_class_fixture_under_base_names(tmp_path):
    """Three first-class matches the books list before the schedule does, six archive files; the two without a competition have no format of their own."""
    arc = tmp_path / "archive" / "2026-12"
    arc.mkdir(parents=True)

    def put(match, competition, lines):
        slug = match.lower().replace(" vs ", "-v-").replace(" ", "-")
        (arc / f"2026-12-27-{slug}.json").write_text(json.dumps({"match": match, "start_utc": "2026-12-27T08:00:00Z", "competition": competition,
                                                                  "fixture": None, "lines": [{"fmt": "Test"}] * lines, "fancy": [{}]}), encoding="utf-8")

    put("Knights vs Titans", "First Class Series South Africa, Group Stage", 2)
    put("Peyper Knights vs Titans", "South Africa. 1st Class Series", 3)
    put("VKB Knights vs Titans", None, 0)
    put("Boland Paarl Rocks vs Western Province", None, 0)
    put("Rocks vs Western Province", "First Class Series South Africa, Group Stage", 2)
    put("North West vs Dolphins", "First Class Series South Africa, Group Stage", 2)

    teams = ("Knights", "Titans", "Boland", "Western Province", "North West Dragons", "Dolphins")
    rows = B.build_fixtures(tmp_path, tmp_path / "out", {(t, 0): i for i, t in enumerate(teams)}, datetime(2026, 12, 23, tzinfo=timezone.utc))

    assert sorted((r["a"], r["b"], r["fmt"]) for r in rows) == [
        ("Boland", "Western Province", "Test"), ("Knights", "Titans", "Test"), ("North West Dragons", "Dolphins", "Test")]
    assert all(r["a_ix"] >= 0 and r["b_ix"] >= 0 for r in rows)
    ids = {r["a"]: r["id"] for r in rows}  # each page opens the file holding the most lines
    assert ids["Knights"] == "2026-12-27-peyper-knights-v-titans" and ids["Boland"] == "2026-12-27-rocks-v-western-province"


def test_the_sitemap_names_players_by_permanent_id_never_by_position(tmp_path):
    A = {"pids": ["1a000000", "9b6e1b3f"], "pstat": {"1a000000": {"n": 2}, "9b6e1b3f": {"n": 9}}, "ms": [], "events": [], "team_ix": {}, "venues": []}
    out = tmp_path / "public" / "data"
    out.mkdir(parents=True)
    B.build_sitemap(out, A, {}, "https://example.test/")
    sm = (tmp_path / "public" / "sitemap.xml").read_text()
    assert re.findall(r"<loc>https://example\.test/player/([^<]+)</loc>", sm) == ["9b6e1b3f", "1a000000"]  # most played first
