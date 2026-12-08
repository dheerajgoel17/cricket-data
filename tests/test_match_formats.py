import json

from cricket_data.crex_lookup import entry_family, second_string
from cricket_data.crex_sitemap import MatchEntry
from cricket_site.build import load_provisional


def _entry(slug):
    return MatchEntry(url=f"/cricket-live-score/{slug}", match_id=slug)


def test_slugs_that_spell_the_format_are_read():
    assert _entry("eng-a-vs-sa-a-3rd-one-day-england-a-tour-2026-match-updates-1").format_hint == "ODI"
    assert _entry("ind-a-vs-nz-a-1st-first-class-india-a-tour-2026-match-updates-2").format_hint == "FC"
    assert _entry("eng-a-vs-sa-a-1st-multi-day-england-a-tour-2026-match-updates-3").format_hint == "FC"
    assert entry_family(_entry("eng-a-vs-sa-a-1st-multi-day-england-a-tour-2026-match-updates-3")) == "multi"
    assert _entry("a-vs-b-1st-match-royal-london-one-day-cup-2026-match-updates-4").format_hint is None  # a competition's name, read by entry_family
    assert entry_family(_entry("a-vs-b-1st-match-royal-london-one-day-cup-2026-match-updates-4")) == "50"


def test_a_and_youth_sides_are_not_the_test_team():
    assert all(second_string(t) for t in ("India A", "India A Women", "England U19", "Pakistan Under-19 Women"))
    assert not any(second_string(t) for t in ("India", "India Women", "South Africa", "Sri Lanka Women"))


def test_ten_over_games_are_t10_and_90_ball_games_stay_out_of_t20(tmp_path):
    for mid, event in (("crex-a-vs-b-1st-t10-x-1", ""), ("crex-a-vs-b-1st-match-super-90-league-2", "Super 90 League"), ("crex-a-vs-b-1st-t20-x-3", "Cup")):
        d = {"match_id": mid, "date": f"2026-10-0{mid[-1]}", "match_type": "T20", "team_type": "club", "gender": "male", "event": event,
             "venue": "v", "team_a": "A", "team_b": "B", "winner": "A", "players": []}
        (tmp_path / "provisional").mkdir(exist_ok=True)
        (tmp_path / "provisional" / f"{mid}.json").write_text(json.dumps(d))
    out, _ = load_provisional(tmp_path, [])
    assert {m["id"][-1]: m["fmt"] for m in out} == {"1": 4, "3": 0}
