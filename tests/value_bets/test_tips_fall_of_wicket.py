"""Fall of wicket: where the score at a wicket comes from (the card's own rows, else the ball tape), with figures worked out by hand."""
from value_bets.tips_settle import _fancy_value, _fow_from_doc, _fow_from_rows, _scorecard


def tape(*balls):
    """Ball rows from (printed score, marked as a wicket) pairs."""
    return [{"seq": str(n), "score": score, "wicket": str(int(out)), "dismissal": "caught" if out else ""} for n, (score, out) in enumerate(balls, 1)]


# South Africa Women, 29 December 2026: the 4th wicket fell with the score on 94; on 97 a 5th was counted and taken back; the real 5th fell at 139.
TAKEN_BACK = [("5/1", True), ("41/2", True), ("47/3", True), ("94/4", True), ("97/5", False), ("97/4", False), ("139/5", True)]


def test_a_wicket_counted_and_taken_back_is_not_a_fall():
    assert _fow_from_rows(tape(*TAKEN_BACK)) == [5, 41, 47, 94, 139]


def test_the_count_is_followed_down_when_no_ball_is_marked():
    assert _fow_from_rows(tape(*[(score, False) for score, _ in TAKEN_BACK])) == [5, 41, 47, 94, 139]
    assert _fow_from_rows(tape(("5/1", False), ("97/2", False), ("97/1", False))) == [5]  # taken back and never counted again


def test_a_count_that_lags_the_wicket_ball_takes_the_marked_balls_score():
    assert _fow_from_rows(tape(("34/0", True), ("38/1", False))) == [34]


def test_a_score_taken_back_on_the_next_ball_is_not_the_score_at_the_wicket():
    # Pakistan U19, 9 December 2026: 162 printed with the 3rd wicket and 156 on the ball after; the scorecard has 156
    assert _fow_from_rows(tape(("45/1", True), ("89/2", True), ("162/3", True), ("156/3", False), ("159/4", True))) == [45, 89, 156, 159]


def test_a_retirement_marked_on_a_ball_is_no_fall():
    rows = tape(("12/1", True), ("20/1", True))
    rows[1]["dismissal"] = "retired hurt"
    assert _fow_from_rows(rows) == [12]
    ball = {"runs": {"total": 4}}
    doc = {"innings": [{"overs": [{"deliveries": [{**ball, "wickets": [{"kind": "retired hurt"}]}, ball, {**ball, "wickets": [{"kind": "bowled"}]}]}]}]}
    assert _fow_from_doc(doc) == [[12]]


def _ball(innings, n, runs, total, wickets, out=False):
    return {"innings": str(innings), "seq": str(n), "over": "0", "ball": str(n), "legal": "1", "bat_runs": str(runs), "extra_type": "", "extra_runs": "0",
            "total": str(runs), "wicket": str(int(out)), "dismissed": "x" if out else "", "dismissal": "bowled" if out else "", "score": f"{total}/{wickets}",
            "striker": "x", "non_striker": "y", "bowler": "z", "team_name": "North Stars" if innings == 1 else "South"}


# North Stars 10/1 off 6 balls (the wicket on ball 3 with the score on 5), South 8/0 off 6.
DELIVERIES = [_ball(1, 1, 1, 1, 0), _ball(1, 2, 4, 5, 0), _ball(1, 3, 0, 5, 1, out=True), _ball(1, 4, 0, 5, 1), _ball(1, 5, 4, 9, 1), _ball(1, 6, 1, 10, 1),
              _ball(2, 1, 4, 4, 0), _ball(2, 2, 4, 8, 0), _ball(2, 3, 0, 8, 0), _ball(2, 4, 0, 8, 0), _ball(2, 5, 0, 8, 0), _ball(2, 6, 0, 8, 0)]


def match(**north):
    return {"match_id": "m1", "date": "2026-12-29", "team_a": "North Stars", "team_b": "South", "match_type": "T20", "winner": "North Stars", "result": "win",
            "innings": [{"team": "North Stars", "runs": 10, "wickets": 1, "balls": 6, **north}, {"team": "South", "runs": 8, "wickets": 0, "balls": 6}]}


def first_wicket(score):
    return _fancy_value(score, "North Stars", "fow1", 0, 0, False)


def test_the_cards_falls_are_used_before_the_tape_and_the_stored_list_never():
    card = {"bat": ["x.0.1.0.0.3.4.1.z", "y.9.5.1.0"]}  # out on ball 3 with the score on 4; the stored list beside it holds the ball
    assert first_wicket(_scorecard(match(card=card, fow=[3]), DELIVERIES, None)) == (4, False)
    assert first_wicket(_scorecard(match(card=card, fow=[3]), [], None)) == (4, False)


def test_without_card_rows_the_tape_gives_the_fall_and_without_either_nothing_does():
    assert first_wicket(_scorecard(match(fow=[3]), DELIVERIES, None)) == (5, False)
    assert first_wicket(_scorecard(match(fow=[3]), [], None)) == (None, False)  # left ungraded, never read off the stored list
