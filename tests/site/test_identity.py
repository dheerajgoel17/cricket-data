import json
from pathlib import Path

from cricket_site import identity as I

SITEMAP = [("NGF", "ajaz patel"), ("A9", "axar patel"), ("S1", "harry brook"), ("S2", "avishka fernando"), ("S3", "asitha fernando"), ("S4", "vaibhav sooryavanshi"),
           ("S5", "kusal mendis"), ("S6", "kamindu mendis"), ("S7", "sam curran"), ("S8", "sam curran"), ("S9", "tom curran")]
NAMES = {"p1": "HC Brook", "p2": "BKG Mendis", "p3": "PHKD Mendis", "p4": "V Suryavanshi", "p5": "AM Fernando", "p6": "WIA Fernando", "p7": "SM Curran",
         "p8": "Asitha Fernando", "p9": "Chipo Mugeri-Tiripano"}


def priced(hist, *book):
    return {"hist": hist, "names": sorted(book)}


def test_a_source_id_comes_from_an_override_first_then_the_photo_map_then_the_books_exact_name():
    books = {"p1": priced("HC Brook"), "p2": priced("BKG Mendis", "Kusal Mendis"), "p3": priced("Kamindu Mendis"), "p4": priced("V Suryavanshi")}
    table, review, added, _ = I.build({"p1": "c:S1", "p5": "w:a.jpg"}, SITEMAP, NAMES, books, {"p4": "S4"})
    assert table["s"] == {"p1": "S1", "p2": "S5", "p3": "S6", "p4": "S4"}
    assert added == {"p2": "S5", "p3": "S6", "p4": "S4"}, "the photo map already had p1"
    assert table["b"] == {"p2": ["Kusal Mendis"]}, "a book name equal to ours adds nothing"
    assert review == []


def test_the_exact_name_of_a_priced_player_replaces_a_photo_link_to_a_namesake_but_not_one_that_somebody_else_holds():
    names = {**NAMES, "pa": "AR Patel", "pb": "AY Patel"}
    # the photo map's initials-and-surname match gave Axar Patel the source's "Ajaz Patel"; the books say Axar Patel, and one source player has that name
    table, review, added, _ = I.build({"pa": "c:NGF"}, SITEMAP, names, {"pa": priced("Axar Patel", "AR Patel")}, {})
    assert table["s"] == {"pa": "A9"} and added == {"pa": "A9"} and review == []
    # a photo link that agrees with the books stays; one with no evidence from the books stays
    assert I.build({"pa": "c:A9"}, SITEMAP, names, {"pa": priced("Axar Patel")}, {})[0]["s"] == {"pa": "A9"}
    assert I.build({"pa": "c:NGF"}, SITEMAP, names, {"pa": priced("AR Patel")}, {})[0]["s"] == {"pa": "NGF"}
    # the exact name never takes a source player the photo map gave to another player: the photo link it already had is kept, and the disagreement is reviewed
    table, review, _, _ = I.build({"pa": "c:NGF", "pb": "c:A9"}, SITEMAP, names, {"pa": priced("Axar Patel")}, {})
    assert table["s"] == {"pa": "NGF", "pb": "A9"}
    assert [(r["pid"], r["why"]) for r in review] == [("pa", "the source player with this name (A9) is already linked to pb; his own link NGF came from a name match")]
    # a hand-checked link is never replaced by the books
    assert I.build({}, SITEMAP, names, {"pa": priced("Axar Patel")}, {"pa": "NGF"})[0]["s"] == {"pa": "NGF"}


def test_an_override_beats_the_photo_map_and_takes_the_source_player_from_whoever_the_name_matcher_gave_him_to():
    table, _, added, _ = I.build({"p5": "c:S2"}, SITEMAP, NAMES, {}, {"p6": "S2"})
    assert table["s"] == {"p6": "S2"} and added == {"p6": "S2"}


def test_an_override_naming_an_id_the_sources_list_lacks_is_not_taken_and_without_a_list_it_is_taken_on_trust():
    table, review, _, _ = I.build({}, SITEMAP, NAMES, {}, {"p4": "S99"})
    assert table["s"] == {} and review[0]["pid"] == "p4" and "S99" in review[0]["why"]
    assert I.build({}, [], NAMES, {}, {"p4": "S99"})[0]["s"] == {"p4": "S99"}


def test_what_cannot_be_linked_is_reviewed_with_the_reason_and_who_it_might_be():
    books = {"p4": priced("V Suryavanshi"), "p6": priced("WIA Fernando"), "p7": priced("SM Curran", "Sam Curran"), "p9": priced("Chipo Mugeri-Tiripano", "C Mugeri-Tiripano")}
    table, review, added, _ = I.build({}, SITEMAP, NAMES, books, {})
    assert table["s"] == {} and added == {}
    by = {r["pid"]: r for r in review}
    assert by["p4"]["why"] == "no source player has this name" and by["p4"]["suggest"] == [["S4", "vaibhav sooryavanshi"]], "Suryavanshi ~ Sooryavanshi, same first initial"
    assert by["p6"]["suggest"] == [["S2", "avishka fernando"], ["S3", "asitha fernando"]], "W, I, A: the given names starting with A; the surname is the same"
    assert by["p7"]["why"] == "several source players have this name" and by["p7"]["suggest"] == [["S7", "sam curran"], ["S8", "sam curran"]]
    assert by["p9"]["suggest"] == [] and by["p9"]["books"] == ["C Mugeri-Tiripano"]
    assert [r["pid"] for r in review] == ["p9", "p7", "p4", "p6"], "listed by name"


def test_several_source_players_with_the_book_name_drop_a_namesake_photo_link_and_review():
    """Rohit Sharma: three source ids share the name; the photo map had picked Rydham (MJC). Keep a photo link only when it is one of the Rohits."""
    sitemap = [("MJC", "rydham sharma"), ("2X", "rohit sharma"), ("60H", "rohit sharma"), ("PAR", "rohit sharma")]
    names = {"rg": "RG Sharma"}
    books = {"rg": priced("RG Sharma", "Rohit Sharma")}
    table, review, added, _ = I.build({"rg": "c:MJC"}, sitemap, names, books, {})
    assert table["s"] == {} and added == {}  # namesake dropped; not replaced by a guess among the three
    assert len(review) == 1 and review[0]["pid"] == "rg" and review[0]["why"] == "several source players have this name"
    assert review[0]["suggest"] == [["2X", "rohit sharma"], ["60H", "rohit sharma"], ["PAR", "rohit sharma"]]
    # a photo link that is already one of the book-name hits stays (no review, no churn)
    table, review, _, _ = I.build({"rg": "c:2X"}, sitemap, names, books, {})
    assert table["s"] == {"rg": "2X"} and review == []


def test_two_of_our_players_claiming_one_source_player_get_neither():
    books = {"p5": priced("AM Fernando", "Asitha Fernando"), "p8": priced("Asitha Fernando")}
    table, review, _, _ = I.build({}, SITEMAP, NAMES, books, {})
    assert table["s"] == {}
    assert {r["pid"] for r in review} == {"p5", "p8"} and all("claimed by 2" in r["why"] for r in review)


def test_a_source_player_already_linked_to_another_is_not_given_away_by_a_name():
    table, review, _, _ = I.build({"p2": "c:S5"}, SITEMAP, NAMES, {"p3": priced("PHKD Mendis", "Kusal Mendis")}, {})
    assert table["s"] == {"p2": "S5"} and review[0]["pid"] == "p3" and "already linked to p2" in review[0]["why"]


def test_overrides_file_skips_comments_and_the_header_and_a_later_line_wins(tmp_path):
    (tmp_path / "mappings").mkdir()
    (tmp_path / "mappings" / "player_identity.csv").write_text(
        "# links checked by hand\nplayer_id,source_id,note\n\np4,S4,\"V Suryavanshi, spelled differently\"\np6,S2,first\np6,S3,second\n  # indented comment\n,S1,no player\n")
    assert I.load_overrides(tmp_path) == {"p4": "S4", "p6": "S3"}
    assert I.load_overrides(tmp_path / "nowhere") == {} and I.load_overrides(None) == {}


def test_books_are_collected_from_the_book_file_and_the_archive_and_a_broken_file_is_skipped(tmp_path):
    out = tmp_path / "out"
    (tmp_path / "archive" / "2026-10").mkdir(parents=True)
    out.mkdir()
    (out / "book_lines.json").write_text(json.dumps({"lines": [{"pid": "p2", "player": "BKG Mendis", "book_name": "Kusal Mendis"}, {"pid": "p3", "player": "PHKD Mendis"}]}))
    (tmp_path / "archive" / "2026-10" / "a.json").write_text(json.dumps({"lines": [{"pid": "p2", "player": "BKG Mendis", "book_name": "K Mendis"}, {"pid": "p3", "player": "PHKD Mendis", "book_name": "Kamindu Mendis"}]}))
    (tmp_path / "archive" / "2026-10" / "b.json").write_text('{"lines": [')
    assert I.collect_books(out) == {"p2": {"hist": "BKG Mendis", "names": ["K Mendis", "Kusal Mendis"]}, "p3": {"hist": "PHKD Mendis", "names": ["Kamindu Mendis"]}}
    (tmp_path / "empty" / "out").mkdir(parents=True)
    assert I.collect_books(None) == {} and I.collect_books(tmp_path / "empty" / "out") == {}


def test_the_review_reads_as_a_table_with_the_line_to_add():
    r = [{"pid": "p4", "name": "V Suryavanshi", "books": [], "why": "no source player has this name", "suggest": [["S4", "vaibhav sooryavanshi"]]}]
    md = I.to_markdown(r)
    assert "| V Suryavanshi | `p4` | - | no source player has this name | `S4` vaibhav sooryavanshi |" in md and "player_identity.csv" in md
    assert "Every priced player is linked" in I.to_markdown([])


def test_the_committed_overrides_file_lists_each_player_once_and_marks_shared_photos():
    """An intentional second record shares the portrait of the first player listed for the source id."""
    import csv
    from pathlib import Path

    f = Path(__file__).resolve().parents[2] / "data" / "mappings" / "player_identity.csv"
    rows = [r for r in csv.reader(x for x in f.read_text(encoding="utf-8").splitlines() if x.strip() and not x.lstrip().startswith("#")) if r[0] != "player_id"]
    assert all(len(r) >= 3 and r[2].strip() for r in rows), "every link says who he is and why"
    assert len({r[0] for r in rows}) == len(rows)
    seen = set()
    for _, source_id, note, *_ in rows:
        assert (source_id in seen) == note.startswith("Second record for ")
        seen.add(source_id)
    assert {r[0]: r[1] for r in rows}["85e0cf10"] == "EF"   # M Prasidh Krishna is Prasidh Krishna, not another Krishna
    by = {r[0]: r[1] for r in rows}
    assert by["740742ef"] == "2X" and by["d12143bf"] == "IB" and by["89bbc67a"] == "PA" and by["18fac429"] == "1C0"
    assert len(I.load_overrides(f.parents[1])) == len(rows)


def test_the_committed_overrides_link_lahiru_udara_to_his_source_player():
    from pathlib import Path

    data = Path(__file__).resolve().parents[2] / "data"
    assert I.load_overrides(data).get("07b6c3c1") == "4XE"


def test_a_minted_id_for_a_person_base_lists_by_initials_shares_the_face_but_not_the_link():
    """Dewan Marais: the scraped scorecards mint an id for the full name, Base has 'D Marais' (the photo matcher gave him the source page). The priced minted id is the
    same person, so he gets the picture; the identity link stays with the one id that holds it."""
    names = {"base": "D Marais", "ap": "AL Phehlukwayo"}
    sitemap = [("M1", "dewan marais"), ("P1", "andile phehlukwayo")]
    books = {"min": priced("Dewan Marais"), "min2": priced("Andile Phehlukwayo")}
    table, review, added, also = I.build({"base": "c:M1", "ap": "c:P1"}, sitemap, names, books, {})
    assert table["s"] == {"base": "M1", "ap": "P1"} and also == {"min": "M1", "min2": "P1"} and review == []
    # a Base-named priced player is not given somebody else's page this way, whatever his book name says (BKG Mendis is Kusal; PHKD is Kamindu)
    _, review, _, also = I.build({"p2": "c:S5"}, SITEMAP, NAMES, {"p3": priced("PHKD Mendis", "Kusal Mendis")}, {})
    assert also == {} and review[0]["pid"] == "p3"
    # the holder must be name-compatible with the source player: 'AB Marais' is not 'Dewan'
    _, review, _, also = I.build({"base": "c:M1"}, sitemap, {"base": "AB Marais"}, {"min": priced("Dewan Marais")}, {})
    assert also == {} and review[0]["pid"] == "min"
    # a link somebody checked by hand is never shared on a name
    _, review, _, also = I.build({}, sitemap, {"base": "D Marais"}, {"min": priced("Dewan Marais")}, {"base": "M1"})
    assert also == {} and review[0]["pid"] == "min"


def test_a_source_id_repeated_in_the_overrides_is_one_person_under_two_ids_the_first_holds_the_link(tmp_path):
    """Base can list one player under two names (a long and a short initials form). Both ids get the face; only the first line holds the link."""
    table, review, _, also = I.build({"p5": "c:S2"}, SITEMAP, NAMES, {}, {"p6": "S2", "p5": "S2"})
    assert table["s"] == {"p6": "S2"} and also == {"p5": "S2"} and review == []
    # the hand line beats the photo map's own (different) link for the second id too
    table, _, _, also = I.build({"p5": "c:S3"}, SITEMAP, NAMES, {}, {"p6": "S2", "p5": "S2"})
    assert table["s"] == {"p6": "S2"} and also == {"p5": "S2"}


def test_a_minted_id_waits_for_the_base_players_and_the_books_before_it_takes_a_source_player():
    """A Nepal U19 'Niraj Kumar Yadav' with a minted id and NK Yadav (Base) both fit one source page. The matcher's link for the minted id must not block NK, whom the books name exactly."""
    sitemap = [("I1", "niraj kumar yadav"), ("F1", "free agent")]
    names = {"nk": "NK Yadav"}
    books = {"nk": priced("NK Yadav", "Niraj Kumar Yadav")}
    table, review, _, also = I.build({"min": "c:I1", "free": "c:F1"}, sitemap, names, books, {})
    assert table["s"] == {"nk": "I1", "free": "F1"}, "NK holds the page by his exact name; a minted id nobody else wants takes a free page"
    assert also == {"min": "I1"} and review == [], "the minted id is the same person by the compatibility rule, so he shares the face"
    # without a source list (an offline build) the photo map's links are taken as they always were
    assert I.build({"min": "c:I1"}, [], names, {}, {})[0]["s"] == {"min": "I1"}


def test_both_ids_of_one_person_priced_the_base_one_holds_the_link_and_the_minted_one_shares_the_face():
    """Athanaze: the books name 'Alick Athanaze' under two of our ids (Base's 'A Athanaze' and a minted one). Neither used to get the page ('claimed by 2')."""
    sitemap = [("5Z0", "alick athanaze")]
    names = {"base": "A Athanaze"}
    books = {"base": priced("A Athanaze", "Alick Athanaze"), "min": priced("Alick Athanaze")}
    for photo_p in ({}, {"base": "c:5Z0"}):   # whether or not the photo matcher had already given the page to the Base id
        table, review, _, also = I.build(photo_p, sitemap, names, books, {})
        assert table["s"] == {"base": "5Z0"} and also == {"min": "5Z0"} and review == []
    # two Base-named players with the same exact book name are still two namesakes: neither gets the page
    table, review, _, also = I.build({}, sitemap, {"a": "A Athanaze", "b": "AB Athanaze"}, {"a": priced("Alick Athanaze"), "b": priced("Alick Athanaze")}, {})
    assert table["s"] == {} and also == {} and len(review) == 2


def test_the_name_our_own_data_uses_first_decides_when_it_picks_one_source_player_whatever_another_book_prints():
    """AM Fernando is priced as 'Asitha Fernando'; one book also prints 'Avishka Fernando' under his id, which made two source players 'several'."""
    sitemap = [("S2", "avishka fernando"), ("S3", "asitha fernando")]
    books = {"af": priced("Asitha Fernando", "A Fernando", "Avishka Fernando")}
    table, review, _, _ = I.build({}, sitemap, {"af": "AM Fernando"}, books, {})
    assert table["s"] == {"af": "S3"} and review == []
    # our name picking nobody (initials) still lets the book names decide, as before
    table, review, _, _ = I.build({}, sitemap, {"af": "AM Fernando"}, {"af": priced("AM Fernando", "Asitha Fernando")}, {})
    assert table["s"] == {"af": "S3"}


def test_haryana_ankit_kumar_links_to_his_profile_among_namesakes():
    from pathlib import Path

    pid = "9765545f"
    overrides = I.load_overrides(Path(__file__).resolve().parents[2] / "data")
    sitemap = [("26U", "ankit kumar"), ("I1A", "ankit kumar")]
    books = {pid: priced("Ankit Kumar", "Ankit Rajesh Kumar")}
    table, review, added, _ = I.build(
        {pid: "c:I1A"}, sitemap, {pid: "Ankit Kumar"}, books, {pid: overrides[pid]},
    )
    assert table["s"][pid] == "26U"
    assert added[pid] == "26U"
    assert review == []


def test_verified_player_links_replace_conflicting_photo_matches():
    from pathlib import Path

    overrides = I.load_overrides(Path(__file__).resolve().parents[2] / "data")
    cases = [
        ("e4cdf230", "DG", "anukul roy", "OXJ", "alex roy", "e4cdf230"),
        ("5d69930d", "8IL", "daniel smith", "8IL", "daniel smith", "35205dfc"),
        ("dd572696", "AAU", "haider ali", "17L", "haider ali", "dd572696"),
        ("8e554b6b", "CMY", "abdul samad", "CMY", "abdul samad", "8e514b4c"),
        ("1c914163", "33", "yuvraj singh", "8HX", "yuvraj yogender singh", "1c914163"),
        ("c3d1402f", "32", "rp singh", "A18", "raghuvendra pratap singh", "c3d1402f"),
        ("b0eaaac6", "1DR", "ali khan", "LO8", "ali shamsher khan", "b0eaaac6"),
        ("ad427b5c", "1DE", "lalit yadav", "8DH", "lalit manoharsingh yadav", "ad427b5c"),
        ("33ffc3dd", "DU", "r sanjay yadav", "5IT", "ramsingh sonu yadav", "33ffc3dd"),
        ("ae6746e0", "1U6", "khurram khan", "XG", "khurram nawaz khan", "ae6746e0"),
        ("007113d7", "AUZ", "hamid shah", "7UJ", "hassnain ali shah", "007113d7"),
        ("2e171977", "A9", "axar patel", "NGF", "ajaz patel", "2e171977"),
        ("2e81a32d", "36", "bhuvneshwar kumar", "8YK", "bodhala vinay kumar", "2e81a32d"),
        ("7a80e2a5", "73H", "hanu viljoen", "AM", "hardus viljoen", "7a80e2a5"),
        ("9418198b", "EN", "prabhsimran singh", "AN3", "pheiroijam jotin singh", "9418198b"),
        ("bb351c23", "B8", "moeen ali", "QHG", "mohammad ali", "bb351c23"),
        ("bb95564b", "13U", "saif hassan", "J6L", "saif ul hassan", "bb95564b"),
        ("f088b960", "B2", "sarfaraz khan", "GDP", "sayam khan", "f088b960"),
        ("f0a99c08", "8HX", "yuvraj yogender singh", "8HX", "yuvraj yogender singh", "1c914163"),
        ("a316d663", "AM", "hardus viljoen", "73H", "hanu viljoen", "a316d663"),
        ("15531194", "735", "joshua richards", "9PT", "richard seletswane", "15531194"),
        ("52caf24a", "9PT", "richard seletswane", "735", "joshua richards", "52caf24a"),
        ("4ccfcffa", "A7Q", "muhammad manack", "2PF", "imran manack", "4ccfcffa"),
        ("e5dcfd22", "NQV", "semal pillay", "CFU", "romashan pillay", "e5dcfd22"),
    ]
    for pid, sid, name, conflicting_sid, conflicting_name, conflicting_pid in cases:
        sitemap = list({sid: name, conflicting_sid: conflicting_name}.items())
        table, _, added, _ = I.build(
            {conflicting_pid: f"c:{conflicting_sid}"}, sitemap, {}, {},
            {pid: overrides[pid]},
        )
        assert table["s"] == {pid: sid}
        assert added == {pid: sid}


def test_checked_photo_links_cover_spelling_variants_and_reclaim_namesakes():
    from pathlib import Path

    from cricket_site import build as B
    from value_bets.names import PlayerResolver

    data = Path(__file__).resolve().parents[2] / "data"
    overrides = I.load_overrides(data)
    expected = {"a3690f55": "D25", "9b3b9987": "KAG", "9103ecdb": "A5R", "f21043a5": "FD", "6f02fe2a": "3DX"}
    sitemap = [("D25", "khuzaima bin tanvir"), ("KAG", "anushka sharma"), ("A5R", "muhammad rohid khan"),
               ("FD", "kusal perera"), ("3DX", "muhammad waseem")]
    photo_map = {"106fe7a6": "c:FD", "09653658": "c:3DX"}
    names = {"a3690f55": "Khuzaima Tanveer", "106fe7a6": "KKV Perera", "09653658": "Mariam Waseem"}
    table, review, added, _ = I.build(photo_map, sitemap, names, {}, {pid: overrides[pid] for pid in expected})
    assert table["s"] == expected
    assert review == []
    assert B.faces({"p": {pid: f"c:{sid}" for pid, sid in added.items()}}, set(expected), set()) == {
        pid: f"c:{sid}" for pid, sid in expected.items()
    }

    resolver = PlayerResolver({"Desert Vipers": [("Khuzaima Tanveer", "a3690f55", "2026-11-27", 1)]})
    assert resolver.resolve("Khuzaima Bin Tanvir", ["Desert Vipers"])["player_id"] == "a3690f55"


def test_checked_links_distinguish_finn_and_fabian_allen_and_share_duplicate_portraits():
    from pathlib import Path

    from value_bets.names import PlayerResolver

    overrides = I.load_overrides(Path(__file__).resolve().parents[2] / "data")
    pids = ("bf74b130", "b52ffbbd", "8e554b6b", "0cf0e57d")
    table, review, _, shared = I.build(
        {"b52ffbbd": "c:4W4"},
        [("4W4", "finn allen"), ("L0", "fabian allen"), ("CMY", "abdul samad")],
        {}, {}, {pid: overrides[pid] for pid in pids},
    )
    assert table["s"] == {"bf74b130": "4W4", "b52ffbbd": "L0", "8e554b6b": "CMY"}
    assert shared == {"0cf0e57d": "CMY"}
    assert review == []

    resolver = PlayerResolver({
        "New Zealand": [("FH Allen", "bf74b130", "2026-11-27", 20)],
        "Abu Dhabi Knight Riders": [("FA Allen", "b52ffbbd", "2026-11-27", 20)],
    })
    assert resolver.resolve("Finn Allen", ["Abu Dhabi Knight Riders"])["player_id"] == "bf74b130"


def cards(**rows):
    return {pid: {"ids": set(sids), "name": name, "n": n} for pid, (sids, name, n) in rows.items()}


def test_the_scorecard_id_beats_a_name_match_to_a_namesake():
    sitemap = [("C1", "Rizwan Amanat Ali"), ("C2", "Rizwan Ali")]
    table, _, _, _ = I.build({"a": "c:C1"}, sitemap, {"a": "Rizwan Ali"}, {}, {}, cards(a=(["C2"], "Rizwan Ali", 8)), {"a": 8})
    assert table["s"] == {"a": "C2"}


def test_one_source_player_under_a_record_per_franchise_links_the_base_one_and_shares_the_face():
    sitemap = [("C1", "Shaun Marsh")]
    seen = cards(minted=(["C1"], "Shaun Marsh", 1))
    table, _, _, also = I.build({"base": "c:C1"}, sitemap, {"base": "S Marsh"}, {}, {}, seen, {"base": 375})
    assert table["s"] == {"base": "C1"} and also == {"minted": "C1"}


def test_a_stray_card_does_not_move_a_long_history_and_two_ids_on_one_record_prove_nothing():
    sitemap = [("C1", "Niraj Kumar Yadav"), ("C2", "Nandan Yadav")]
    names = {"a": "NK Yadav"}
    table, _, _, _ = I.build({"a": "c:C1"}, sitemap, names, {}, {}, cards(a=(["C2"], "Nandan Yadav", 3)), {"a": 97})
    assert table["s"] == {"a": "C1"}
    table, _, _, _ = I.build({}, sitemap, names, {}, {}, cards(a=(["C1", "C2"], "Niraj Yadav", 9)), {"a": 9})
    assert table["s"] == {}


def test_the_committed_overrides_put_katene_clarke_on_the_long_record():
    links = I.load_overrides(Path(__file__).resolve().parents[2] / "data")
    assert links["1e1a8922"] == "4VJ" and "52b400dd" not in links
