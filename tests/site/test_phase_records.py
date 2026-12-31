"""A player's powerplay / middle / death record (p/NN-phs.json): hand-computed numbers, then a recount of the built files from the raw deliveries."""
import json
from collections import defaultdict

import synth
from test_head_to_head import BOWLER_OUT, _ball, _match

from cricket_site import build as B
from cricket_site.parse import FORMAT_NAMES, parse_match, phase_index, phase_windows

NOT_OUT = {"retired hurt", "retired not out"}


def test_phase_figures_ball_by_ball():
    one, two, other = synth.pid("A One"), synth.pid("B Two"), synth.pid("N Other")
    balls = [_ball("A One", "B Two", 4), _ball("A One", "B Two"), _ball("A One", "B Two", extras={"wides": 1}),
             _ball("A One", "B Two", extras={"legbyes": 1}), _ball("A One", "B Two", 6, extras={"noballs": 1}),
             _ball("A One", "B Two", 1, wicket=("run out", "N Other")), _ball("A One", "B Two", wicket=("bowled", "A One"))]
    got = B.phase_records([_match("1", "2025-01-01", "T20", balls)])
    t20 = FORMAT_NAMES.index("T20")
    #                              innings, balls, runs, dots, fours, sixes, out
    assert got[(t20, one, 0, 0)] == [1, 6, 11, 3, 1, 1, 1]  # batting: the wide is not faced, the no-ball is
    assert got[(t20, two, 1, 0)] == [1, 5, 13, 3, 1, 1, 1]  # bowling: the leg bye is a dot for him; wide and no-ball are no balls but cost runs
    assert got[(t20, other, 0, 0)] == [1, 0, 0, 0, 0, 0, 1]  # run out without facing
    assert (t20, one, 0, 2) not in got


def test_overs_land_in_their_phase_and_a_test_has_none():
    doc = _match("1", "2025-01-01", "T20", [_ball("A One", "B Two", 4)])
    assert doc["phs"]
    late = _ball("A One", "B Two", 6)
    moved = B._compact(parse_match("2", {"info": {"match_type": "T20", "dates": ["2025-01-02"], "teams": ["Alpha", "Beta"], "overs": 20, "outcome": {},
                                                  "registry": {"people": {n: synth.pid(n) for n in ("A One", "B Two", "N Other")}}},
                                         "innings": [{"team": "Alpha", "overs": [{"over": 16, "deliveries": [late]}]}]}))
    assert {k for _s, _p, k, *_ in moved["phs"]} == {2}
    assert _match("3", "2025-01-03", "Test", [_ball("A One", "B Two", 4)])["phs"] == []


def test_built_files_match_a_recount_of_the_raw_deliveries(tmp_path):
    docs, _ = synth.make_dataset()
    z = synth.write_zip(docs, tmp_path / "all_json.zip")
    (tmp_path / "data" / "provisional").mkdir(parents=True)
    out = tmp_path / "out"
    B.build(z, tmp_path / "data", out, None, workers=1)

    want = defaultdict(lambda: [0] * 7)
    for d in docs.values():
        people = d["info"]["registry"]["people"]
        fmt = parse_match("x", d)["fmt"]
        windows = phase_windows(fmt)
        for inn in d["innings"]:
            if inn.get("super_over") or not windows:
                continue
            seen = set()

            def add(name, side, k, fig, fmt=fmt, people=people, seen=seen):
                key = (fmt, people[name], side, k)
                if key not in seen:
                    seen.add(key)
                    want[key][0] += 1
                for i, v in enumerate(fig, 1):
                    want[key][i] += v

            for over in inn["overs"]:
                k = phase_index(over["over"] + 1, windows)
                for dl in over["deliveries"]:
                    ex, bat = dl.get("extras", {}), dl["runs"]["batter"]
                    faced, legal = "wides" not in ex, not ({"wides", "noballs"} & set(ex))
                    conceded = bat + ex.get("wides", 0) + ex.get("noballs", 0) + ex.get("penalty", 0)
                    four = bat == 4 and not dl["runs"].get("non_boundary")
                    add(dl["batter"], 0, k, (faced, bat, faced and not bat, four, bat == 6, 0))
                    add(dl["bowler"], 1, k, (legal, conceded, legal and not conceded, four, bat == 6, 0))
                    for w in dl.get("wickets", []):
                        if w["kind"] in NOT_OUT:
                            continue
                        add(w["player_out"], 0, k, (0, 0, 0, 0, 0, 1))
                        if w["kind"] in BOWLER_OUT:
                            add(dl["bowler"], 1, k, (0, 0, 0, 0, 0, 1))

    index = json.loads((out / "index.json").read_text())
    ids = index["players"]["id"]
    assert index["phs"] == 1
    got = {}
    for f in (out / "p").glob("*-phs.json"):
        cols = json.loads(f.read_text())["phs"]
        for p, fmt, side, k, *figures in zip(*(cols.get(c, []) for c in B.PHS_KEYS), strict=True):
            got[(fmt, ids[p], side, k)] = figures
    assert got == {k: list(v) for k, v in want.items()}
    assert {k[3] for k in want} == {0, 1, 2}, "the synthetic innings reach all three phases"
