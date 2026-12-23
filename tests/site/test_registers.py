import json

import synth

from cricket_site import build as B
from cricket_site import registers


def _write(path, text):
    path.write_text(text, encoding="utf-8")


def test_people_aliases_reads_name_variants_and_skips_the_primary_name(tmp_path):
    _write(tmp_path / "people.csv", "identifier,name,unique_name\np1,V Kohli,V Kohli\np2,A Patel,A Patel\n")
    _write(tmp_path / "names.csv", "identifier,name\np1,Virat Kohli\np2,Arjun Patel\n")
    got = registers.people_aliases(tmp_path / "people.csv", tmp_path / "names.csv")
    assert got == {"p1": ["Virat Kohli"], "p2": ["Arjun Patel"]}


def test_canonical_venues_groups_register_spellings_and_keeps_the_most_used_name(tmp_path):
    _write(tmp_path / "venues.csv",
           'identifier,name,unique_name\nv1,"M Chinnaswamy Stadium, Bengaluru","M Chinnaswamy Stadium, Bengaluru"\n')
    _write(tmp_path / "venue_names.csv", "identifier,name\nv1,\"M Chinnaswamy Stadium, Bangalore\"\n")
    by_old, others = registers.canonical_venues(
        ["M Chinnaswamy Stadium, Bengaluru", "M Chinnaswamy Stadium, Bengaluru", "M Chinnaswamy Stadium, Bangalore", "Other Ground"],
        tmp_path / "venues.csv", tmp_path / "venue_names.csv")
    assert by_old == {
        "M Chinnaswamy Stadium, Bengaluru": "M Chinnaswamy Stadium, Bengaluru",
        "M Chinnaswamy Stadium, Bangalore": "M Chinnaswamy Stadium, Bengaluru",
    }
    assert others == {"M Chinnaswamy Stadium, Bengaluru": ["M Chinnaswamy Stadium, Bangalore"]}


def test_canonical_venues_skips_a_name_claimed_by_two_register_ids(tmp_path):
    _write(tmp_path / "venues.csv", "identifier,name,unique_name\nv1,Shared Ground,Shared Ground\nv2,Shared Ground,Shared Ground\n")
    _write(tmp_path / "venue_names.csv", "identifier,name\n")
    assert registers.canonical_venues(["Shared Ground"], tmp_path / "venues.csv", tmp_path / "venue_names.csv") == ({}, {})


def test_build_uses_register_aliases_for_search_and_merges_venue_spellings(tmp_path):
    docs, _ = synth.make_dataset()
    docs["t20_00"]["info"]["venue"] = "Beta Cricket Ground"
    z = synth.write_zip(docs, tmp_path / "all_json.zip")
    data = tmp_path / "data"
    (data / "provisional").mkdir(parents=True)
    reg = tmp_path / "register"
    reg.mkdir()
    _write(reg / "people.csv", f"identifier,name,unique_name\n{synth.pid(synth.BROOK)},{synth.BROOK},{synth.BROOK}\n")
    _write(reg / "names.csv",
           f"identifier,name\n{synth.pid(synth.BROOK)},Harry Brook\n{synth.pid(synth.BROOK)},{synth.KOHLI}\n")
    _write(reg / "venues.csv", 'identifier,name,unique_name\nv1,"Beta Oval","Beta Oval"\n')
    _write(reg / "venue_names.csv", "identifier,name\nv1,\"Beta Cricket Ground\"\n")

    B.build(z, data, tmp_path / "out", None, workers=1, people_path=reg / "people.csv")
    index = json.loads((tmp_path / "out" / "index.json").read_text())
    venues = index["venues"]
    assert "Beta Cricket Ground" not in venues
    assert index["venueAliases"]["Beta Oval"] == ["Beta Cricket Ground"]
    brook = index["players"]["id"].index(synth.pid(synth.BROOK))
    assert "Harry Brook" in index["aliases"][str(brook)]
    assert synth.KOHLI not in index["aliases"][str(brook)]  # never steal another player's name
