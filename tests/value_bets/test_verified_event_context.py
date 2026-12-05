"""A dated source exception must not turn a country's other matches into the same fixture."""
import datetime as dt
import json
from pathlib import Path

from cricket_site.sides import verified_event_context
from value_bets import archive
from value_bets.names import PlayerResolver, TeamResolver
from value_bets.pipeline import canon_team_name, resolve_events, resolve_priced_player


def test_the_two_pakistan_bangladesh_matches_keep_distinct_scope(tmp_path):
    wrong_label = "Pakistan vs Bangladesh"
    women_time, youth_time = "2026-11-12T08:45:00Z", "2026-11-12T05:00:00Z"
    bare = dict(team_a="Pakistan", team_b="Bangladesh", source="test", match=wrong_label)
    raw_events = [
        dict(bare, event_id="women", start_utc=women_time, competition=" / / "),
        dict(bare, event_id="youth", start_utc=youth_time, competition="U19 Asia Cup"),
    ]
    resolver = TeamResolver({
        "female": {"Pakistan": 20, "Bangladesh": 20},
        "male": {"Pakistan": 20, "Bangladesh": 20, "Pakistan U19": 10, "Bangladesh U19": 10},
    })
    clusters, unmatched = resolve_events(raw_events, None, resolver)
    assert not unmatched
    assert [r["gender"] for r in raw_events] == ["female", "male"]
    assert [r["canon_a"] for r in raw_events] == ["Pakistan", "Pakistan U19"]
    for r in raw_events:
        cluster = clusters[r["event_key"]]
        assert canon_team_name("Bangladesh", cluster, resolver) == r["canon_b"]
        assert r["match"] == wrong_label
    assert verified_event_context("Pakistan", "Bangladesh", "U19 Asia Cup", women_time) is None
    assert verified_event_context("Pakistan", "Bangladesh", "", "2026-11-13T08:45:00Z") is None
    catalogue = [
        {"match": wrong_label, "start_utc": women_time, "competition": " / / ", "name": "Women player market"},
        {"match": wrong_label, "start_utc": youth_time, "competition": "U19 Asia Cup", "name": "Youth player market"},
    ]
    now = dt.datetime(2026, 11, 11, tzinfo=dt.timezone.utc)
    written, bad = archive.update(tmp_path, {"catalogue": catalogue}, now)
    assert not bad
    assert sorted(written) == ["2026-11-12-pakistan-u19-v-bangladesh-u19", "2026-11-12-pakistan-women-v-bangladesh-women"]


def test_a_replay_preserves_reviewed_archive_evidence(tmp_path):
    fixture = "2026-11-12-pakistan-women-v-bangladesh-women"
    p = tmp_path / "2026-11" / f"{fixture}.json"
    p.parent.mkdir()
    evidence = {"from_fixture": "u19", "catalogue": [{"name": "earlier odds", "over": 1.7}]}
    p.write_text(json.dumps({
        "id": fixture, "match": "Pakistan Women vs Bangladesh Women", "start_utc": "2026-11-12T09:15:00Z",
        "fixture_repair_evidence": evidence,
    }))
    archive.update(tmp_path, {"catalogue": [{
        "match": "Pakistan vs Bangladesh", "start_utc": "2026-11-12T08:45:00Z", "name": "new odds",
    }]}, dt.datetime(2026, 11, 11, tzinfo=dt.timezone.utc))
    rows = json.loads(p.read_text())
    assert rows["fixture_repair_evidence"] == evidence
    assert rows["catalogue"][0]["name"] == "new odds"


def test_repaired_archives_do_not_publish_the_womens_batch_under_u19():
    root = Path(__file__).resolve().parents[2] / "value_bets" / "archive" / "2026-11"
    male, female = [
        json.loads((root / f"2026-11-12-pakistan-{t}-v-bangladesh-{t}.json").read_text())
        for t in ("u19", "women")
    ]
    assert len(male["catalogue"]) == 226
    assert all(r["start_utc"] != "2026-11-12T08:45:00Z" for r in male["catalogue"])
    assert len(female["fixture_repair_evidence"]["catalogue"]) == 3
    assert not {r["pid"] for r in male["results"]} & {r["pid"] for r in female["lines"]}


def test_official_age_group_fixture_does_not_fall_back_to_senior_rosters():
    event = {
        "team_a":"Saurashtra U23", "team_b":"Hyderabad U23", "source":"test", "event_id":"u23",
        "start_utc":"2026-12-05T03:00:00Z", "competition":"India. State A Trophy U23",
    }
    resolver = TeamResolver({"male": {"Saurashtra":100, "Hyderabad":100}})
    clusters, unmatched = resolve_events([event], None, resolver)
    assert not unmatched
    assert event["canon_a"] == "Saurashtra U23"
    assert canon_team_name("Hyderabad", clusters[event["event_key"]], resolver) == "Hyderabad U23"
    assert verified_event_context("Saurashtra U23", "Hyderabad U23", "Senior women's competition", event["start_utc"]) is None


def test_zimbabwe_pro50_alias_requires_both_checked_sides_start_and_mens_competition():
    start = "2026-11-15T07:00:00Z"
    assert verified_event_context("Mountaineers", "Eagles", " / / ", start) == (
        "Mountaineers", "Mashonaland Eagles", "Pro50 Championship 2026")
    assert verified_event_context("Mountaineers", "Eagles", " / / ", "2026-11-15T08:00:00Z") is None
    assert verified_event_context("Mountaineers", "Eagles", "Logan Cup", start) is None
    assert verified_event_context("Mountaineers", "Eagles", None, start, "female") is None


def test_verified_bcci_womens_domestic_event_is_not_joined_to_senior_men():
    start = "2026-11-16T03:00:00Z"
    assert verified_event_context("Karnataka", "Vidarbha", " / / ", start) == (
        "Karnataka Women", "Vidarbha Women", "Senior Women's T20 Trophy Elite")
    assert verified_event_context("Karnataka", "Vidarbha", "Syed Mushtaq Ali Trophy", start) is None
    assert verified_event_context("Karnataka", "Vidarbha", " / / ", "2026-11-16T04:00:00Z") is None


def test_exact_reserve_and_regional_competitions_do_not_cross_contexts():
    assert verified_event_context("Zimbabwe XI", "Ireland A", "", "2026-11-05T07:30:00Z") == (
        "Zimbabwe A", "Ireland A", "Ireland Wolves in Zimbabwe First Class 2026")
    assert verified_event_context("Zimbabwe", "Ireland", "", "2026-11-05T07:30:00Z") is None
    assert verified_event_context("Limpopo", "KwaZulu-Natal Inland", "South Africa. List-A Shield", "2026-11-22T08:00:00Z") == (
        "Limpopo Impalas", "Tuskers", "CSA Provincial One-Day Challenge Division Two")
    assert verified_event_context("Limpopo", "Matabeleland Tuskers", "", "2026-11-22T08:00:00Z") is None


def test_dolphins_womens_event_not_mens_day_four():
    assert verified_event_context("Western Province", "Hollywoodbets Dolphins", "", "2026-11-22T08:00:00Z") == (
        "Western Province Women", "Dolphins Women", "CSA Women’s Pro20 T20")
    assert verified_event_context("Dolphins", "Western Province", "South Africa. 1st Class Series", "2026-11-22T06:30:00Z") is None
    assert verified_event_context("Dolphins", "Western Province", "", "2026-11-22T08:00:00Z") is None


def test_repaired_womens_archive_metadata_and_raw_quotes_are_separate():
    root = Path(__file__).resolve().parents[2] / "value_bets" / "archive" / "2026-11"
    male = json.loads((root / "2026-11-19-dolphins-v-western-province.json").read_text())
    assert male["fixture"]["gender"] == "male"
    for date, fmt in ((21, "ODI"), (22, "T20")):
        women = json.loads((root / f"2026-11-{date}-western-province-v-dolphins.json").read_text())
        assert women["fixture"]["gender"] == "female"
        assert women["fixture"]["fmt"] == fmt
        assert any(r.get("player") == "Alexandra Candler" and r.get("over") for r in women["catalogue"])
        assert not any("1st Class" in (r.get("competition") or "") for r in women["catalogue"])
    assert not any(r.get("player") == "Alexandra Candler" for r in male["catalogue"])


def test_lahore_second_day_archive_requires_pair_time_and_competition():
    pair = ("Peshawar Blues", "Lahore Region Whites")
    start = "2026-11-16T09:30:00Z"
    comp = "Pakistan. Quaid e-Azam Trophy /  / "
    assert verified_event_context(*pair, comp, start) == (
        "Peshawar Region Blue", "Lahore Region Whites", "Quaid-e-Azam Trophy Gold")
    assert verified_event_context(*pair, comp, "2026-11-17T09:30:00Z") is None
    assert verified_event_context(*pair, comp, start, "female") is None
    assert verified_event_context(*pair, "Quaid e-Azam Trophy Silver", start) is None


def test_multan_third_day_relist_scopes_verified_players():
    start = "2026-11-28T04:30:00Z"
    competition = "Pakistan. Quaid e-Azam Trophy"
    pair = ("Multan Region", "Peshawar Blues")
    assert verified_event_context(*pair, competition, start) == (
        "Multan Region", "Peshawar Region Blue", "Quaid-e-Azam Trophy Gold")
    assert verified_event_context(*pair, competition, "2026-11-29T04:30:00Z") is None
    assert verified_event_context(*pair, competition, start, "female") is None
    assert verified_event_context(*pair, "Quaid-e-Azam Trophy Silver", start) is None
    resolver = PlayerResolver({})
    teams = ["Multan Region", "Peshawar Region Blue"]
    for name, pid in (("Sameer Minhas", "62fd0c5e"), ("Arafat Minhas", "f2e8b37c")):
        hit = resolve_priced_player(resolver, resolver, name, teams, gender="male",
                                    match_date=start[:10], fixture_teams=teams, scope_team=None)
        assert hit["player_id"] == pid
        assert hit["team"] == "Multan Region"
        assert resolve_priced_player(resolver, resolver, name, teams[1:], gender="male",
                                     match_date=start[:10], fixture_teams=teams, scope_team=teams[1]) is None


def test_stafford_initial_is_scoped_to_verified_wbbl_playoffs():
    resolver = PlayerResolver({})
    teams = ["Brisbane Heat Women", "Perth Scorchers Women"]
    def lookup(date, gender="female", scope=None):
        return resolve_priced_player(resolver, resolver, "A Stafford", [scope] if scope else teams,
                                     match_date=date, fixture_teams=teams, scope_team=scope, gender=gender)

    assert lookup("2026-12-03")["player_id"] == "034e7939"
    assert lookup("2026-12-03", scope=teams[1]) is None
    assert lookup("2026-12-03", gender="male") is None
    assert lookup("2026-11-29") is None


def test_england_lions_squad_alias_is_scoped_to_verified_reserve_fixtures():
    resolver = PlayerResolver({})
    teams = ["England A", "South Africa A"]
    def lookup(name, date, fixture=teams, scope=None):
        return resolve_priced_player(resolver, resolver, name, [scope] if scope else fixture,
                                     match_date=date, fixture_teams=fixture, scope_team=scope, gender="male")

    for date in ("2026-12-01", "2026-12-04"):
        assert lookup("Asa Tribe", date)["player_id"] == "86f84b37"
        assert lookup("Asa Mark Tribe", date)["team"] == "England A"
        assert lookup("Asa Tribe", date, scope="South Africa A") is None
        assert lookup("Asa Tribe", date, fixture=["England", "South Africa"]) is None
    assert lookup("Asa Tribe", "2026-12-06") is None
