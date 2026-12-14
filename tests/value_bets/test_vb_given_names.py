"""A book's written-out given name must be the history player's own, not just start with the same letter."""
import pytest

from value_bets import config
from value_bets.names import PlayerResolver


def resolver(*names, team="Side"):
    return PlayerResolver({team: [(n, f"id{i}", "2026-11-26", 20) for i, n in enumerate(names)]}, scoped_map={})


@pytest.fixture
def no_hand_links(monkeypatch, tmp_path):
    monkeypatch.setattr(config, "MAPPINGS", tmp_path)


@pytest.mark.parametrize("book, history", [
    ("Abhirath Reddy", "Aniketh Reddy"), ("Abhishek Desai", "Aarya Desai"), ("Avishka Fernando", "Asitha Fernando"),
    ("Rajveer Singh", "Rajandeep Singh"), ("Sahil Sharma", "Shivalik Sharma"), ("Aaradhya Yadav", "Avinash Yadav"),
    ("Al Amin Hossain Rony", "Afif Hossain"), ("Ashish Kumar Prasad", "Ashwani Kumar"),
])
def test_two_given_names_sharing_an_initial_are_two_people(no_hand_links, book, history):
    assert resolver(history).resolve(book, ["Side"]) is None


@pytest.mark.parametrize("book, history", [
    ("Shefali Verma", "Shafali Verma"), ("Hasan Nawaz", "Hassan Nawaz"), ("Atharwa Taide", "Atharva Taide"),
    ("Tom Balkin", "Thomas Balkin"), ("Md Naim", "Mohammad Naim"), ("Sam Curran", "Samuel Curran"),
    ("Morawakage Maheesh Theekshana", "Maheesh Theekshana"), ("Shai Hope", "SD Hope"),
])
def test_a_spelling_short_form_or_house_name_still_links(no_hand_links, book, history):
    assert resolver(history).resolve(book, ["Side"])["player_id"] == "id0"


def test_the_right_namesake_wins_over_the_one_sharing_an_initial(no_hand_links):
    both = resolver("Asitha Fernando", "Avishka Fernando")
    assert both.resolve("Avishka Fernando", ["Side"])["player_id"] == "id1"


@pytest.mark.parametrize("book, history, pid, team", [
    ("Anshy Rath", "Anshuman Rath", "552b228c", "Hong Kong"), ("Asadollah Vala", "Assad Vala", "72e60730", "Papua New Guinea"),
])
def test_hand_checked_spellings_link(book, history, pid, team):
    p = PlayerResolver({team: [(history, pid, "2026-11-26", 80)]}, scoped_map={})
    assert p.resolve(book, [team])["player_id"] == pid
