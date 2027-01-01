"""A withdrawal or a corrected line within a minute of a pick (owner rules, 1 January 2027). The posts are made up."""
import pytest

from value_bets import tips_followups, tips_poll, tips_tg_public

PICK = "Virat Kohli Over 24.5 runs @ 1.85"


def post(n, text, second=0, reply_to=None):
    return {"id": str(n), "text": text, "posted_at": f"2026-11-30T10:00:{second:02d}Z" if second < 60 else f"2026-11-30T10:01:{second - 60:02d}Z",
            "reply_to": reply_to}


@pytest.mark.parametrize("words", ["Ignore this", "Please ignore", "Cancel this bet", "Void this", "Don't play this", "Wrong post sorry"])
def test_a_withdrawal_within_a_minute_takes_the_pick_back(words):
    found = tips_followups.follow_ups([post(1, PICK), post(2, words, 40)])
    assert found == {"1": {"by": "2", "withdrawn": True}}
    assert tips_followups.apply([{"pick": {"line": 24.5}}], found["1"]) == []


def test_after_a_minute_or_in_other_words_it_changes_nothing():
    assert tips_followups.follow_ups([post(1, PICK), post(2, "Ignore this", 69)]) == {}
    for words in ("Ignore the noise, we go again", "Cancel your plans and watch", "Void if rain", "Don't play big on this one"):
        assert tips_followups.follow_ups([post(1, PICK), post(2, words, 20)]) == {}, words


def test_only_the_post_it_answers_or_follows():
    posts = [post(1, PICK), post(2, "Steve Smith Over 30.5 runs", 10), post(3, "Ignore this", 30)]
    assert list(tips_followups.follow_ups(posts)) == ["2"]
    assert list(tips_followups.follow_ups([*posts[:2], post(3, "Ignore this", 30, reply_to="1")])) == ["1"]


def row(line, side="over", text="Virat Kohli runs"):
    return {"id": "tg:x:1", "text": text, "pick": {"side": side, "line": line, "kind": "prop"}}


def test_a_corrected_line_replaces_the_line():
    change = tips_followups.follow_ups([post(1, PICK), post(2, "Take it 18.5", 30)])["1"]
    (got,) = tips_followups.apply([row(24.5, text=PICK)], change)
    assert got["pick"]["line"] == 18.5 and got["text"].endswith("Take it 18.5")
    # "45 Yes" is stored as over 44.5, so "Take it 48" is over 47.5
    whole = tips_followups.follow_ups([post(1, "45 Yes"), post(2, "Sorry, take it 48", 30)])["1"]
    assert tips_followups.apply([row(44.5, text="Stars 45 Yes")], whole)[0]["pick"]["line"] == 47.5
    # the other side, or two picks: it cannot say which line it means
    other = tips_followups.follow_ups([post(1, PICK), post(2, "Take it 18.5 under", 30)])["1"]
    assert tips_followups.apply([row(24.5)], other)[0]["pick"]["line"] == 24.5
    assert [r["pick"]["line"] for r in tips_followups.apply([row(24.5), row(30.5)], change)] == [24.5, 30.5]


def collect(monkeypatch, posts):
    monkeypatch.setattr(tips_tg_public, "fetch_public_channel", lambda channel, **kwargs: posts)
    rows, state = tips_poll.collect([{"tipster_key": "example", "tg_channel": "example"}], {}, avatars=False, telegram_only=True)
    return [(r["id"], r["pick"]["line"]) for r in rows if r.get("pick")], state["tg"]["example"]


def test_the_poll_leaves_a_withdrawn_pick_out(monkeypatch):
    assert collect(monkeypatch, [post(1, PICK), post(2, "Ignore this", 40)]) == ([], 2)
    assert collect(monkeypatch, [post(1, PICK), post(2, "Ignore this", 69)]) == ([("tg:example:1", 24.5)], 2)


def test_the_poll_sends_the_corrected_line_once(monkeypatch):
    assert collect(monkeypatch, [post(1, PICK), post(2, "Take it 18.5", 30)]) == ([("tg:example:1", 18.5)], 2)
