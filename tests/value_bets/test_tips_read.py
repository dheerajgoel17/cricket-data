import io
import json
from pathlib import Path

from value_bets import tips_read
from value_bets.tips_read import rules_intent

GOLDEN = json.loads((Path(__file__).parent / "golden_tips.json").read_text(encoding="utf-8"))
CASES = [(s["name"], c) for s in GOLDEN["scenarios"] for c in s["posts"]]


class _Body(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def _reply(payload):
    return _Body(json.dumps({"choices": [{"message": {"content": json.dumps(payload)}}]}).encode())


_CHATTER = {"intent": "chatter", "closes": None, "side": "", "plays": [], "note": ""}
_READER = {"name": "deploy", "endpoint": "https://d.invalid/v1", "token": "t", "model": "m"}


def _entry(*plays, **more):
    return {"intent": "entry", "closes": None, "side": "", "plays": list(plays), "note": "", **more}


def _play(**fields):
    return {"market": "team_total_runs", "subject": "", "stat": "", "side_word": "", "line_text": "", "price_text": "", "action": "back", "number": "", "quote": "", **fields}


def _vet_setup(monkeypatch, *readings):
    """The reader on, answering with these readings in turn (the last one for every later call). Returns the failed checks each call was given."""
    monkeypatch.setenv("TIPS_AI_READ", "1")
    monkeypatch.delenv("TIPS_AI_PLAYS", raising=False)
    monkeypatch.delenv("TIPS_GATE", raising=False)
    monkeypatch.setattr(tips_read, "readers", lambda: [_READER])
    monkeypatch.setattr(tips_read, "web_search", lambda query: [])
    tips_read._STATE.update({"history": {}, "entries": {}, "held": [], "unverified": 0, "plays_used": 0, "plays_differ": [], "seeded": set(), "restated": [],
                             "untracked": [], "overruled": [], "renamed": [], "second_pass": 0})
    asked, left = [], list(readings)

    def read(*args, **kwargs):
        asked.append(kwargs.get("check", ""))
        return left.pop(0) if len(left) > 1 else left[0]

    monkeypatch.setattr(tips_read, "read", read)
    return asked


_REBUILT = lambda picks: [{"id": "tg:c:9", "pick": p} for p in picks]  # noqa: E731
_TEXT_ONLY = lambda why: [{"id": "tg:c:9", "pick": {"intent": "tip", "untracked": why}}]  # noqa: E731


def test_the_rules_read_every_golden_post_as_recorded():
    for name, c in CASES:
        assert rules_intent(c["text"]) == c["rules"], (name, c["id"])


def test_a_model_reply_never_carries_an_unknown_field_or_entry_into_a_row():
    reply = {"intent": "exit", "closes": "made-up", "odds": 9.9, "note": "x"}
    assert tips_read._clean(reply, {"p3"}) == {"intent": "exit", "closes": None, "side": "", "plays": [], "note": "x"}
    assert tips_read._clean([{"intent": "exit", "closes": "p3"}], {"p3"})["closes"] == "p3"
    assert tips_read._clean({"intent": "buy"}, set()) is None
    many = tips_read._clean(_entry(*[_play(subject="X", extra="y")] * 20, ticket="parlay", price="1.65", stake="2U", search="who are X"), set())
    assert len(many["plays"]) == 12 and "extra" not in many["plays"][0]
    assert (many["ticket"], many["price"], many["stake"], many["search"]) == ("parlay", "1.65", "2U", "who are X")


def test_only_the_deepseek_reader_exists(monkeypatch):
    for k in ("DEPLOY_API_KEY", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN"):
        monkeypatch.delenv(k, raising=False)
    assert tips_read.readers() == []
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "acct")
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "t")
    assert tips_read.readers() == []  # the free second reader is gone
    monkeypatch.setenv("DEPLOY_API_KEY", "d")
    assert [(r["name"], r["model"]) for r in tips_read.readers()] == [("deploy", tips_read.DEPLOY_MODEL)]
    monkeypatch.setenv("TIPS_AI_READ", "1")
    assert tips_read.enabled()


def _reader_call(monkeypatch, tmp_path, behaviour):
    monkeypatch.setattr(tips_read, "BREAKER_FILE", tmp_path / "breaker.json")
    monkeypatch.setattr(tips_read, "GAPS", {"deploy": 0})
    monkeypatch.setattr(tips_read.time, "sleep", lambda s: None)
    tips_read._STATE.update({"calls": 0, "errors": 0, "spent": 0.0, "skipped": 0, "tripped": [], "last": {}, "eval": False})
    calls = []

    def fake(req, timeout=0):
        calls.append(req.full_url)
        return behaviour(req)

    monkeypatch.setattr(tips_read.urllib.request, "urlopen", fake)
    return calls


def test_the_first_call_is_quick_and_a_second_look_reasons(monkeypatch, tmp_path):
    bodies = []
    _reader_call(monkeypatch, tmp_path, lambda req: bodies.append(json.loads(req.data)) or _reply(_CHATTER))
    photo = {"inline_data": {"mime_type": "image/jpeg", "data": "QUJD"}}
    fixtures = [{"a": "India Women", "b": "Sri Lanka Women", "gender": "female", "type": "T20", "start": "2026-12-26T13:30:00Z"}, {"a": "India", "b": "Sri Lanka"}]
    tips_read._ask(_READER, "post", [], [], photo, fixtures, posted_at="2026-12-26T14:35:00Z")
    tips_read._ask(_READER, "post", [], [], None, check="CHECK THESE: the price")
    quick, reasoned = bodies
    assert (quick["reasoning_effort"], quick["max_completion_tokens"], quick["response_format"]) == ("none", 2500, {"type": "json_object"})
    content = quick["messages"][1]["content"]
    assert content[1]["image_url"]["url"] == "data:image/jpeg;base64,QUJD"
    assert "M1: India Women v Sri Lanka Women (women, T20, 2026-12-26T13:30:00Z)\nM2: India v Sri Lanka" in content[0]["text"]
    assert "POSTED: 2026-12-26T14:35:00Z" in content[0]["text"]
    assert (reasoned["reasoning_effort"], reasoned["max_completion_tokens"]) == ("high", 6000)
    assert "CHECK THESE: the price" in reasoned["messages"][1]["content"]


def test_read_uses_telegram_image_bytes_and_ocr_text(monkeypatch):
    monkeypatch.setattr(tips_read, "readers", lambda: [_READER])
    tips_read._STATE.update({"history": {}, "entries": {}})
    seen = {}
    monkeypatch.setattr(tips_read, "_ask", lambda reader, text, history, entries, photo, fixtures=None, img="", thread="", hint="": seen.update(photo=photo, img=img) or _CHATTER)
    photo = {"inline_data": {"mime_type": "image/png", "data": "QUJD"}}
    assert tips_read.read("Back this", "t", photo_data=photo, img="Over 243.5 1.90") == _CHATTER
    assert seen == {"photo": photo, "img": "Over 243.5 1.90"}
    monkeypatch.setattr(tips_read, "_ask", lambda *a, **k: None)
    assert tips_read.read("Back this", "t") is None  # the reader cannot be reached


def test_a_provider_that_says_limit_reached_is_rested_not_retried_on_every_post(monkeypatch, tmp_path):
    def refuse(req):
        raise tips_read.urllib.error.HTTPError(req.full_url, 429, "limit", {}, None)

    calls = _reader_call(monkeypatch, tmp_path, refuse)
    assert tips_read._ask(_READER, "post", [], [], None) is None
    assert len(calls) == 1 and tips_read._STATE["tripped"] == ["deploy"]  # one call, no retry waits
    assert tips_read._ask(_READER, "post 2", [], [], None) is None
    assert len(calls) == 1 and tips_read._STATE["skipped"] == 1  # rested: not asked again
    assert tips_read._breaker_open("deploy")


def test_a_busy_moment_gets_one_retry(monkeypatch, tmp_path):
    state = {"n": 0}

    def flaky(req):
        state["n"] += 1
        if state["n"] == 1:
            raise tips_read.urllib.error.HTTPError(req.full_url, 503, "busy", {}, None)
        return _reply(_CHATTER)

    calls = _reader_call(monkeypatch, tmp_path, flaky)
    got = tips_read._ask(_READER, "Some batting", [], [], None)
    assert got and got["intent"] == "chatter" and len(calls) == 2 and not tips_read._STATE["tripped"]


def test_past_the_time_budget_the_reader_is_skipped_and_the_rules_decide(monkeypatch, tmp_path):
    calls = _reader_call(monkeypatch, tmp_path, lambda req: (_ for _ in ()).throw(AssertionError("must not be called")))
    tips_read._STATE["spent"] = tips_read.BUDGET_SECONDS + 1
    assert tips_read._ask(_READER, "post", [], [], None) is None and calls == []


def test_vet_is_off_without_the_flag(monkeypatch):
    monkeypatch.delenv("TIPS_AI_READ", raising=False)
    rows = [{"id": "x"}]
    assert tips_read.vet(rows, "EXITED AT 1.37 SA A", "t", "x") is rows


# -- plays: only words and numbers the post holds ------------------------------------------------------------------------------

RAHUL = "Bangladesh Over 233.5 @ Evens 🏏\n\nAlso Hridoy To Score Over 27.5 @ 1.90\n\n#SAvAUS"
RAHUL_PLAYS = [
    _play(subject="Bangladesh", side_word="Over", line_text="233.5", price_text="Evens", quote="Bangladesh Over 233.5 @ Evens"),
    _play(market="player_stat", subject="Hridoy", stat="runs", side_word="Over", line_text="27.5", price_text="1.90", quote="Hridoy To Score Over 27.5 @ 1.90"),
]


def test_plays_become_picks_only_with_words_and_numbers_from_the_post():
    team, player = (tips_read.play_pick(p, RAHUL) for p in RAHUL_PLAYS)
    assert (team["kind"], team["market"], team["team"], team["side"], team["line"], team["odds"]) == ("fancy", "team_total_runs", "Bangladesh", "over", 233.5, 2.0)
    assert (player["kind"], player["player_name"], player["stat"], player["line"], player["odds"]) == ("prop", "Hridoy", "runs", 27.5, 1.9)
    assert team["line_text"] == "Bangladesh Over 233.5 @ Evens" and player["line_text"] == "Hridoy To Score Over 27.5 @ 1.90"
    invented = [{**RAHUL_PLAYS[0], "line_text": "240.5"}, {**RAHUL_PLAYS[0], "subject": "India"}, {**RAHUL_PLAYS[0], "market": "made_up"},
                {**RAHUL_PLAYS[1], "stat": "sneezes"}, {**RAHUL_PLAYS[0], "side_word": "under"}]
    assert [tips_read.play_pick(p, RAHUL) for p in invented] == [None] * 5   # a line, a name, a market, a stat, a side that the post does not contain
    assert tips_read.play_pick({**RAHUL_PLAYS[0], "price_text": "3.50"}, RAHUL)["odds"] == 1.85  # a price not in the post is ignored, never invented
    exchange = tips_read.play_pick(_play(subject="BANGLAMONG", side_word="YES", line_text="208"), "BANGLAMONG 208 YES\nHALF STAKE MORE")
    assert (exchange["side"], exchange["line"], exchange["odds"], exchange["units"]) == ("over", 207.5, 2.0, 0.5)
    fow = tips_read.play_pick(_play(market="fall_of_wicket", subject="Adelaide", side_word="Over", line_text="119.5", price_text="1.90", number="4"),
                              "Adelaide Fall Of 1st 4 Wickets Over 119.5 @ 1.90")
    assert fow["market"] == "fow_4" and fow["line"] == 119.5


def test_a_line_text_that_also_names_the_overs_uses_the_line_number():
    pick = tips_read.play_pick(_play(subject="Delhi", side_word="yes", line_text="20 Over Runs 218", quote="Delhi 20 Over Runs 218 Yes"), "Delhi 20 Over Runs 218 Yes #SMAT")
    assert (pick["kind"], pick["market"], pick["team"], pick["side"], pick["line"]) == ("fancy", "team_total_runs", "Delhi", "over", 217.5)
    pick = tips_read.play_pick(_play(subject="Bangladesh", side_word="over", line_text="Over 233.5", price_text="Evens"), "Bangladesh Over 233.5 @ Evens 🏏")
    assert (pick["market"], pick["side"], pick["line"]) == ("team_total_runs", "over", 233.5)


def test_a_session_play_keeps_the_bat_first_condition_from_the_post():
    text = "MIE 10 Over Runs\n\n78 Not 🔻\n\n#ILT20\n\nValid only if MI E Bats First"
    play = _play(market="session_runs", subject="MIE", side_word="Not", line_text="78", number="10")
    pick = tips_read.play_pick(play, text)
    assert (pick["market"], pick["side"], pick["line"]) == ("overs_10_bf", "under", 77.5)
    assert tips_read.play_pick(play, text.replace("Valid only if MI E Bats First", ""))["market"] == "overs_10"


def test_a_pair_where_one_is_void_after_the_toss_is_bat_first_in_any_wording():
    text = "IND v SL\nIndia 219 yes\nSrilanka 179 yes\nOnly the side batting first counts"
    play = _play(subject="India", side_word="yes", line_text="219", toss="bats_first")
    pick = tips_read.play_pick(play, text)
    assert (pick["market"], pick["line"], pick["odds"]) == ("team_total_runs_bf", 218.5, 2.0)
    assert tips_read.play_pick(play, "India 219 yes")["market"] == "team_total_runs"  # the model alone cannot add the condition
    assert tips_read.play_pick(_play(subject="IND W", side_word="Not", line_text="282"), "IND W 282 Not\nValid only if IND W Bats First")["market"] == "team_total_runs_bf"


def test_a_converted_exchange_line_is_read_as_the_post_wrote_it():
    text = "MIE 10 Over Runs\n\n78 Not\n\nValid only if MI E Bats First"
    play = _play(market="session_runs", subject="MIE", side_word="under", line_text="77.5", number="10")
    pick = tips_read.play_pick(play, text)
    assert (pick["market"], pick["side"], pick["line"], pick["odds"]) == ("overs_10_bf", "under", 77.5, 2.0)
    assert tips_read.play_pick({**play, "side_word": "over"}, text) is None  # the other side of the post's word
    assert tips_read.play_pick({**play, "line_text": "66.5"}, text) is None  # a number the post does not hold


def test_a_performance_line_is_points_even_when_the_model_says_runs():
    play = _play(market="player_stat", subject="Holder", stat="runs", side_word="yes", line_text="30", quote="Holder player performance 30 yes")
    pick = tips_read.play_pick(play, "Holder player performance 30 yes")
    assert pick["stat"] == "points" and pick["line"] == 29.5
    assert tips_read.play_pick(play, "Holder runs 30 yes")["stat"] == "runs"  # a plain runs line stays runs
    ppp = tips_read.play_pick(_play(market="player_stat", subject="M Kapp", stat="runs", side_word="over", line_text="100.5", quote="M Kapp over 100.5 PPP"), "M Kapp over 100.5 PPP")
    assert ppp["stat"] == "points" and "PPP" in tips_read.PROMPT


def test_a_play_accepts_plural_unders_and_the_split_unit():
    text = "AUS women 340.5 UNDERS @ 1.87 Take it in sportsbook. Can't see them getting near this total #AUSWvsSLW"
    play = _play(subject="AUS women", side_word="unders", line_text="340.5", price_text="1.87", quote="AUS women 340.5 UNDERS @ 1.87")
    pick = tips_read.play_pick(play, text)
    assert (pick["market"], pick["team"], pick["side"], pick["line"], pick["units"]) == ("team_total_runs", "AUS women", "under", 340.5, 1.0)
    assert tips_read.play_pick({**play, "side_word": "under"}, text)["line"] == 340.5
    text2 = "AUS W Total Fours\n\n36 Yes\n\nAUS W 50 Over Runs\n\n336 Not\n\n5 Units evenly for both"
    play2 = _play(subject="AUS W", side_word="not", line_text="336", stake="5 Units")
    assert tips_read.play_pick(play2, text2)["units"] == 2.5


def test_a_whole_match_line_takes_its_fixture_from_the_post():
    post = "🇦🇺 Australia vs England | 2 PM\n\nHighest Partnership Balls in the Match 47 Not 1.25 Unit / 12,500\n\n•Bet available at: http://zircon247.com (Exchange)"
    play = _play(market="match_total_pship_balls", side_word="Not", line_text="47")
    pick = tips_read.play_pick(play, post)
    assert (pick["market"], pick["side"], pick["line"], pick["units"], pick["odds"], pick["match_a"], pick["match_b"]) == ("match_total_pship_balls", "under", 46.5, 1.25, 2.0, "Australia", "England")
    assert tips_read.play_pick({**play, "line_text": "50"}, post) is None


def test_a_slip_or_match_number_is_never_a_stake():
    caption = "Karnataka to win"
    assert tips_read._stake("bet 204815.", caption + "\nBet 204815. J&K", caption) == 1.0  # the number in the picture is not money
    assert tips_read._stake("", caption + "\nBet 204815. J&K", caption) == 1.0
    assert tips_read._stake("2U", "India 219 yes .. 2U", "India 219 yes .. 2U") == 2.0
    assert tips_read._stake("small", "Karnataka win small stake", "Karnataka win small stake") == 0.5  # "small" alone says less than the post
    assert tips_read._stake("9U", "Karnataka win", "Karnataka win") == 1.0  # words the post does not hold
    assert tips_read._stake("0.4 or 0.3 unit", "Hope on 0.4 or 0.3 unit", "Hope on 0.4 or 0.3 unit") == 0.4  # a range: its first figure


# -- the match the reader chose --------------------------------------------------------------------------------------------------

INDIA = [{"a": "India Women", "b": "Sri Lanka Women", "gender": "female", "type": "T20"}, {"a": "India", "b": "Sri Lanka", "gender": "male", "type": "T20"}]


def test_a_womens_match_is_taken_only_when_the_post_says_women():
    play = _play(subject="India", side_word="yes", line_text="219", match="M1", team="India Women")
    pick = tips_read.play_pick(play, "India 219 yes .. 2U", INDIA)
    assert (pick["team"], pick["match_a"], pick["match_b"]) == ("India", "India", "Sri Lanka")  # the men play the same two sides
    pick = tips_read.play_pick(play, "India 219 yes .. 2U #INDWvSLW", INDIA)
    assert (pick["match_a"], pick["match_b"]) == ("India Women", "Sri Lanka Women")
    assert tips_read.play_pick(play, "India 219 yes", INDIA[:1])["match_a"] == "India Women"  # only the women play: it is their match


def test_a_nickname_takes_the_schedules_name_and_a_wrong_side_is_refused():
    fixtures = [{"a": "South Africa", "b": "Bangladesh"}]
    pick = tips_read.play_pick(_play(subject="TIGERS", side_word="YES", line_text="208", match="M1", team="Bangladesh"), "TIGERS 208 YES", fixtures)
    assert (pick["team"], pick["match_a"], pick["match_b"]) == ("Bangladesh", "South Africa", "Bangladesh")
    assert tips_read.play_pick(_play(subject="Bangladesh", side_word="YES", line_text="208", match="M1", team="South Africa"), "Bangladesh 208 YES", fixtures) is None
    player = tips_read.play_pick(_play(market="player_stat", subject="Hridoy", stat="runs", side_word="over", line_text="27.5", match="M1"), "Hridoy over 27.5", fixtures)
    assert "match_a" not in player  # a player's match is found from who played
    assert "match_a" not in tips_read.play_pick(_play(subject="TIGERS", side_word="YES", line_text="208", match="M9"), "TIGERS 208 YES", fixtures)


# -- a parlay is one bet ---------------------------------------------------------------------------------------------------------

PARLAY = "Parlay time 🔥\n\nKarnataka win\nJharkhand win\nPuducherry win\n\n2 Units"
SLIP = "Bet 204815. Karnataka @ 1.20 Jharkhand @ 1.10 Puducherry @ 1.25 Total odds 1.65"
LEGS = [_play(market="match_winner", subject=team, price_text=price) for team, price in (("Karnataka", "1.20"), ("Jharkhand", "1.10"), ("Puducherry", "1.25"))]


def test_a_parlay_is_one_bet_with_its_legs_price_and_stake():
    picks, failures = tips_read.plays_of(_entry(*LEGS, ticket="parlay", price="1.65", stake="2 Units"), f"{PARLAY}\n{SLIP}", caption=PARLAY)
    assert failures == [] and len(picks) == 1
    ticket = picks[0]
    assert (ticket["kind"], ticket["odds"], ticket["units"], ticket["action"]) == ("parlay", 1.65, 2.0, "back")
    assert [(leg["team"], leg["odds"], leg["market"]) for leg in ticket["legs"]] == [("Karnataka", 1.2, "match_winner"), ("Jharkhand", 1.1, "match_winner"), ("Puducherry", 1.25, "match_winner")]
    unpriced, _ = tips_read.plays_of(_entry(*LEGS, ticket="parlay", stake="2 Units"), f"{PARLAY}\n{SLIP}", caption=PARLAY)
    assert unpriced[0]["odds"] == 1.65  # 1.20 x 1.10 x 1.25


def test_a_parlay_is_never_split_or_sent_with_a_leg_missing():
    checked = f"{PARLAY}\n{SLIP}"
    no_price = [{**leg, "price_text": ""} for leg in LEGS]
    assert tips_read.plays_of(_entry(*no_price, ticket="parlay"), PARLAY, caption=PARLAY) == ([], ["the combined price of the parlay is not stated"])
    bad = [*LEGS[:2], {**LEGS[2], "subject": "Mumbai"}]
    picks, failures = tips_read.plays_of(_entry(*bad, ticket="parlay", price="1.65"), checked, caption=PARLAY)
    assert picks == [] and "Mumbai" in failures[0]
    picks, _ = tips_read.plays_of(_entry(LEGS[0], ticket="parlay", price="1.65"), checked, caption=PARLAY)
    assert picks == []  # one leg of a parlay is not a bet of its own
    picks, _ = tips_read.plays_of(_entry(*LEGS, price="1.65"), checked, caption=PARLAY)
    assert [p["kind"] for p in picks] == ["parlay"]  # the heading says parlay even if the model does not


def test_result_posts_never_return_plays():
    play = _play(market="fall_of_wicket", subject="Adelaide", side_word="Over", line_text="119.5", price_text="1.90", number="4")
    post = "Adelaide Fall Of 1st 4 Wickets Over 119.5 @ 1.90"
    assert len(tips_read.plays_of(_entry(play), post)[0]) == 1
    assert tips_read.plays_of(_entry(play), "Winner From Adelaide 😍✅🏆\n#WBBL\n" + post) == ([], [])
    assert tips_read.plays_of(_entry(play), "Void\n" + post) == ([], [])


# -- read once, check, read again ------------------------------------------------------------------------------------------------


def test_a_reading_that_holds_up_is_asked_once(monkeypatch):
    post = "ADKR 6 Over Runs\n46 Yes"
    play = _play(market="session_runs", subject="ADKR", side_word="Yes", line_text="46", number="6", quote="46 Yes")
    asked = _vet_setup(monkeypatch, _entry(play))
    parser = [{"id": "tg:c:9", "text": post, "pick": {"intent": "tip", "kind": "fancy", "team": "ADKR", "market": "overs_6", "side": "over", "line": 45.5}}]
    rows = tips_read.vet(parser, post, "tc", "tg:c:9", rebuild=_REBUILT, untracked=_TEXT_ONLY)
    assert asked == [""] and [r["pick"]["line"] for r in rows] == [45.5] and tips_read.usage()["second_pass"] == 0


def test_a_failed_check_is_put_back_to_the_reader_with_news_headlines(monkeypatch):
    post = "TIGERS 208 YES"
    lost = _entry(_play(subject="TIGERS", side_word="YES", line_text="208"), search="")
    found = _entry(_play(subject="TIGERS", side_word="YES", line_text="208", match="M1", team="Bangladesh"))
    asked = _vet_setup(monkeypatch, lost, found)
    searched = []
    monkeypatch.setattr(tips_read, "web_search", lambda query: searched.append(query) or ["Tigers name their side for the Test"])
    rows = tips_read.vet([], post, "t", "tg:c:9", fixtures=[{"a": "South Africa", "b": "Bangladesh"}], rebuild=_REBUILT, untracked=_TEXT_ONLY)
    assert len(asked) == 2 and "Not placed on a listed match: TIGERS" in asked[1] and "Tigers name their side" in asked[1]
    assert searched == ["TIGERS cricket"]
    assert [(r["pick"]["team"], r["pick"]["match_b"]) for r in rows] == [("Bangladesh", "Bangladesh")]


def test_the_parser_reading_a_different_bet_is_put_back_and_the_readers_play_is_used(monkeypatch):
    post = "ADKR 6 Over Runs\n46 Yes"
    play = _play(market="session_runs", subject="ADKR", side_word="Yes", line_text="46", number="6", quote="46 Yes")
    asked = _vet_setup(monkeypatch, _entry(play))
    parser = [{"id": "tg:c:9", "text": post, "pick": {"intent": "tip", "kind": "fancy", "team": "ADKR", "market": "overs_6", "side": "under", "line": 45.5}}]
    rows = tips_read.vet(parser, post, "tc", "tg:c:9", rebuild=_REBUILT, untracked=_TEXT_ONLY)
    assert [r["pick"]["side"] for r in rows] == ["over"] and "pattern rules also read: overs_6 ADKR under 45.5" in asked[1]
    assert tips_read.usage()["plays_used"] == 1


def test_a_number_only_in_the_picture_is_checked_against_a_separate_transcription(monkeypatch):
    post = "Adelaide over 👇"
    reading = _entry(_play(subject="Adelaide", side_word="over", line_text="243.5"))
    asked = _vet_setup(monkeypatch, reading)
    monkeypatch.setattr(tips_read, "transcribe", lambda photo: "Adelaide total over 243.5 1.90")
    photo = {"inline_data": {"mime_type": "image/png", "data": "QUJD"}}
    rows = tips_read.vet([], post, "t", "tg:c:9", rebuild=_REBUILT, untracked=_TEXT_ONLY, photo_data=photo)
    assert [r["pick"]["line"] for r in rows] == [243.5] and "TRANSCRIBED ON ITS OWN:\nAdelaide total over 243.5" in asked[1]
    _vet_setup(monkeypatch, reading)
    monkeypatch.setattr(tips_read, "transcribe", lambda photo: "Adelaide total over 234.5")  # the picture does not say what the reading says
    out = tips_read.vet([], post, "t", "tg:c:9", rebuild=_REBUILT, untracked=_TEXT_ONLY, photo_data=photo)
    assert out == _TEXT_ONLY("a bet the reader could not check against the post")  # shown as text, never a number the picture does not hold


def test_the_transcription_is_asked_without_the_earlier_answer(monkeypatch, tmp_path):
    bodies = []
    _reader_call(monkeypatch, tmp_path, lambda req: bodies.append(json.loads(req.data)) or _reply({"text": "Total  odds\n1.68"}))
    monkeypatch.setattr(tips_read, "readers", lambda: [_READER])
    assert tips_read.transcribe({"inline_data": {"mime_type": "image/png", "data": "QUJD"}}) == "Total odds 1.68"
    system, user = bodies[0]["messages"]
    assert system["content"] == tips_read._TRANSCRIBE and user["content"][0] == {"type": "text", "text": "Transcribe this picture."}


def test_nothing_is_held_when_the_reader_cannot_be_reached(monkeypatch):
    _vet_setup(monkeypatch, None)
    parser = [{"id": "tg:c:9", "pick": {"intent": "tip", "kind": "fancy", "team": "ADKR", "market": "overs_6", "side": "over", "line": 45.5}}]
    assert tips_read.vet(parser, "ADKR 6 Over Runs\n46 Yes", "tc", "tg:c:9", rebuild=_REBUILT, untracked=_TEXT_ONLY) == parser
    assert tips_read.usage()["held"] == [] and tips_read.usage()["unverified"] == 1
    assert tips_read.vet([], PARLAY, "tc", "tg:c:9", rebuild=_REBUILT, untracked=_TEXT_ONLY) == _TEXT_ONLY("no reader answered")
    assert tips_read.vet([], "Some batting", "tc", "tg:c:9", rebuild=_REBUILT, untracked=_TEXT_ONLY) == []


def test_a_parlay_the_reader_cannot_leg_out_is_kept_as_text(monkeypatch):
    _vet_setup(monkeypatch, _entry(ticket="parlay"))
    out = tips_read.vet([], PARLAY, "t", "tg:c:9", rebuild=_REBUILT, untracked=_TEXT_ONLY)
    assert out == _TEXT_ONLY("a parlay the reader could not put into legs")


def test_a_parser_parlay_the_reader_calls_chatter_is_shown_as_text_not_lost(monkeypatch):
    _vet_setup(monkeypatch, _CHATTER)
    ticket = [{"id": "tg:c:9", "pick": {"intent": "tip", "kind": "parlay", "legs": [{}, {}]}}]
    out = tips_read.vet(ticket, "Parlay\n\nA to win\nB to win", "t", "tg:c:9", rebuild=_REBUILT, untracked=_TEXT_ONLY)
    assert out == _TEXT_ONLY("not a new bet: chatter")


def test_a_bet_the_reader_still_calls_chatter_after_a_second_look_is_not_tracked(monkeypatch):
    post = "ADKR 6 Over Runs\n46 Yes"
    asked = _vet_setup(monkeypatch, {**_CHATTER, "note": "a plan, not a bet"})
    parser = [{"id": "tg:c:9", "pick": {"intent": "tip", "kind": "fancy", "team": "ADKR", "market": "overs_6", "side": "over", "line": 45.5}}]
    out = tips_read.vet(parser, post, "tc", "tg:c:9", rebuild=_REBUILT, untracked=_TEXT_ONLY)
    assert len(asked) == 2 and "pattern rules read this post as entry; you read it as chatter" in asked[1]
    assert out == _TEXT_ONLY("not a new bet: a plan, not a bet") and tips_read.usage()["overruled"] == [{"id": "tg:c:9", "read": "chatter"}]
    assert tips_read.vet(parser, post, "tc", "tg:c:9", rebuild=None, untracked=_TEXT_ONLY) == parser  # a market only the rules read stays
    exit_rows = [{"id": "tg:c:10"}]
    assert tips_read.vet(exit_rows, "EXITED AT 1.37 SA A", "tc", "tg:c:10", rebuild=_REBUILT, untracked=_TEXT_ONLY) == exit_rows


def test_web_search_reads_headlines_only_from_the_configured_feed(monkeypatch):
    monkeypatch.delenv("NEWS_RSS_SEARCH_URL", raising=False)
    assert tips_read.web_search("tigers") == []
    monkeypatch.setenv("NEWS_RSS_SEARCH_URL", "https://news.invalid/rss?q={q}&hl={hl}")
    seen = []
    feed = b"<rss><channel><item><title>Tigers  squad\n named</title></item><item><title>Second</title></item></channel></rss>"
    monkeypatch.setattr(tips_read.urllib.request, "urlopen", lambda req, timeout=0: seen.append(req.full_url) or _Body(feed))
    assert tips_read.web_search("tigers squad") == ["Tigers squad named", "Second"]
    assert seen == ["https://news.invalid/rss?q=tigers%20squad&hl=en-IN"]
    monkeypatch.setattr(tips_read.urllib.request, "urlopen", lambda req, timeout=0: _Body(b"not xml"))
    assert tips_read.web_search("tigers") == []


# -- what vet does with the rows --------------------------------------------------------------------------------------------------


def test_an_accepted_exit_removes_its_entry_from_the_open_list(monkeypatch):
    _vet_setup(monkeypatch, {"intent": "exit", "closes": "x:1", "note": "", "plays": []})
    tips_read._STATE["entries"] = {"t": [{"id": "x:1", "team": "A", "action": "lay"}, {"id": "x:2", "team": "B", "action": "back"}]}
    rows = [{"id": "tg:c:9"}]
    assert tips_read.vet(rows, "EXITED AT 1.37 SA A", "t", "tg:c:9", parent_id="x:1") == rows
    assert [e["id"] for e in tips_read._STATE["entries"]["t"]] == ["x:2"]


def test_a_nickname_the_rules_read_becomes_the_fixtures_own_side(monkeypatch):
    fixtures = [{"a": "South Africa", "b": "Bangladesh"}]

    def row(team):
        return [{"id": "x:1", "pick": {"kind": "fancy", "team": team, "side": "over", "line": 207.5, "action": "back", "intent": "tip"}}]

    _vet_setup(monkeypatch, _entry(side="Bangladesh"))
    out = tips_read.vet(row("TIGERS"), "TIGERS 208 YES\nHALF STAKE MORE", "t", "x:1", fixtures=fixtures)
    assert out[0]["pick"]["team"] == "Bangladesh" and tips_read.usage()["renamed"][0]["wrote"] == "TIGERS"
    assert tips_read._clean(_entry(side="Pakistan"), set(), {"South Africa", "Bangladesh"})["side"] == ""  # a side that is not listed is dropped
    _vet_setup(monkeypatch, _entry(side="South Africa"))
    assert tips_read.vet(row("Bangladesh"), "Bangladesh over 1", "t", "x:3", fixtures=fixtures)[0]["pick"]["team"] == "Bangladesh"  # already a listed side


def test_ai_cannot_rename_a_fully_named_team_when_its_fixture_is_missing(monkeypatch):
    _vet_setup(monkeypatch, _entry(side="New Zealand"))
    rows = [{"id": "x:1", "pick": {"intent": "tip", "kind": "fancy", "team": "Northern Knights", "market": "team_total_sixes", "side": "over", "line": 5.5}}]
    out = tips_read.vet(rows, "Northern Knights Total Sixes Over 5.5", "synthetic", "x:1", fixtures=[{"a": "New Zealand", "b": "Australia"}])
    assert out[0]["pick"]["team"] == "Northern Knights"


def test_the_reader_starts_from_what_the_tipster_posted_in_the_last_day(monkeypatch):
    _vet_setup(monkeypatch, _CHATTER)
    seen = {}
    monkeypatch.setattr(tips_read, "read", lambda text, key, *a, **k: seen.update(history=list(tips_read._STATE["history"][key]), entries=list(tips_read._STATE["entries"][key])))
    loads = []

    def context(key):
        loads.append(key)
        return ["AFRICA A LAID AT 1.43\n2 STAKEA"], [{"id": "x:1", "team": "AFRICA A", "action": "lay", "post": "AFRICA A LAID AT 1.43"}]

    tips_read.vet([{"id": "tg:c:2"}], "EXITED AT 1.37 SA A", "t", "tg:c:2", parent_id="x:1", context=context)
    tips_read.vet([{"id": "tg:c:3"}], "Some batting", "t", "tg:c:3", context=context)
    assert loads == ["t"]  # loaded once per tipster per run
    assert seen["history"][0].startswith("AFRICA A LAID") and seen["entries"][0]["id"] == "x:1"


def test_vet_uses_the_readers_plays_over_the_parser_and_keeps_the_parser_as_the_backup(monkeypatch):
    _vet_setup(monkeypatch, _entry(*RAHUL_PLAYS))
    one_play_by_parser = [{"id": "x:1", "pick": {"kind": "fancy", "market": "team_total_runs", "team": "Bangladesh", "side": "over", "line": 233.5, "action": "back", "intent": "tip"}}]
    rebuilt = lambda picks: [{"id": f"x:1#{i}", "pick": p} for i, p in enumerate(picks)]  # noqa: E731
    out = tips_read.vet(one_play_by_parser, RAHUL, "t", "x:1", rebuild=rebuilt)
    assert [r["pick"].get("player_name") or r["pick"]["team"] for r in out] == ["Bangladesh", "Hridoy"]
    usage = tips_read.usage()
    assert usage["plays_used"] == 2 and usage["plays_differ"] == [{"id": "x:1", "parser": 1, "models": 2}]
    _vet_setup(monkeypatch, _entry({**RAHUL_PLAYS[0], "line_text": "999"}))
    assert tips_read.vet(one_play_by_parser, RAHUL, "t", "x:2", rebuild=rebuilt) == one_play_by_parser  # no usable play: the parser stands
    _vet_setup(monkeypatch, _entry(*RAHUL_PLAYS))
    monkeypatch.setenv("TIPS_AI_PLAYS", "0")
    assert tips_read.vet(one_play_by_parser, RAHUL, "t", "x:3", rebuild=rebuilt) == one_play_by_parser  # switched off with TIPS_AI_PLAYS=0


def test_a_recap_is_never_turned_into_a_play_even_when_the_reader_calls_it_an_entry(monkeypatch):
    recap = "Winner From Adelaide 😍✅🏆\n\n#WBBL\n\nAdelaide Fall Of 1st 4 Wickets Over 119.5 @ 1.90 🏏 Predict On"
    play = _play(market="fall_of_wicket", subject="Adelaide", side_word="Over", line_text="119.5", price_text="1.90", number="4")
    _vet_setup(monkeypatch, _entry(play))
    assert tips_read.vet([], recap, "t", "x:1", rebuild=_REBUILT) == []
    assert tips_read.usage()["plays_used"] == 0


def test_a_play_only_the_reader_found_is_used(monkeypatch):
    note = "Phil Salt getting out made it as great value pick go for 46 Yes"
    play = _play(market="player_stat", subject="Phil Salt", stat="runs", side_word="Yes", line_text="46", quote="go for 46 Yes")
    _vet_setup(monkeypatch, _entry(play))
    rows = tips_read.vet([], note, "tc", "tg:c:9", rebuild=_REBUILT, untracked=_TEXT_ONLY)
    assert [(r["pick"]["kind"], r["pick"]["player_name"], r["pick"]["line"]) for r in rows] == [("prop", "Phil Salt", 45.5)]


def test_a_post_that_only_repeats_an_open_line_is_not_saved_as_a_second_pick(monkeypatch):
    """Dec 14: TC Edge posted "ADKR 6 Over Runs / 46 Yes", then a note about Phil Salt that ended "go for 46 Yes".
    The rules read the note as commentary, the reader turned it into a Phil Salt runs over 45.5, and the same bet was saved twice."""
    note = ("saw first boundary of Phil Salt & Rehan Ahmed. Rehan Ahmed is an intent merchant. "
            "Phil Salt getting out made it as great value pick go for 46 Yes")
    play = _play(market="player_stat", subject="Phil Salt", stat="runs", side_word="Yes", line_text="46", quote="go for 46 Yes")
    _vet_setup(monkeypatch, _entry(play))
    first = tips_read._entry("tg:c:638", {"kind": "fancy", "team": "ADKR", "market": "overs_6", "side": "over", "line": 45.5, "action": "back"}, "ADKR 6 Over Runs\n46 Yes")
    tips_read._STATE["entries"]["tc"] = [first]
    rebuilt = lambda picks: [{"id": "tg:c:642", "pick": p} for p in picks]  # noqa: E731
    assert tips_read.play_pick(play, note) is not None
    assert tips_read.vet([], note, "tc", "tg:c:642", rebuild=rebuilt) == []
    assert tips_read.usage().get("restated") == [{"id": "tg:c:642", "plays": 1}]
    assert "side" not in json.dumps([tips_read._models_view(first)])  # the model is shown the entry as before
    tips_read._STATE["entries"]["tc"] = [tips_read._entry("tg:c:638", {"team": "ADKR", "action": "back"}, "ADKR 6 Over Runs\n46 Yes")]  # settled: no line kept
    assert len(tips_read.vet([], note, "tc", "tg:c:643", rebuild=rebuilt)) == 1  # a line that is not open is a new bet


def test_the_poll_log_line_says_what_the_reader_did(monkeypatch):
    monkeypatch.setattr(tips_read, "readers", lambda: [_READER])
    saved = dict(tips_read._STATE)
    try:
        tips_read._STATE.clear()
        tips_read._STATE.update({"calls": 0, "errors": 0, "unverified": 0, "held": []})
        assert tips_read.status_line() == ""  # nothing read: no line
        tips_read._STATE.update({"calls": 3, "errors": 1, "answered": {"deploy": 3}, "second_pass": 1, "overruled": [{"id": "x"}], "last_error": "deploy: HTTPError 429"})
        line = tips_read.status_line()
        assert line.startswith("AI READER answered[deploy=3] parser_only=0 second_pass=1 overruled=1")
        assert "last_error=deploy: HTTPError 429" in line
    finally:
        tips_read._STATE.clear()
        tips_read._STATE.update(saved)


# -- the prompt and its inputs ---------------------------------------------------------------------------------------------------


def test_ocr_text_is_cut_and_cached(monkeypatch):
    from value_bets import tips_ocr

    tips_read._IMG_CACHE.clear()
    calls = []
    monkeypatch.setattr(tips_ocr, "ocr_public_photo", lambda url, **kw: calls.append(url) or "word  " * 500)
    out = tips_read.image_text("https://x.invalid/a.png")
    assert len(out) == tips_read.IMG_CHARS and "  " not in out
    tips_read.image_text("https://x.invalid/a.png")
    assert calls == ["https://x.invalid/a.png"] and tips_read.image_text("") == ""


def test_the_prompt_covers_images_ticks_parlays_stakes_toss_and_women():
    for words in ("IMG:", "tick after an exchange selection is a pick marker", "SA W 10 Over Runs #Pick1 58 Yes", "ticket is parlay", "is never a stake",
                  '"bats_first"', "only when the post or its picture says women"):
        assert words in tips_read.PROMPT, words


def test_the_reader_prompt_carries_the_reply_context_and_the_parser_reading(monkeypatch, tmp_path):
    seen = {}
    _reader_call(monkeypatch, tmp_path, lambda req: seen.update(body=json.loads(req.data)) or _reply(_CHATTER))
    hint = tips_read.parser_hint([{"pick": {"kind": "fancy", "market": "overs_10_bf", "team": "MIE", "side": "under", "line": 77.5}}], "entry")
    tips_read._ask(_READER, "POST TEXT", [], [], None, thread="Quoted post: NZ Backed @ 4.3", hint=hint)
    prompt = seen["body"]["messages"][1]["content"]
    assert "REPLY / QUOTE CONTEXT" in prompt and "Quoted post: NZ Backed @ 4.3" in prompt
    assert "PARSER HINT" in prompt and '"market": "overs_10_bf"' in prompt and '"intent": "entry"' in prompt


def test_vet_passes_the_thread_and_the_parser_reading_to_the_reader(monkeypatch):
    _vet_setup(monkeypatch, _CHATTER)
    seen = {}
    monkeypatch.setattr(tips_read, "read", lambda *a, **k: seen.update(k))
    rows = [{"id": "x:1", "pick": {"intent": "tip", "kind": "fancy", "team": "MIE", "market": "overs_10_bf", "side": "under", "line": 77.5}}]
    tips_read.vet(rows, "some post", "t", "x:1", thread="Reply parent: old pick", posted_at="2026-12-26T14:35:00Z")
    assert seen["thread"] == "Reply parent: old pick" and seen["posted_at"] == "2026-12-26T14:35:00Z"
    assert "overs_10_bf" in seen["hint"] and "entry" in seen["hint"]
