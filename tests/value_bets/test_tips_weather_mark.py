"""A rain-hit chase whose stored card lost its "(DLS Method)" must still grade its team and match lines."""
from test_tips_interrupted import card

from cricket_data.crex_lookup import parse_match_page
from cricket_data.models import MatchRecord
from cricket_data.provisional import write_provisional
from cricket_data.store import Store
from cricket_site.build import _dls_margin
from value_bets.tips_settle import _fancy_value, _match_total, _stands_whole, _team_match


def _page(headline):
    ld = ('<script id="sports-event-schema">{"@type":"SportsEvent","name":"HEADLINE, 1st T20","startDate":"2026-12-24T08:15:00Z",'
          '"competitor":[{"name":"Melbourne Renegades"},{"name":"Hobart Hurricanes"}]}</script>').replace("HEADLINE", headline)
    return parse_match_page(ld)


def test_the_page_keeps_the_weather_mark_and_the_margin_stays_plain():
    facts = _page("Melbourne Renegades won by 6 wickets (DLS method)")
    assert (facts.margin, facts.method) == ("6 wickets", "DLS")
    assert _page("Melbourne Renegades won by 6 wickets").method == ""


def test_the_stored_card_carries_the_mark_through_a_later_read(tmp_path):
    store = Store(tmp_path)
    rec = MatchRecord(match_id="crex-x", date="2026-12-24", result_margin="6 wickets", method="DLS")
    write_provisional(store, rec)
    path = write_provisional(store, MatchRecord(match_id="crex-x", date="2026-12-24", result_margin="6 wickets"))
    assert '"method": "DLS"' in path.read_text()
    assert _dls_margin({"result_margin": "6 wickets", "method": "DLS"})


def test_a_short_marked_chase_voids_totals_but_keeps_a_fallen_wicket():
    # 153 in 20 overs, then 134/4 in 14.3: the chase is under 80% of 20 overs
    cut = card((120, 153, 8), (87, 134, 4), overs=0, dls=1, winner="Gulf Giants")
    assert _match_total(cut, "runs", 332.5) == (None, True)
    side = cut["innings"][0]["team"]
    cut["innings"][0]["fow"] = [10, 20, 60, 90, 130, 140, 145, 150]
    assert _fancy_value(cut, side, "fow5", 0, 0, False) == (130, False)
    assert _fancy_value(cut, side, "fow9", 0, 0, False) == (None, True)


def test_a_league_name_after_a_code_is_ignored():
    sides = ("Melbourne Renegades", "Hobart Hurricanes")
    assert _team_match("HH BBL", sides, False, prefix=True) == "Hobart Hurricanes"


def test_rain_hit_rules_full_innings_and_whole_match_80_percent():
    # 153 in a full 20, then 134/4 in 14.3: 207 of 240 balls (86%)
    cut = card((120, 153, 8), (87, 134, 4), overs=0, dls=1, winner="Gulf Giants")
    first, second = (i["team"] for i in cut["innings"])
    assert _fancy_value(cut, first, "runs", 0, 0, False) == (153, False)
    assert _fancy_value(cut, second, "runs", 0, 0, False) == (None, True)
    tip = {"tipster_key": "edgegod", "text": "Total Match Runs o332.5"}
    assert _match_total(cut, "runs", 332.5, stands=_stands_whole(tip, cut, "runs")) == (287, False)
    assert not _stands_whole({**tip, "text": "Match runs 332 Yes"}, cut, "runs")
    assert _stands_whole({"tipster_key": "tc_edge", "text": "332 Yes"}, cut, "runs")
    short = card((120, 153, 8), (60, 90, 4), overs=0, dls=1, winner="Gulf Giants")  # 75%
    assert not _stands_whole(tip, short, "runs")
