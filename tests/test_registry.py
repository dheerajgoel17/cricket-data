import json
from pathlib import Path

from cricket_data.cli import main
from cricket_data.models import MatchRecord, PlayerPerf
from cricket_data.registry import (
    build_rosters,
    freshness,
    iter_combined,
    link_players,
    load_aliases,
    minted_id,
    new_to_base,
    resolve,
)
from cricket_data.store import Store


def _canon(store, date="2026-10-01", mid="c1", players=(("HC Brook", "4ae1755b"), ("JE Root", "a343262c"))):
    rec = MatchRecord(match_id=mid, date=date, match_type="ODI", team_type="international", gender="male",
                      event="e", venue="v", team_a="England", team_b="Pakistan", winner="England",
                      status="canonical", source="cricsheet",
                      players=[PlayerPerf(match_id=mid, date=date, player=n, player_id=pid, team="England",
                                          opponent="Pakistan", runs=10, sixes=1) for n, pid in players])
    store.upsert([rec])


def _prov(store, date="2026-10-20", mid="crex-eng-vs-pak", teams=("Pakistan", "England"), names=("Harry Brook",)):
    d = {"match_id": mid, "date": date, "match_type": "ODI", "team_type": "international", "gender": "male",
         "event": "e", "venue": "Rawalpindi", "team_a": teams[0], "team_b": teams[1], "toss_winner": "",
         "toss_decision": "", "winner": "Pakistan", "result": "win", "result_margin": "", "player_of_match": "",
         "status": "provisional", "source": "crex",
         "players": [{"match_id": mid, "date": date, "player": n, "player_id": "", "team": "England",
                      "opponent": "Pakistan", "runs": "5", "balls": "7", "fours": "0", "sixes": "0",
                      "wickets": "0", "balls_bowled": "0", "runs_conceded": "0", "catches": "0",
                      "stumpings": "0", "run_outs": "0", "points": "0"} for n in names]}
    p = store.root / "provisional" / f"{mid}.json"
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(d))
    return p


def test_committed_aliases_resolve_athapaththu():
    store = Store(Path(__file__).resolve().parents[1] / "data")
    aliases = load_aliases(store)
    assert resolve("Chamari Athapaththu", "Hobart Hurricanes Women", {}, aliases) == ("ac56b5a7", "alias", "")
    assert resolve("Athapaththu", "Sri Lanka", {}, aliases)[0] == "ac56b5a7"


def test_committed_lahiru_udara_alias_links_the_initials_name():
    root = Path(__file__).resolve().parents[1] / "data"
    aliases = load_aliases(Store(root))
    assert resolve("Lahiru Udara", "Sri Lanka", {}, aliases) == ("07b6c3c1", "alias", "")
    for name in ("crex-afg-vs-sl-3rd-qtr-final-asian-games-mens-t20-2023-match-updates-MF7.json",
                 "crex-eng-a-vs-sl-tour-sri-lanka-tour-of-england-2026-match-updates-13TF.json",
                 "crex-eng-a-vs-sl-tour-sri-lanka-tour-of-england-2026-match-updates-13TG.json"):
        doc = json.loads((root / "provisional" / name).read_text())
        rows = [p for p in doc["players"] if p["player"] == "Lahiru Udara"]
        assert rows and all(p["player_id"] == "07b6c3c1" for p in rows)
    assert "Lahiru Udara" not in (root / "provisional_unmatched.csv").read_text()


def test_resolve_initials_and_ambiguity():
    ros = {("england", "male"): {"a": ("HC Brook", "2026", 5), "b": ("JE Root", "2026", 5),
                                 "c": ("S Curran", "2026", 1), "d": ("SM Curran", "2026", 1)}}
    assert resolve("Harry Brook", "England", ros, {})[0] == "a"
    assert resolve("JE Root", "England", ros, {}) == ("b", "exact", "")
    assert resolve("Sam Curran", "England", ros, {})[1] == "ambiguous"
    assert resolve("Zak Crawley", "England", ros, {})[0] == ""
    assert resolve("Harry Brook", "England Women", ros, {}, "female")[1] == "team_not_in_cricsheet"
    assert resolve("Sam Curran", "England", ros, {("sam curran", "england"): "d"}) == ("d", "alias", "")


def test_link_players_fills_ids_and_reports(tmp_path):
    store = Store(tmp_path)
    _canon(store)
    p = _prov(store, names=("Harry Brook", "N Known"))
    st = link_players(store)
    assert st["linked"] == 1 and st["unmatched"] == 1
    doc = json.loads(p.read_text())
    assert doc["players"][0]["player_id"] == "4ae1755b"
    rep = (tmp_path / "provisional_unmatched.csv").read_text()
    assert "N Known" in rep and "Harry Brook" not in rep
    assert ("england", "male") in build_rosters(store)


def _prov_side(store, mid, team, names, gender="male"):
    p = _prov(store, mid=mid, names=names)
    d = json.loads(p.read_text())
    d["gender"], d["team_a"] = gender, team
    for pl in d["players"]:
        pl["team"] = team
    p.write_text(json.dumps(d))
    return p


def test_link_players_mints_ids_for_a_side_base_has_no_roster_of(tmp_path):
    """Afghanistan has no Base roster: its players get one stable id each (the Base id when the exact full name is a Base player), not a blank."""
    store = Store(tmp_path)
    _canon(store)
    a = _prov_side(store, "crex-afg-1", "Afghanistan", ("Rahmanullah Gurbaz", "JE Root"))
    b = _prov_side(store, "crex-afg-2", "Afghanistan", ("Rahmanullah Gurbaz",))
    w = _prov_side(store, "crex-afgw-1", "Afghanistan Women", ("Rahmanullah Gurbaz",), gender="female")
    st = link_players(store)
    ids = lambda p: [x["player_id"] for x in json.loads(p.read_text())["players"]]  # noqa: E731
    gurbaz, root = ids(a)
    assert gurbaz == ids(b)[0] == minted_id("Rahmanullah Gurbaz") and len(gurbaz) == 8
    assert root == "a343262c", "a Base player with this exact name keeps his Base id"
    assert ids(w)[0] != gurbaz, "the women's side is its own pool"
    assert st["unmatched"] == 0 and st["minted"] == 3
    assert "Gurbaz" not in (tmp_path / "provisional_unmatched.csv").read_text()
    assert link_players(store)["already"] == 4, "a second run leaves every id as it is"


def test_link_players_mints_an_id_for_a_newcomer_to_a_side_base_covers(tmp_path):
    store = Store(tmp_path)
    _canon(store, players=(("HC Brook", "4ae1755b"), ("JE Root", "a343262c"), ("PWH de Silva", "5c0e2f11")))
    p = _prov(store, names=("Ramnivas Golada",))
    st = link_players(store)
    assert st["minted"] == 1
    assert json.loads(p.read_text())["players"][0]["player_id"] == minted_id("Ramnivas Golada")


def test_new_to_base_refuses_anybody_base_could_already_have():
    ros = {("england", "male"): {"a": ("GH Vihari", "2026", 5), "b": ("PWH de Silva", "2026", 5), "c": ("CV Varun", "2026", 5)}}
    everyone = {"male": {"GH Vihari", "PWH de Silva", "CV Varun", "SS Yadav"}}
    for known in ("Hanuma Vihari",        # a Base surname, initials in another order
                  "Wanindu Hasaranga",    # the side's initials spell the name
                  "Varun Chakaravarthy",  # shares a name word with a team mate
                  "Sachin Yadav",         # a Base surname anywhere: left blank
                  "R Golada"):            # initials alone say too little
        assert not new_to_base(known, "England", ros, everyone), known
    assert new_to_base("Ramnivas Golada", "England", ros, everyone)


def test_link_players_gives_a_minted_id_back_to_base_once_it_lists_him(tmp_path):
    store = Store(tmp_path)
    _canon(store, players=(("R Golada", "1111aaaa"),))
    p = _prov(store, names=("Ramnivas Golada",))
    doc = json.loads(p.read_text())
    doc["players"][0]["player_id"] = minted_id("Ramnivas Golada")
    p.write_text(json.dumps(doc))
    link_players(store)
    assert json.loads(p.read_text())["players"][0]["player_id"] == "1111aaaa"


def test_combined_dedupes_when_cricsheet_lands(tmp_path):
    store = Store(tmp_path)
    _canon(store)
    _prov(store)
    assert any(r["match_id"] == "crex-eng-vs-pak" for r in iter_combined(store, "matches"))
    assert not any(r["match_id"] == "crex-eng-vs-pak" for r in iter_combined(store, "matches", False))
    _canon(store, date="2026-10-20", mid="c2")  # Base publishes the same fixture
    ids = [r["match_id"] for r in iter_combined(store, "players")]
    assert "crex-eng-vs-pak" not in ids and "c2" in ids


def test_freshness_and_cli(tmp_path, capsys):
    from datetime import date
    store = Store(tmp_path)
    _canon(store, date="2026-10-14")
    _prov(store)
    f = freshness(store, today=date(2026, 10, 22))
    assert f["age_days"] == 8 and f["provisional_after_canonical"] == 1
    assert main(["--data-dir", str(tmp_path), "freshness", "--max-age-days", "100000"]) == 0
    assert main(["--data-dir", str(tmp_path), "freshness", "--max-age-days", "-1"]) == 1
    main(["--data-dir", str(tmp_path), "link-players"])
    capsys.readouterr()
    main(["--data-dir", str(tmp_path), "query", "Brook"])
    out = capsys.readouterr().out
    assert "2026-10-20" in out and "4ae1755b" in out
    main(["--data-dir", str(tmp_path), "query", "Brook", "--canonical-only"])
    assert "2026-10-20" not in capsys.readouterr().out


def test_one_person_one_id_in_scraped_data():
    """Same-person duplicates fixed by player_aliases.csv: a minted (or wrongly linked) id must not stay in the scraped files."""
    import json
    from pathlib import Path
    root = Path(__file__).resolve().parents[1] / "data"
    gone = {("Anushka Sharma", "9007f640"), ("Niki Prasad", "a9325148"), ("Charis Pavely", "989d3867"), ("Bess Heath", "592c1385"),
            ("Tim Robinson", "24619756"), ("Dean Foxcroft", "463a25ea"), ("James Rew", "7233b9d8"), ("Rubin Hermann", "558e7fdc"),
            ("Nimna Nimsara De Silva", "94cd2abd"), ("Amshi de Silva", "7d608e12"), ("Kartik Sharma", "163b7ef5"),
            ("Ollie Pope", "8f6630c1"), ("David Bedingham", "43bc2aa3"), ("Connor Esterhuizen", "1ec429d1"), ("Jason Smith", "93391536"), ("Graeme Smith", "91cd48e0"),
            ("Awais Ahmed", "f9f857dc"), ("Hardus Viljoen", "7a80e2a5"), ("Hardus Viljoen", "69c2f86b"), ("Richard Seletswane", "15531194"),
            ("Muhammad Manack", "5ec126fa"), ("Imran Manack", "8803186e"), ("Semal Pillay", "29bcd46c"),
            ("Mitchell Owen", "c80e2b02")}
    for f in (root / "provisional").glob("*.json"):
        for p in json.loads(f.read_text(encoding="utf-8")).get("players", []):
            assert (p["player"], p.get("player_id")) not in gone, (f.name, p["player"])
    f1580 = json.loads((root / "provisional" / "crex-dol-vs-war-15th-first-class-csa-4-day-series-division-1-2026-27-match-updates-1580.json").read_text(encoding="utf-8"))
    by1580 = {p["player"]: p["player_id"] for p in f1580["players"]}
    assert by1580["Hanu Viljoen"] == "7a80e2a5" and by1580["Joshua Richards"] == "15531194"
    assert by1580["Romashan Pillay"] == "29bcd46c" and by1580["Semal Pillay"] == "e5dcfd22"
    assert by1580["Jade Smith"] == "23fd4859" and by1580["Muhammad Manack"] == "4ccfcffa"
    for f in (root / "provisional").glob("*aus-a-vs-ind-a*2026*.json"):
        for p in json.loads(f.read_text(encoding="utf-8")).get("players", []):
            if p["player"] == "Mitchell Owen":
                assert p["player_id"] == "f2c936d7"
    al = load_aliases(Store(root))
    for name, team, want in (("Anushka Sharma", "India A Women", "9b3b9987"), ("Amshi de Silva", "Abu Dhabi Knight Riders", "dbe38f35"),
                             ("Kartik Sharma", "Rajasthan", "7b679de5"), ("Rubin Hermann", "Titans", "9c821d2e"),
                             ("Ollie Pope", "England A", "e94bc520"), ("David Bedingham", "South Africa A", "a1b69936"),
                             ("Connor Esterhuizen", "South Africa A", "ef9acbcc"), ("Jason Smith", "South Africa A", "91cd48e0"),
                             ("Graeme Smith", "South Africa", "72861603"), ("Awais Ahmed", "Gulf Giants", "5408ddbf"),
                             ("Awais Ahmed", "Yas Lions", "5408ddbf"), ("Jade Smith", "Warriors", "23fd4859"),
                             ("Jevano Baron", "Rocks", "611e19c6"), ("Kaden Solomons", "Rocks", "11e42941"),
                             ("Ruan Terblanche", "Rocks", "3706022b"), ("Jordan Morris", "Warriors", "c4af0e24"),
                             ("Khaya Fakude", "Lions", "c17c7812"), ("Rafeeq Patel", "Lions", "304d871b"),
                             ("Nico van Zyl", "Knights", "e48b6a3b"), ("Ross Boast", "Knights", "753e69a6"),
                             ("Ruben Maree", "Knights", "f386746f"), ("Ntando Soni", "Knights", "d563799f"),
                             ("Sipho Potsane", "South Africa Emerging", "95ba785f"), ("Hanu Viljoen", "Dolphins", "7a80e2a5"),
                             ("Hardus Viljoen", "Emirates Eagles", "a316d663"), ("Joshua Richards", "Dolphins", "15531194"),
                             ("Richard Seletswane", "Lions", "52caf24a"), ("Imran Manack", "Rocks", "5ec126fa"),
                             ("Muhammad Manack", "Warriors", "4ccfcffa"), ("Mitchell Owen", "Australia A", "f2c936d7"), ("Romashan Pillay", "Dolphins", "29bcd46c"),
                             ("Semal Pillay", "Dolphins", "e5dcfd22")):
        assert resolve(name, team, {}, al)[0] == want
    # the books' spellings that used to link to a namesake: Mohammad Shoriful Islam is Shoriful Islam (not Mahfijul Islam), A de Silva is Amshi de Silva
    # (not Dhananjaya), Hemanth Reddy of Andhra is M Hemanth Reddy (not Harishankar Reddy)
    rows = {tuple(r.split(",")[:1] + r.split(",")[1:2]) for r in (root.parent / "value_bets" / "mappings" / "players.csv").read_text(encoding="utf-8").splitlines() if r and not r.startswith("#")}
    for spelling, pid in (("Mohammad Shoriful Islam", "bb34fd31"), ("A de Silva", "dbe38f35"), ("Hemanth Reddy Maramreddy", "82eb91c3"), ("Hemanth Reddy", "82eb91c3"),
                          ("A Ahmad", "5408ddbf"), ("Awais Ahmed", "5408ddbf"), ("Richard Seletswane", "52caf24a"),
                          ("Muhammad Manack", "4ccfcffa"), ("Semal Pillay", "e5dcfd22"), ("Hardus Viljoen", "a316d663")):
        assert (spelling, pid) in rows, spelling


def test_link_players_replaces_a_minted_id_once_an_alias_names_the_player(tmp_path):
    import json

    from cricket_data.registry import link_players, minted_id

    store = Store(tmp_path)
    (tmp_path / "mappings").mkdir()
    (tmp_path / "mappings" / "player_aliases.csv").write_text("raw_name,team,player_id\nRubin Hermann,,9c821d2e\n", encoding="utf-8")
    (tmp_path / "provisional").mkdir()
    doc = {"date": "2026-12-01", "gender": "male", "match_id": "m", "players": [
        {"player": "Rubin Hermann", "team": "England A", "player_id": minted_id("Rubin Hermann", "male")},
        {"player": "Other Man", "team": "England A", "player_id": "abc12345"}]}
    f = tmp_path / "provisional" / "m.json"
    f.write_text(json.dumps(doc), encoding="utf-8")
    link_players(store)
    ids = [p["player_id"] for p in json.loads(f.read_text(encoding="utf-8"))["players"]]
    assert ids == ["9c821d2e", "abc12345"]


def test_token_subset_blocks_initials_mismatch_and_cross_token_fuzzy():
    ros = {
        ("lions", "male"): {"15531194": ("J Richards", "2024-10-09", 7), "2cd3b457": ("M Manack", "2024-09-27", 5)},
        ("dolphins", "male"): {"29bcd46c": ("RS Pillay", "2024-10-06", 3)},
        ("kolkatanightriders", "male"): {"a": ("CV Varun", "2025-05-01", 20)},
    }
    assert resolve("Richard Seletswane", "Lions", ros, {})[0] == ""
    assert resolve("Armaan Manack", "Lions", ros, {})[0] == ""
    assert resolve("Semal Pillay", "Dolphins", ros, {})[0] == ""
    assert resolve("Varun Chakaravarthy", "Kolkata Night Riders", ros, {}) == ("a", "token_subset", "")


def test_boland_and_rocks_share_one_roster():
    ros = {("boland", "male"): {"5ec126fa": ("I Manack", "2024-10-19", 30)}}
    assert resolve("Imran Manack", "Rocks", ros, {})[0] == "5ec126fa"
    assert resolve("Imran Manack", "Boland", ros, {})[0] == "5ec126fa"


def test_link_players_refuses_duplicate_player_id_in_same_match(tmp_path):
    store = Store(tmp_path)
    (tmp_path / "mappings").mkdir()
    (tmp_path / "mappings" / "player_aliases.csv").write_text(
        "raw_name,team,player_id\nRomashan Pillay,Dolphins,29bcd46c\nSemal Pillay,Dolphins,29bcd46c\n",
        encoding="utf-8",
    )
    (tmp_path / "provisional").mkdir()
    doc = {
        "date": "2026-11-26",
        "gender": "male",
        "match_id": "m-dup",
        "players": [
            {"player": "Romashan Pillay", "team": "Dolphins", "player_id": "29bcd46c"},
            {"player": "Semal Pillay", "team": "Dolphins", "player_id": ""},
        ],
    }
    f = tmp_path / "provisional" / "m-dup.json"
    f.write_text(json.dumps(doc), encoding="utf-8")
    st = link_players(store)
    ids = [p["player_id"] for p in json.loads(f.read_text(encoding="utf-8"))["players"]]
    assert ids == ["29bcd46c", ""]
    assert st["unmatched"] == 1
    assert "duplicate_id" in (tmp_path / "provisional_unmatched.csv").read_text(encoding="utf-8")



def test_checked_source_key_precedes_name_claim_without_replacing_existing_id(tmp_path):
    store = Store(tmp_path)
    _canon(store)
    match = _prov(store, names=("Harry Brook", "H Brown", "J Root"))
    doc = json.loads(match.read_text())
    doc["players"][1]["source_player_id"] = "ABC"
    doc["players"][2].update(player_id="a343262c", source_player_id="ABC")
    match.write_text(json.dumps(doc))
    mappings = tmp_path / "mappings"
    mappings.mkdir()
    (mappings / "player_identity.csv").write_text("# checked data\nplayer_id,source_id,note\n4ae1755b,ABC,checked\n")
    stats = link_players(store)
    assert stats["linked"] == 1 and stats["already"] == 1
    assert [r["player_id"] for r in json.loads(match.read_text())["players"]] == ["", "4ae1755b", "a343262c"]
    report = (tmp_path / "provisional_unmatched.csv").read_text()
    assert "Harry Brook,duplicate_id,4ae1755b" in report
    assert link_players(store)["files_changed"] == 0


def test_multi_owner_and_superseded_source_keys_fall_back_to_names(tmp_path):
    store = Store(tmp_path)
    _canon(store)
    match = _prov(store, names=("H Brown", "B James", "Joe Root"))
    doc = json.loads(match.read_text())
    for row, key in zip(doc["players"], ["ABC", "PQR", "DEF"], strict=True):
        row["source_player_id"] = key
    match.write_text(json.dumps(doc))
    mappings = tmp_path / "mappings"
    mappings.mkdir()
    (mappings / "player_identity.csv").write_text(
        "player_id,source_id,note\n4ae1755b,ABC,old\na343262c,ABC,photo-only\n"
        "4ae1755b,PQR,old\n4ae1755b,XYZ,replacement\n")
    assert link_players(store)["linked"] == 1
    assert [row["player_id"] for row in json.loads(match.read_text())["players"]] == ["", "", "a343262c"]


def test_a_checked_name_keeps_its_id_on_a_new_youth_or_a_side(tmp_path):
    import json

    from cricket_data.registry import aliases_by_name, link_players, minted_id
    (tmp_path / "mappings").mkdir()
    (tmp_path / "provisional").mkdir()
    (tmp_path / "mappings" / "player_aliases.csv").write_text(
        "raw_name,team,player_id\nJames Rew,England A,521595e7\nJo Smith,England A,11111111\nJo Smith,India A,22222222\n")
    assert aliases_by_name(Store(tmp_path)) == {("male", "james rew"): "521595e7"}  # two ids for one name: no guess
    p = tmp_path / "provisional" / "crex-m.json"
    p.write_text(json.dumps({"match_id": "crex-m", "date": "2022-01-01", "gender": "male", "players": [
        {"player": "James Rew", "team": "England U19"}, {"player": "Jo Smith", "team": "England U19"}]}))
    link_players(Store(tmp_path))
    got = {x["player"]: x["player_id"] for x in json.loads(p.read_text())["players"]}
    assert got == {"James Rew": "521595e7", "Jo Smith": minted_id("Jo Smith")}


def test_a_name_guess_never_puts_two_people_under_one_id(tmp_path):
    """Surname plus first initial is not a person: a scorecard from long before the Base player's debut, or a second given name, gets its own id,
    and a row already linked that way is moved to it."""
    store = Store(tmp_path)
    _canon(store, players=(("AB Sharma", "9b3b9987"),))
    old = _prov(store, date="2006-08-24", mid="crex-old", names=("Amita Sharma",))
    new = [_prov(store, date=f"2026-10-0{i}", mid=f"crex-new{i}", names=("Anushka Sharma",)) for i in (2, 3)]
    other = _prov(store, date="2026-10-05", mid="crex-other", names=("Arpita Sharma",))
    doc = json.loads(old.read_text())
    doc["players"][0]["player_id"] = "9b3b9987"  # what the earlier linker stored
    old.write_text(json.dumps(doc))
    st = link_players(store)

    def pid(p):
        return json.loads(p.read_text())["players"][0]["player_id"]

    assert st["split"] == 1
    assert [pid(p) for p in new] == ["9b3b9987", "9b3b9987"]
    assert pid(old) == minted_id("Amita Sharma") and pid(other) == minted_id("Arpita Sharma")
    again = link_players(store)
    assert again["split"] == again["linked"] == 0 and pid(old) == minted_id("Amita Sharma")


def test_the_sources_own_player_key_decides_over_the_name(tmp_path):
    store = Store(tmp_path)
    _canon(store, players=(("AB Sharma", "9b3b9987"),))
    paths = []
    for i, (name, sid) in enumerate((("Anushka Sharma", "KAG"), ("Anushka Sharma", "KAG"), ("Anu Sharma", "KAG"), ("Anushka Sharma", "ZZZ")), 1):
        p = _prov(store, date=f"2026-10-0{i}", mid=f"crex-k{i}", names=(name,))
        d = json.loads(p.read_text())
        d["players"][0]["source_player_id"] = sid
        if sid == "ZZZ":
            d["players"][0]["team"] = "Pakistan"  # a namesake on a side Base never listed this player for
        p.write_text(json.dumps(d))
        paths.append(p)
    link_players(store)
    ids = [json.loads(p.read_text())["players"][0]["player_id"] for p in paths]
    assert ids[:3] == ["9b3b9987"] * 3 and ids[3] != "9b3b9987"


def test_a_minted_row_joins_the_id_the_source_key_gives_the_same_name_on_the_same_side(tmp_path):
    # Nathan McSweeney: two Australia A one-dayers kept a minted id while the third, carrying the source key, had his Base id.
    store = Store(tmp_path)
    (tmp_path / "mappings").mkdir()
    (tmp_path / "mappings" / "player_identity.csv").write_text("player_id,source_id,note\ne94d2d50,5FQ,checked\n")
    (tmp_path / "provisional").mkdir()
    minted = minted_id("Nathan McSweeney", "male")

    def save(mid, team, pid, key=""):
        row = {"player": "Nathan McSweeney", "team": team, "player_id": pid, **({"source_player_id": key} if key else {})}
        f = tmp_path / "provisional" / f"{mid}.json"
        f.write_text(json.dumps({"match_id": mid, "date": "2026-10-09", "gender": "male", "players": [row]}))
        return f

    keyed = save("m3", "Australia A", "e94d2d50", "5FQ")
    old = save("m2", "Australia A", minted)
    other_side = save("m9", "Some Club XI", minted)  # the same name on another side is not known to be him
    assert link_players(store)["linked"] == 1
    ids = {f.stem: json.loads(f.read_text())["players"][0]["player_id"] for f in (keyed, old, other_side)}
    assert ids == {"m3": "e94d2d50", "m2": "e94d2d50", "m9": minted}
    assert link_players(store)["files_changed"] == 0


def _moved_setup(tmp_path, extra=()):
    """Base knows "L Johnson" for Otago only; Central Stags is a side Base covers without him. ``extra``: more (name, id) on Otago."""
    store = Store(tmp_path)
    for mid, team, players in (("o1", "Otago", (("L Johnson", "a573ad7a"), *extra)), ("c1", "Central Stags", (("W Young", "11111111"),))):
        store.upsert([MatchRecord(match_id=mid, date="2025-02-01", match_type="T20", team_type="club", gender="male", event="e", venue="v",
                                  team_a=team, team_b="Auckland", winner=team, status="canonical", source="cricsheet",
                                  players=[PlayerPerf(match_id=mid, date="2025-02-01", player=n, player_id=pid, team=team, opponent="Auckland",
                                                      runs=10) for n, pid in players])])

    def row(mid, day, team, name, key, pid=""):
        f = tmp_path / "provisional" / f"{mid}.json"
        f.parent.mkdir(parents=True, exist_ok=True)
        pl = {"player": name, "team": team, "player_id": pid, **({"source_player_id": key} if key else {})}
        f.write_text(json.dumps({"match_id": mid, "date": day, "gender": "male", "players": [pl]}))
        return f

    return store, row


def _ids(*files):
    return [json.loads(f.read_text())["players"][0]["player_id"] for f in files]


def test_a_player_who_moved_is_found_by_the_sources_player_number(tmp_path):
    store, row = _moved_setup(tmp_path)
    before = row("p1", "2026-12-20", "Otago", "Llew Johnson", "5GF")
    after = row("p2", "2026-12-27", "Central Stags", "Llew Johnson", "5GF")
    other_name = row("p3", "2026-12-28", "Central Stags", "Lou Johnson", "5GF")
    no_number = row("p4", "2026-12-29", "Central Stags", "Llew Johnson", "")
    link_players(store)
    link_players(store)  # the second run is what sees the first run's link, and changes nothing after it
    assert _ids(before, after, other_name, no_number) == ["a573ad7a", "a573ad7a", "", ""]


def test_the_players_number_decides_nothing_when_it_is_not_one_person(tmp_path):
    store, row = _moved_setup(tmp_path, extra=(("LM Johnson", "22222222"),))
    row("p1", "2026-12-20", "Otago", "Llew Johnson", "5GF", pid="a573ad7a")
    row("p2", "2026-12-21", "Otago", "Llew Johnson", "5GF", pid="22222222")  # one number, two players
    shared = row("p3", "2026-12-27", "Central Stags", "Llew Johnson", "5GF")
    row("p4", "2026-12-20", "Otago", "Llew Johnson", "7AA", pid="a573ad7a")
    row("p5", "2026-12-21", "Otago", "Llew Johnson", "7BB", pid="a573ad7a")  # one player, two numbers: namesakes under one id, or a wrong link
    twice = row("p6", "2026-12-27", "Central Stags", "Llew Johnson", "7AA")
    link_players(store)
    assert _ids(shared, twice) == ["", ""]
