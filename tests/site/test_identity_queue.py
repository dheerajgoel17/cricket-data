"""The DAT-2 identity review queue: evidence, reasons, no auto-accept, and the hand-checked CSV is the authority."""
import json
from collections import Counter
from pathlib import Path

from cricket_site import guard as G
from cricket_site import identity_queue as Q

ROOT = Path(__file__).resolve().parents[2]


def write_csv(data, rows):
    (data / "mappings").mkdir(parents=True, exist_ok=True)
    (data / "mappings" / "player_identity.csv").write_text(
        "# hand checked\nplayer_id,source_id,note\n" + "\n".join(rows) + "\n", encoding="utf-8")


def write_docs(data, rows):
    (data / "provisional").mkdir(parents=True, exist_ok=True)
    (data / "provisional" / "doc.json").write_text(json.dumps({"match_id": "doc", "players": rows}), encoding="utf-8")


def build(review, data, **kw):
    kw.setdefault("matched_names", {})
    kw.setdefault("priced", set())
    kw.setdefault("now", "2026-12-17T00:00:00Z")
    return Q.build_queue(review, data, fixtures=kw.pop("fixtures", []), **kw)


def test_a_priced_unlinked_player_gets_ranked_evidence_a_reason_and_is_not_accepted(tmp_path):
    data = tmp_path / "data"
    write_csv(data, ["p9,S4,another player who already holds the page"])
    write_docs(data, [
        {"player_id": "p4", "player": "V Suryavanshi", "team": "India", "date": "2026-11-01", "source_player_id": "S4"},
        {"player_id": "p4", "player": "V Suryavanshi", "team": "India U19", "date": "2026-11-10", "source_player_id": "S5"},
    ])
    review = [{"pid": "p4", "name": "V Suryavanshi", "books": ["Vaibhav Sooryavanshi"],
               "why": "no source player has this name",
               "suggest": [["S4", "vaibhav sooryavanshi"], ["S4", "vaibhav sooryavanshi"], ["S6", "vaibhav sooryavansi"]]}]
    q = build(review, data, data_check={"mixed_ids": {"p4": ["S4"]}, "split_players": {}})
    (p,) = q["players"]
    assert p["player_id"] == "p4" and p["reason"] == "no source player has this name"
    assert [c["source_id"] for c in p["candidates"]] == ["S6", "S4"], "free candidate first; source ids are not repeated"
    blocked = next(c for c in p["candidates"] if c["source_id"] == "S4")
    assert blocked["already_linked_to"] == "p9" and not blocked["in_csv_for_this_player"]
    assert blocked["edit_distance"] == 0 and blocked["similarity"] == 1.0
    assert any("exact alias" in e for e in blocked["evidence"])
    assert any("same surname" in e for e in blocked["evidence"])
    assert any("data check" in e for e in blocked["evidence"])
    assert "p4,<source_id>" in p["accept"] and "player_identity.csv" in p["accept"]
    assert "India U19" in p["context"] and "2 scraped rows" in p["context"]
    assert q["counts"]["without_reason"] == 0 and q["counts"]["hand_link_problems"] == 0

    # a review item without the build's reason still carries an explicit one (never silent)
    q2 = build([{"pid": "p7", "name": "No Reason"}], data, data_check={})
    assert q2["players"][0]["reason"] and q2["counts"]["without_reason"] == 0


def test_the_hand_checked_csv_validation_blocks_duplicate_ids_and_a_link_without_a_note(tmp_path):
    assert Q.check_links(Q.read_links(ROOT / "data")) == [], "the committed hand-checked file is clean"
    links = [
        {"player_id": "p1", "source_id": "S1", "note": "checked"},
        {"player_id": "p1", "source_id": "S2", "note": "checked again"},
        {"player_id": "p2", "source_id": "S3", "note": ""},
        {"player_id": "p3", "source_id": "S1", "note": "not marked as a second record"},
        {"player_id": "p6", "source_id": "S4", "note": "one person"},
        {"player_id": "p5", "source_id": "S4", "note": "Second record for One Person"},
    ]
    problems = Q.check_links(links)
    assert any("player id p1 is listed again" in p for p in problems)
    assert any("no note" in p for p in problems)
    assert any("source id S1 is already on row 1" in p for p in problems)
    assert not any("source id S4" in p for p in problems), "a 'Second record for ...' note is the one allowed shared source id"
    assert Q.check_links(links[:1] + links[4:]) == []


def test_known_identity_conflicts_carry_names_teams_dates_and_the_csv_links(tmp_path):
    data = tmp_path / "data"
    write_csv(data, ["p1,S1,picked by hand", "p2,S1,Second record for Alpha Player"])
    write_docs(data, [
        {"player_id": "p1", "player": "Alpha Player", "team": "Team A", "date": "2026-01-01", "source_player_id": "S1"},
        {"player_id": "p1", "player": "Alpha Player", "team": "Team A", "date": "2026-02-01", "source_player_id": "S2"},
        {"player_id": "p1", "player": "Alpha Player", "team": "Team A", "date": "2026-03-01", "source_player_id": "S3"},
        {"player_id": "p2", "player": "Alpha Player", "team": "Team B", "date": "2026-04-01", "source_player_id": "S3"},
    ])
    (data / "profiles").mkdir()
    (data / "profiles" / "profiles.csv").write_text("source_id,role,bat,bowl,checked\nS1,BAT,RHB,RM,2026-08-01\n", encoding="utf-8")
    dc = {"mixed_ids": {"p1": ["S1", "S2"]}, "split_players": {"S3": ["p1", "p2"]}}
    q = build([], data, data_check=dc, priced={"p1"})
    mixed = next(c for c in q["identity_conflicts"] if c["kind"] == "mixed_ids")
    split = next(c for c in q["identity_conflicts"] if c["kind"] == "split_player")
    assert mixed["priced"] and split["priced"]
    assert "S1, S2" in mixed["reason"] and "4e59" not in mixed["reason"]
    s1 = next(c for c in mixed["candidates"] if c["source_id"] == "S1")
    assert s1["in_csv"]
    assert any("source profile: BAT RHB RM" in e for e in s1["evidence"])
    assert len(split["candidates"]) == 2
    assert any("Team A" in c["context"] and "2026-01-01..2026-03-01" in c["context"] for c in split["candidates"])
    assert split["csv_links"] == [] and "p1, p2" in split["reason"]
    assert q["counts"]["priced_identity_conflicts"] == 2 and q["counts"]["hand_link_problems"] == 0
    assert [c["kind"] for c in q["identity_conflicts"]] == ["mixed_ids", "split_player"]


def test_priced_book_names_get_base_candidate_evidence_and_a_reason(tmp_path):
    base = {
        "b1": {"name": "Kusal Perera", "g": Counter({"male": 12}), "n": 30, "last": "2026-11-20",
               "teams": Counter({"sri lanka": 20, "some team": 10}), "nat": Counter({"sri lanka": 20})},
        "b2": {"name": "Kusal Mendis", "g": Counter({"male": 12}), "n": 12, "last": "2026-11-20",
               "teams": Counter({"sri lanka": 12}), "nat": Counter({"sri lanka": 12})},
    }
    ctx = [{"match": "Sri Lanka vs Australia", "competition": "T20", "start": "2026-12-18T04:30:00Z"}]
    items = Q.unmatched_items({"Kusal Perera": ctx, "Nobody Known": ctx}, base)
    by = {i["name"]: i for i in items}
    k = by["Kusal Perera"]
    assert k["recommended"] == "b1" and k["reason"]
    (cand,) = k["candidates"]
    assert (cand["player_id"], cand["name_fit"], cand["recommended"]) == ("b1", "exact", True)
    assert any("played for sri lanka" in e for e in cand["evidence"])
    assert any("30 Base matches" in e for e in cand["evidence"])
    assert "Kusal Perera,<player_id>" in k["accept"] and "value_bets/mappings/players.csv" in k["accept"]
    n = by["Nobody Known"]
    assert n["candidates"] == [] and n["reason"] == "no Base player fits the name"
    assert all(i["reason"] for i in items)


def fx(a="Eagles", b="Tuskers", start="2026-11-01T07:30Z", source="books", fmt="", gender="male"):
    return {"a": a, "b": b, "start": start, "status": "Upcoming", "source": source, "fmt": fmt, "gender": gender,
            "result": ""}


def test_fixture_conflicts_use_the_guard_side_rules_and_never_change_a_row():
    rows = [
        fx("Dolphins", "Rocks", "2026-11-01T23:30Z", "src", "T20"),
        fx("Dolphins", "Boland", "2026-11-02T01:00Z", "books", "T20"),
        fx("India U19", "United Arab Emirates U19", "2026-11-01T08:00Z", "src", "T20"),
        fx("India", "United Arab Emirates", "2026-11-01T08:30Z", "books", "T20"),
        fx("Eagles", "Tuskers", "2026-11-01T07:30Z", "src", "T20"),
        fx("Eagles", "Tuskers", "2026-11-01T21:00Z", "src", "T20"),   # 13.5 h apart: two matches, not a conflict
        fx("Eagles", "Tuskers", "2026-11-01T08:00Z", "src", "T20", "female"),
    ]
    before = json.dumps(rows, sort_keys=True)
    out = Q.fixture_conflicts(rows)
    kinds = [c["kind"] for c in out]
    assert sorted(kinds) == ["books_row_is_scheduled_match", "same_pair_within_12h"]
    assert json.dumps(rows, sort_keys=True) == before, "the queue never rewrites fixtures"
    pair = next(c for c in out if c["kind"] == "same_pair_within_12h")
    assert pair["gap_hours"] == 1.5 and pair["first"]["source"] == "src" and pair["second"]["source"] == "books"
    assert any("same side-key pair" in e for e in pair["evidence"])
    assert "no automatic change" in pair["accept"]
    alias = next(c for c in out if c["kind"] == "books_row_is_scheduled_match")
    assert alias["second"]["a"] == "India U19" and "find_scheduled" in alias["evidence"][0]
    assert len(G.check_duplicate_fixtures(rows).problems) == len(out), "the guard check f and the queue agree on the cases"


def test_the_cli_writes_json_and_summary_and_never_touches_the_authority(tmp_path):
    data = tmp_path / "data"
    write_csv(data, ["p1,S1,checked"])
    (data / "state").mkdir()
    (data / "state" / "data_check.json").write_text(json.dumps({"mixed_ids": {"p1": ["S1", "S2"]}, "split_players": {}}))
    review = tmp_path / "review.json"
    review.write_text(json.dumps([{"pid": "p4", "name": "V Suryavanshi", "books": [], "why": "no source player has this name",
                                   "suggest": [["S4", "vaibhav sooryavanshi"]]}]))
    fixtures = tmp_path / "fixtures.json"
    fixtures.write_text(json.dumps([fx("Dolphins", "Rocks", "2026-11-01T23:30Z", "src", "T20"),
                                    fx("Dolphins", "Boland", "2026-11-02T01:00Z", "books", "T20")]))
    before = (data / "mappings" / "player_identity.csv").read_text()
    out, summary = tmp_path / "out" / "queue.json", tmp_path / "summary.md"
    rc = Q.main(["--data", str(data), "--vb", str(tmp_path / "no-value-bets"), "--review", str(review),
                 "--fixtures", str(fixtures), "--out", str(out), "--summary", str(summary)])
    assert rc == 0
    q = json.loads(out.read_text())
    assert q["counts"]["priced_players_no_source_link"] == 1 and q["counts"]["fixture_conflicts"] == 1
    assert q["inputs"]["review"] and q["inputs"]["fixtures"] and not q["inputs"]["value_bets"]
    assert (data / "mappings" / "player_identity.csv").read_text() == before
    assert not (data / "identity.json").exists()
    assert not (data / "mappings" / "player_identity.csv").with_name("player_identity_queue.csv").exists()
    md = summary.read_text()
    assert "Identity review queue" in md and "Priced players with no source link" in md
    assert "player_identity.csv" in md and "V Suryavanshi" in md

    # --check is the gate for the hand-checked file: a link without a note or a duplicate exits 1
    bad = tmp_path / "bad"
    write_csv(bad, ["p1,S1,", "p1,S2,checked again"])
    assert Q.main(["--data", str(bad), "--vb", str(tmp_path / "no-value-bets"), "--check"]) == 1


def test_a_missing_review_file_says_not_checked_not_zero(tmp_path):
    q = Q.build_queue(None, tmp_path, matched_names={}, priced=set())
    assert not q["inputs"]["review"] and not q["inputs"]["data_check"] and not q["inputs"]["fixtures"]
    md = Q.to_markdown(q)
    assert "was not supplied, so this section was not checked" in md
    assert "no priced player is waiting" not in md
    out = tmp_path / "missing-review.json"
    assert Q.main(["--data", str(tmp_path), "--vb", str(tmp_path / "no-value-bets"), "--out", str(out)]) == 0
    assert json.loads(out.read_text())["inputs"]["review"] is False


def unlinked(data, rows):
    (data / "provisional_unmatched.csv").write_text(
        "date,match_id,team,player,reason,candidates\n" + "".join(f"2026-11-01,doc,{team},{player},{reason},{cands}\n" for team, player, reason, cands in rows), encoding="utf-8")


def official(name, team, n=5):
    return {"name": name, "g": Counter({"male": n}), "n": n, "last": "2026-10-01", "teams": Counter({team: n}), "nat": Counter()}


def test_an_unlinked_scraped_name_shows_every_candidate_with_evidence_and_links_none(tmp_path):
    data = tmp_path / "data"
    write_docs(data, [
        # no id: two on the side fit "Abhi Reddy", and the source's number R1 is linked elsewhere under this very name
        {"player": "Abhi Reddy", "team": "Hyderabad", "date": "2026-11-01", "source_player_id": "R1"},
        {"player_id": "p2", "player": "A Ved Reddy", "team": "Hyderabad", "date": "2026-11-01", "source_player_id": "R2"},  # in the same match: someone else
        {"player": "K Singh", "team": "Nowhere", "date": "2026-11-01"},
    ])
    (data / "provisional" / "other.json").write_text(json.dumps({"match_id": "other", "players": [
        {"player_id": "p3", "player": "Abhi Reddy", "team": "India U19", "date": "2026-10-01", "source_player_id": "R1"}]}), encoding="utf-8")
    unlinked(data, [("Hyderabad", "Abhi Reddy", "ambiguous", "A Prateek Reddy=p1;A Ved Reddy=p2"), ("Nowhere", "K Singh", "no_candidate", "")])
    base = {"p1": official("A Prateek Reddy", "hyderabad"), "p2": official("A Ved Reddy", "hyderabad")}
    before = (data / "provisional" / "doc.json").read_text()
    q = build(None, data, base=base, data_check={})
    reddy, singh = q["scraped"]
    assert (reddy["name"], reddy["team"], reddy["status"], reddy["rows"]) == ("Abhi Reddy", "Hyderabad", "ambiguous", 1)
    by_id = {c["player_id"]: c for c in reddy["candidates"]}
    assert set(by_id) == {"p1", "p2", "p3"} and [c["player_id"] for c in reddy["candidates"] if not c["against"]] == ["p1", "p3"]
    assert any("player number R1" in e for e in by_id["p3"]["evidence"])
    assert any("5 official matches" in e for e in by_id["p1"]["evidence"]) and any("roster" in e for e in by_id["p1"]["evidence"])
    assert any("already has a row in 1" in a for a in by_id["p2"]["against"]) and any("number R2, not R1" in a for a in by_id["p2"]["against"])
    assert [x["source_id"] for x in reddy["source_ids"]] == ["R1"] and "<player_id>,R1," in reddy["accept"] and "player_identity.csv" in reddy["accept"]
    assert (singh["status"], singh["candidates"]) == ("no_candidate", []) and "player_aliases.csv" in singh["accept"]  # no source number to key on
    c = q["counts"]
    assert (c["scraped_players_no_id"], c["scraped_rows_no_id"], c["scraped_ambiguous"], c["scraped_one_candidate"], c["scraped_no_candidate"]) == (2, 2, 1, 0, 1)
    assert c["without_reason"] == 0 and (data / "provisional" / "doc.json").read_text() == before and not (data / "mappings").exists()
    assert "2 names (2 rows): 1 could be more than one player" in Q.to_markdown(q)


def test_without_the_linkers_list_the_scraped_section_says_not_checked(tmp_path):
    q = build(None, tmp_path, base={}, data_check={})
    assert q["scraped"] == [] and not q["inputs"]["unlinked_rows"]
    assert "provisional_unmatched.csv was not found" in Q.to_markdown(q)
