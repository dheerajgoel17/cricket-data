"""Named batter v bowler records (p/NN-vs.json, p/NN-vb.json): hand-computed numbers, then a recount of the built files from the raw deliveries."""
import json
from collections import defaultdict

import synth

from cricket_site import build as B
from cricket_site.parse import FORMAT_NAMES, parse_match

BOWLER_OUT = {"bowled", "caught", "lbw", "stumped", "caught and bowled", "hit wicket"}


def _ball(bat, bowl, runs=0, extras=None, wicket=None, non_boundary=False):
    extra = sum((extras or {}).values())
    d = {"batter": bat, "non_striker": "N Other", "bowler": bowl, "runs": {"batter": runs, "extras": extra, "total": runs + extra}}
    if extras:
        d["extras"] = extras
    if wicket:
        d["wickets"] = [{"kind": wicket[0], "player_out": wicket[1]}]
    if non_boundary:
        d["runs"]["non_boundary"] = True
    return d


def _match(mid, date, mtype, balls, super_over=()):
    innings = [{"team": "Alpha", "overs": [{"over": 0, "deliveries": balls}]}]
    if super_over:
        innings.append({"team": "Beta", "super_over": True, "overs": [{"over": 0, "deliveries": list(super_over)}]})
    names = ["A One", "B Two", "N Other"]
    doc = {"info": {"match_type": mtype, "dates": [date], "teams": ["Alpha", "Beta"], "gender": "male", "overs": 20, "outcome": {"winner": "Alpha"},
                    "registry": {"people": {n: synth.pid(n) for n in names}}, "players": {"Alpha": ["A One", "N Other"], "Beta": ["B Two"]}},
           "innings": innings}
    return B._compact(parse_match(mid, doc))


def test_a_pair_is_counted_ball_by_ball_and_formats_stay_apart():
    one, two = synth.pid("A One"), synth.pid("B Two")
    first = [_ball("A One", "B Two", 4), _ball("A One", "B Two"), _ball("A One", "B Two", 6),
             _ball("A One", "B Two", extras={"wides": 1}),  # not faced
             _ball("A One", "B Two", 1), _ball("A One", "B Two", 4, extras={"noballs": 1}),  # a no-ball is faced
             _ball("A One", "B Two", extras={"legbyes": 1}),  # faced, nothing off the bat
             _ball("A One", "B Two", wicket=("run out", "N Other")),  # not the bowler's, and not the striker
             _ball("A One", "B Two", 4, non_boundary=True), _ball("A One", "B Two", wicket=("bowled", "A One"))]
    second = [_ball("A One", "B Two"), _ball("A One", "B Two"), _ball("A One", "B Two", 1)]
    matches = [_match("1", "2025-01-01", "T20", first, super_over=[_ball("A One", "B Two", 6)]),
               _match("2", "2025-02-01", "T20", second), _match("3", "2025-03-01", "ODI", [_ball("A One", "B Two", 2)])]
    pairs = B.head_to_head(matches)
    t20, odi = FORMAT_NAMES.index("T20"), FORMAT_NAMES.index("ODI")
    #                        innings, balls, runs off the bat, out, dots, fours, sixes
    # 9 faced in the first (the wide is not) + 3; the four that was run, not hit to the rope, is no boundary; dots: balls 2, 7, 8, 10 and two more
    assert pairs[(t20, one, two)] == [2, 12, 20, 1, 6, 2, 1]
    assert pairs[(odi, one, two)] == [1, 1, 2, 0, 0, 0, 0]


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
        for inn in d["innings"]:
            if inn.get("super_over"):
                continue
            met = set()
            for over in inn["overs"]:
                for dl in over["deliveries"]:
                    key = (fmt, people[dl["batter"]], people[dl["bowler"]])
                    faced = "wides" not in dl.get("extras", {})
                    runs = dl["runs"]["batter"]
                    out_ = any(w["kind"] in BOWLER_OUT and w["player_out"] == dl["batter"] for w in dl.get("wickets", []))
                    if not (faced or out_):
                        continue
                    c = want[key]
                    if key not in met:
                        met.add(key)
                        c[0] += 1
                    c[1] += faced
                    c[2] += runs
                    c[3] += out_
                    c[4] += faced and runs == 0
                    c[5] += runs == 4 and not dl["runs"].get("non_boundary")
                    c[6] += runs == 6

    index = json.loads((out / "index.json").read_text())
    ids = index["players"]["id"]
    assert index["vs"] == 1
    for name, flip in (("vs", False), ("vb", True)):  # the same pairs, once under the batter and once under the bowler
        got = {}
        for f in (out / "p").glob(f"*-{name}.json"):  # only shards that hold a player are written
            n, cols = int(f.name[:2]), json.loads(f.read_text())[name]
            for row in zip(*(cols.get(k, []) for k in B.H2H_KEYS), strict=True):
                p, fmt, o, *figures = row
                assert int(ids[p], 16) % B.NSHARD == n
                got[(fmt, ids[o], ids[p]) if flip else (fmt, ids[p], ids[o])] = figures
        assert got == {k: list(v) for k, v in want.items()}
    assert want, "the synthetic matches have deliveries"
