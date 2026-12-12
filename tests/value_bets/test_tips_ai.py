from value_bets import tips_ai
from value_bets.tips_poll import _payload

AI = {"market": "team_total_runs", "subject": "Strikers", "side": "over", "line": "154.5", "overs": 0, "innings": 1, "stat": "none"}


def test_validate_accepts_only_values_present_in_the_post():
    text = "Strikers 1st innings total Over 154.5 backed"
    pick = tips_ai.validate(text, AI)
    assert (pick["kind"], pick["team"], pick["market"], pick["side"], pick["line"], pick["inn"], pick["via"]) == (
        "fancy", "Strikers", "team_total_runs", "over", 154.5, 1, "ai")
    assert tips_ai.validate(text, {**AI, "line": "155.5"}) is None       # number not in the post
    assert tips_ai.validate(text, {**AI, "subject": "Hurricanes"}) is None  # name not in the post
    assert tips_ai.validate("Strikers total 154.5 not", AI) is None       # side contradicts wording
    assert tips_ai.validate(text, {**AI, "market": "none"}) is None
    assert tips_ai.validate(text, {**AI, "line": "54.5"}) is None         # substring of 154.5 is not a match


def test_session_and_player_and_match_total():
    s = tips_ai.validate("HH 6 overs 48 Yes", {**AI, "market": "session_runs", "subject": "HH", "line": "48", "overs": 6, "innings": 0})
    assert (s["market"], s["line"], s["side"]) == ("overs_6", 47.5, "over")
    assert tips_ai.validate("HH 6 overs 48 Yes", {**AI, "market": "session_runs", "subject": "HH", "line": "48", "overs": 10}) is None
    p = tips_ai.validate("Siraj wickets 2.5 under", {**AI, "market": "player_stat", "subject": "Siraj", "side": "under", "line": "2.5", "stat": "wickets"})
    assert (p["kind"], p["player_name"], p["stat"]) == ("prop", "Siraj", "wickets")
    m = tips_ai.validate("NZ v IND total match boundaries 63 yes", {**AI, "market": "match_total_boundaries", "subject": "", "line": "63"})
    assert (m["market"], m["team"], m["line"]) == ("match_total_boundaries", "", 62.5)


def test_disabled_without_flag_and_poller_uses_validated_recovery(monkeypatch):
    text = "Strikers 1st innings total 154.5 Yes"
    assert tips_ai.recover_pick(text) is None
    monkeypatch.setenv("TIPS_AI_RECOVER", "1")
    monkeypatch.setattr(tips_ai, "audit_config", lambda: ("https://example.invalid", "t"))
    monkeypatch.setattr(tips_ai, "_call", lambda *a: AI)
    monkeypatch.setattr(tips_ai, "_STATE", {"calls": 0, "neurons": 0.0})
    row = _payload({"tipster_key": "x"}, source="telegram", ext_id="tg:x:1", text=text, posted_at="2026-11-29T10:00:00Z")
    assert row and row["pick"]["via"] == "ai" and row["pick"]["line"] == 154.5
    monkeypatch.setattr(tips_ai, "_STATE", {"calls": 99, "neurons": 0.0})
    assert _payload({"tipster_key": "x"}, source="telegram", ext_id="tg:x:2", text=text, posted_at="2026-11-29T10:00:00Z") is None


def test_exchange_yes_no_become_half_point_lines():
    yes = tips_ai.validate("Strikers 1st innings total 200 Yes", {**AI, "line": "200"})
    assert (yes["side"], yes["line"]) == ("over", 199.5)
    no = tips_ai.validate("Strikers 1st innings total 200 No", {**AI, "line": "200", "side": "under"})
    assert (no["side"], no["line"]) == ("under", 199.5)
    plain = tips_ai.validate("Strikers 1st innings total Over 200", {**AI, "line": "200"})
    assert plain["line"] == 200.0


def test_a_session_line_read_as_a_whole_innings_total_is_a_session_or_nothing():
    text = "AUS VS ENG\n\n6 OVER AUS 60 RUNS YES KARO"
    pick = tips_ai.validate(text, {**AI, "subject": "AUS", "line": "60", "overs": 0, "innings": 0})
    assert (pick["market"], pick["team"], pick["line"], pick["side"]) == ("overs_6", "AUS", 59.5, "over")  # was team_total_runs over 60: graded on the final total
    assert tips_ai.validate("6 Over 44 YES HALF STAKE", {**AI, "subject": "6 Over", "line": "44", "overs": 0, "innings": 0}) is None  # the "team" is the session itself
    assert tips_ai.validate("AUS 6 over fours 9 yes", {**AI, "market": "team_total_fours", "subject": "AUS", "line": "9", "overs": 0, "innings": 0}) is None

def test_fallback_retains_the_youth_side_and_exact_fixture():
    from value_bets.tips_ai import validate

    text = "NZ U19 8 Over Runs\n43 Yes\n#NZU19vAUSU19"
    ai = {"market": "session_runs", "subject": "NZ U19", "side": "over", "line": "43", "overs": 8}
    assert validate(text, {**ai, "subject": "NZ"}) is None
    pick = validate(text, ai)
    assert pick is not None
    assert (pick["team"], pick["line"], pick["odds"], pick["match_a"], pick["match_b"]) == ("NZ U19", 42.5, 2.0, "NZU19", "AUSU19")
