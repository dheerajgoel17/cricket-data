"""A rain-cut chase keeps its length only when the opening powerplay shows it was set before the chase began."""
import synth

from cricket_site.parse import parse_match


def chase_length(overs, powerplay=None, odi=False):
    docs, _ = synth.make_dataset()
    doc = docs["t20_03"]
    if odi:
        doc["info"]["match_type"], doc["info"]["overs"] = "ODI", 50
    chase = doc["innings"][1]
    chase["target"] = {"runs": 100, "overs": overs}
    chase["powerplays"] = [{"from": 0.1, "to": powerplay, "type": "mandatory"}] if powerplay else []
    return parse_match("m", doc)["innings"][1]["tgo"]


def test_t20_cut_is_known_only_from_a_shortened_powerplay():
    assert chase_length(12, 3.6) == 12  # 24 balls against about 30% of 12 overs
    assert chase_length(12, 5.6) == 0  # the full six overs were bowled before the cut
    assert chase_length(8, 4.6) == 0  # longer than an 8-over chase allows
    assert chase_length(8, 2.2) == 8  # the ball-by-ball table: 14 balls
    assert chase_length(12) == 0  # no powerplay recorded: cannot tell
    assert chase_length(19, 5.6) == 0  # one over off cannot shorten the powerplay: cannot tell


def test_one_day_cut_rounds_the_powerplay_up_to_an_over():
    assert chase_length(42, 8.6, odi=True) == 42  # 20% of 42 is 8.4, played as 9
    assert chase_length(42, 9.6, odi=True) == 0
    assert chase_length(20, 3.6, odi=True) == 20


def test_an_uncut_chase_is_left_alone():
    assert chase_length(20, 5.6) == 20
    assert chase_length(20) == 20
