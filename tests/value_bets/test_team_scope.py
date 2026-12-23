"""Team aliases never infer identity from a different league, age or gender."""
import datetime as dt

from cricket_site.sides import alike, find_scheduled, match_gender, scoped_sides
from value_bets import archive, pipeline
from value_bets.booklines import map_to_schedule
from value_bets.names import TeamResolver, norm_team
from value_bets.pipeline import resolve_events


def test_women_and_age_markers_keep_the_roster_partition():
    teams = TeamResolver({"male": {"South Zone": 500, "India": 200},
                          "female": {"South Zone": 3, "South Zone Women": 2, "India U23 Women": 7}})
    assert norm_team("India Under-23s (Wom)") == ("india u23", "female")
    assert teams.resolve("South Zone (Wom)", "male") is None
    assert teams.resolve("South Zone (Wom)", "female") == "South Zone Women"
    assert teams.resolve("South Zone", "female") == "South Zone Women"
    assert teams.resolve("India Under-23s Women", "female") == "India U23 Women"
    assert teams.resolve("India U19", "male") is None
    assert teams.resolve("India A", "male") is None
    assert not alike("India", "India U19")
    assert not alike("India U23", "India U19")
    assert not alike("South Africa", "South Africa A")
    assert match_gender("South Zone", "North East Zone", "Senior Women's Inter-Zonal T20", "male") == "female"


def test_tournament_aliases_do_not_leak_across_competitions():
    assert scoped_sides("Otago", "Central", "The Ford Trophy 2026", "male") == ("Otago", "Central Stags")
    assert scoped_sides("Otago", "Central", "The Ford Trophy 2026", "female") == ("Otago", "Central")
    assert scoped_sides("Other", "Central", "The Ford Trophy 2026", "male") == ("Other", "Central")
    assert scoped_sides("Dhaka", "Barishal", "Bangladesh Premier League", "male") == ("Dhaka", "Barishal")
    assert scoped_sides("Dhaka", "Barishal", "National Cricket League Bangladesh 4-Day", "male") == ("Dhaka Division", "Barishal")
    assert scoped_sides("Roma Gladiatori CC", "Napoli Knights", "Italia T10 League 2026", "male")[0] == "Rome Gladiators"
    assert scoped_sides("Sialkot Region", "Karachi Whites", "Quaid-e-Azam Trophy Silver 2026", "male") == (
        "Sialkot Region Whites", "Karachi Region Whites")
    assert not alike("Sialkot Region Blue", "Sialkot Region Whites")
    assert not alike("Sydney", "Sydney Sixers")
    assert not alike("Sydney Thunder", "Sydney Sixers")
    assert not alike("Chattogram Division", "Chattogram Royals")
    assert alike("Capitals Dhaka", "Dhaka Capitals")
    assert TeamResolver({"male": {"Central Stags": 100}}).resolve("Central") is None
    assert TeamResolver({"male": {"Sydney Sixers": 100}}).resolve("Sydney") is None


def test_shared_franchise_labels_use_only_the_requested_history_partition():
    teams = TeamResolver({"male": {"Northern Districts": 100, "Mpumalanga": 40, "Queensland": 100},
                          "female": {"Northern Districts": 80, "Mpumalanga": 14, "Queensland": 40}})
    assert teams.resolve("Northern Brave (Wom)", "female") == "Northern Districts"
    assert teams.resolve("Mpumalanga Rhinos (Wom)", "female") == "Mpumalanga"
    assert teams.resolve("Mpumalanga Rhinos (Wom)", "male") is None


def test_hallyburton_auckland_hearts_use_the_womens_district_history_only():
    team = TeamResolver({"male": {"Auckland Aces": 99, "Northern Districts": 100},
                         "female": {"Auckland": 55, "Northern Districts": 40}})
    r = {"team_a": "Northern Districts", "team_b": "Auckland Hearts (Wom)", "source": "test",
         "event_id": "1", "competition": "Hallyburton Johnstone Shield 2026", "gender_hint": "male",
         "start_utc": "2026-11-27T21:30:00Z"}
    resolve_events([r], None, team)
    assert (r["gender"], r["canon_a"], r["canon_b"]) == ("female", "Northern Districts", "Auckland")
    assert scoped_sides("Northern Brave", "Auckland Hearts", "One Day Competition, Women", "female") == (
        "Northern Districts Women", "Auckland Hearts Women")
    assert scoped_sides("Northern Brave", "Auckland Aces", "Plunket Shield", "male") == (
        "Northern Brave", "Auckland Aces")


def test_schedule_and_pipeline_share_scoped_evidence_without_mutating_source_names():
    fixture = {"team_a": "Otago Volts", "team_b": "Central Stags", "gender": "male", "format": "ODI",
               "series": "The Ford Trophy 2026", "start_utc": "2026-10-31T21:30:00Z"}
    t = dt.datetime.fromisoformat("2026-10-31T21:30:00+00:00").timestamp()
    candidates = [(fixture, fixture["team_a"], fixture["team_b"], t, False)]
    assert find_scheduled("Otago", "Central", t, False, candidates) is None
    assert find_scheduled("Otago", "Central", t, False, candidates, fixture["series"]) == fixture
    book = {"events": [{"match": "Otago vs Central", "competition": fixture["series"], "start_utc": fixture["start_utc"]}]}
    assert map_to_schedule([book], [fixture])
    assert book["events"][0]["match"] == "Otago Volts vs Central Stags"
    r = {"team_a": "South Zone (Wom)", "team_b": "North East Zone", "source": "test", "event_id": "1",
         "competition": "Senior Women's Inter-Zonal T20", "gender_hint": "male", "start_utc": fixture["start_utc"]}
    team = TeamResolver({"male": {"South Zone": 500, "North East Zone": 500},
                         "female": {"South Zone Women": 3, "North East Zone Women": 2}})
    resolve_events([r], None, team)
    assert (r["canon_a"], r["canon_b"], r["gender"], r["team_a"]) == (
        "South Zone Women", "North East Zone Women", "female", "South Zone (Wom)")


def test_archive_never_appends_women_to_a_same_date_mens_path(tmp_path):
    start = "2026-11-24T07:00:00Z"
    now = dt.datetime(2026, 11, 23, 20, tzinfo=dt.timezone.utc)
    match = "South Zone vs North East Zone"
    base = {"match": match, "start_utc": start, "markets": [], "sources": [], "n": 0}
    male = {**base, "competition": "Men's Inter-Zonal"}
    female = {**base, "competition": "Women's Inter-Zonal"}
    grouped = archive.group({"events": [male, female]})
    assert [g["gender"] for g in grouped] == ["male", "female"]
    written, skipped = archive.update(tmp_path, {"events": [male, female]}, now)
    assert len(set(written)) == 2 and not skipped
    assert archive.update(tmp_path, {"events": [male, female]}, now)[0] == []
    assert len(list(tmp_path.glob("*/*.json"))) == 2


def test_verified_fixture_aliases_require_the_original_date_and_opponent():
    assert scoped_sides("Peshawar Region", "Lahore Region Whites", None, "male", "2026-11-15T05:00:00Z") == (
        "Peshawar Region Blue", "Lahore Region Whites")
    assert scoped_sides("Peshawar Region", "Lahore Region Whites", None, "male", "2026-11-16T05:00:00Z")[0] == "Peshawar Region"
    assert scoped_sides("Peshawar Region", "Lahore Region Blues", None, "male", "2026-11-15T05:00:00Z")[0] == "Peshawar Region"
    assert scoped_sides("Zimbabwe A", "Republic of Ireland A", None, "male", "2026-11-18T07:30:00Z") == (
        "Zimbabwe A", "Ireland A")
    assert scoped_sides("Zimbabwe", "Republic of Ireland A", None, "male", "2026-11-18T07:30:00Z")[1] == "Republic of Ireland A"


def test_super_smash_nicknames_resolve_to_base_sides_and_t20():
    tres = TeamResolver({"male": {"Central Stags": 40, "Northern Districts": 68, "Northern Brave": 11},
                               "female": {"Central Districts": 38, "Northern Districts": 38}})
    assert tres.resolve("Central Districts Stags") == "Central Stags"
    assert tres.resolve("Northern Districts Knights") == "Northern Districts"
    assert tres.resolve("Central Hinds (Women)", "female") == "Central Districts"
    assert scoped_sides("Central", "Wellington", "Super Smash", "male") == ("Central Stags", "Wellington")
    assert pipeline.detect_fmt(["Super Smash. Women", "match winner"], False, None, None) == ("T20", "name")
