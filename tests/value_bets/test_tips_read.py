import json
from pathlib import Path

from value_bets import tips_parse, tips_read
from value_bets.tips_read import ACTIONABLE, rules_intent, verdict

GOLDEN = json.loads((Path(__file__).parent / "golden_tips.json").read_text(encoding="utf-8"))
CASES = [(s["name"], c) for s in GOLDEN["scenarios"] for c in s["posts"]]


def _clean(models, ids):
    return [tips_read._clean(m, ids) for m in models]


def test_the_rules_read_every_golden_post_as_recorded():
    for name, c in CASES:
        assert rules_intent(c["text"]) == c["rules"], (name, c["id"])


def test_verdict_on_the_recorded_model_replies_acts_only_on_what_is_true():
    for name, c in CASES:
        if c.get("parser_misses"):
            continue  # the parser reads nothing here; the models' plays are what the live eval checks
        ids = {x["id"] for x in next(s for s in GOLDEN["scenarios"] if s["name"] == name)["posts"]}
        a, b = _clean(c["models"], ids)
        state, _ = verdict(c["rules"], a, b, c.get("parent", ""))
        assert state == c["state"], (c["id"], state)
        acted = state == "accept" and c["rules"] in ACTIONABLE
        assert acted == (c["want"] in ACTIONABLE), (c["id"], "acted on a post that is not a position change, or missed one")
        if acted:
            assert c["rules"] == c["want"] or {c["rules"], c["want"]} <= {"exit", "green_up"}, c["id"]


def test_a_model_that_cannot_answer_leaves_the_rules_in_charge_and_is_counted():
    assert verdict("exit", None, None) == ("unverified", "no model answered")


def test_models_that_disagree_with_each_other_or_the_rules_hold_the_post():
    assert verdict("entry", {"intent": "chatter", "closes": None}, {"intent": "chatter", "closes": None})[0] == "hold"
    assert verdict("chatter", {"intent": "exit", "closes": None}, {"intent": "exit", "closes": None})[0] == "hold"
    assert verdict("exit", {"intent": "exit", "closes": "a"}, {"intent": "exit", "closes": "b"})[0] == "hold"
    assert verdict("exit", {"intent": "exit", "closes": "a"}, {"intent": "exit", "closes": "a"}, parent_id="z")[0] == "hold"


def test_a_model_reply_never_carries_a_number_or_an_unknown_entry_into_a_row():
    reply = {"intent": "exit", "closes": "made-up", "price": 9.9, "note": "x"}
    assert tips_read._clean(reply, {"p3"}) == {"intent": "exit", "closes": None, "side": "", "plays": [], "note": "x"}
    assert tips_read._clean([{"intent": "exit", "closes": "p3"}], {"p3"})["closes"] == "p3"
    assert tips_read._clean({"intent": "buy"}, set()) is None


def test_vet_is_off_without_the_flag_and_holds_nothing(monkeypatch):
    monkeypatch.delenv("TIPS_AI_READ", raising=False)
    rows = [{"id": "x"}]
    assert tips_read.vet(rows, "EXITED AT 1.37 SA A", "t", "x") is rows


def test_vet_drops_a_held_post_and_reports_it(monkeypatch):
    monkeypatch.setenv("TIPS_AI_READ", "1")
    monkeypatch.setattr(tips_read, "readers", lambda: [{"name": "a"}, {"name": "b"}])
    tips_read._STATE.update({"history": {}, "entries": {}, "held": [], "unverified": 0})
    monkeypatch.setattr(tips_read, "read", lambda *a, **k: ({"intent": "chatter", "closes": None, "note": ""}, {"intent": "chatter", "closes": None, "note": ""}))
    rows = [{"id": "tg:c:1", "pick": {"kind": "fancy", "side": "under", "line": 0.5, "action": "lay", "intent": "tip", "team": "SA A"}}]
    assert tips_read.vet(rows, "SA A LAID AT 1.52\n2 STAKES", "t", "tg:c:1") == []
    assert tips_read.usage()["held"][0]["rules"] == "entry"
    monkeypatch.setattr(tips_read, "read", lambda *a, **k: ({"intent": "entry", "closes": None, "note": ""}, {"intent": "entry", "closes": None, "note": ""}))
    assert tips_read.vet(rows, "SA A LAID AT 1.52\n2 STAKES", "t", "tg:c:2") == rows


def test_the_first_reader_alone_when_its_answer_is_clear_and_the_next_only_when_not(monkeypatch):
    shared = [{"name": n} for n in "abc"]
    monkeypatch.setattr(tips_read, "readers", lambda: shared)  # one shared list, as the eval hands out: reading must not use it up
    tips_read._STATE.update({"history": {}, "entries": {}})
    exit_ = {"intent": "exit", "closes": None, "plays": [], "note": ""}
    answers = {"a": exit_, "b": exit_, "c": exit_}
    asked = []
    monkeypatch.setattr(tips_read, "_ask", lambda reader, *args: asked.append(reader["name"]) or answers[reader["name"]])
    assert tips_read.read("EXITED AT 1.37 SA A", "t", rules="exit") == (exit_, None) and asked == ["a"]  # clear: Cloudflare alone, nobody else is asked
    asked.clear()
    chatter = {"intent": "chatter", "closes": None, "plays": [], "note": ""}
    answers["a"] = chatter  # contradicts the rules: the second reader is asked and the two are compared
    assert tips_read.read("EXITED AT 1.37 SA A", "t", rules="exit") == (chatter, exit_) and asked == ["a", "b"]
    asked.clear()
    answers.update(a=None, b=None)  # the first two give nothing: the next one that answers is used, as the only reader
    assert tips_read.read("EXITED AT 1.37 SA A", "t", rules="exit") == (exit_, None) and asked == ["a", "b", "c"]
    assert len(shared) == 3
    answers["c"] = None
    assert tips_read.read("EXITED AT 1.37 SA A", "t", rules="exit") == (None, None)  # nobody answered: the rules decide, counted as unverified


def test_an_entry_is_clear_only_when_its_plays_check_out_against_the_post():
    play = {"market": "team_total_runs", "subject": "BAN", "stat": "", "side_word": "Yes", "line_text": "66", "price_text": "", "action": "back", "number": "", "quote": "BAN 66 Yes"}
    entry = {"intent": "entry", "closes": None, "side": "", "plays": [play], "note": ""}
    assert tips_read.clear(entry, "entry", "Loss\n\nBAN 66 Yes")
    assert not tips_read.clear({**entry, "plays": [{**play, "line_text": "67"}]}, "entry", "Loss\n\nBAN 66 Yes")  # a number that is not in the post
    assert not tips_read.clear(None, "entry", "x")
    assert tips_read.clear({**entry, "plays": [play]}, "chatter", "Loss\n\nBAN 66 Yes")  # the rules missed the play: the model's checked plays stand


def test_readers_put_deploy_first_and_cloudflare_second(monkeypatch):
    for k in ("DEPLOY_API_KEY", "TIPS_CLOUDFLARE_API_BASE", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN", "TIPS_AI_READERS"):
        monkeypatch.delenv(k, raising=False)
    assert tips_read.readers() == []
    monkeypatch.setenv("DEPLOY_API_KEY", "d")
    assert [r["name"] for r in tips_read.readers()] == ["deploy"]
    assert tips_read.readers()[0]["model"] == tips_read.DEPLOY_MODEL
    monkeypatch.setenv("TIPS_CLOUDFLARE_API_BASE", "https://example.invalid/client/v4")
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "acct")
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "t")
    assert [r["name"] for r in tips_read.readers()] == ["deploy", "cloudflare"]
    monkeypatch.setenv("TIPS_AI_READERS", "cloudflare,deploy")
    assert [r["name"] for r in tips_read.readers()] == ["cloudflare", "deploy"]
    monkeypatch.setenv("TIPS_AI_READ", "1")
    assert tips_read.enabled()


def test_the_deploy_reader_gets_the_picture_as_an_image_part(monkeypatch, tmp_path):
    import io

    seen = {}

    class Ctx(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

    def answer(req):
        seen["body"] = json.loads(req.data or b"{}")
        return Ctx(json.dumps({"choices": [{"message": {"content": json.dumps({"intent": "chatter", "closes": None, "side": "", "plays": [], "note": ""})}}]}).encode())

    _reader_call(monkeypatch, tmp_path, answer)
    reader = {"name": "deploy", "endpoint": "https://d.invalid/v1", "token": "t", "model": "m"}
    photo = {"inline_data": {"mime_type": "image/jpeg", "data": "QUJD"}}
    tips_read._ask(reader, "post", [], [], photo)
    content = seen["body"]["messages"][1]["content"]
    assert content[0] == {"type": "text", "text": content[0]["text"]}
    assert content[1]["type"] == "image_url" and content[1]["image_url"]["url"] == "data:image/jpeg;base64,QUJD"


def test_read_uses_telegram_image_bytes_when_given(monkeypatch):
    monkeypatch.setattr(tips_read, "readers", lambda: [{"name": "a"}])
    tips_read._STATE.update({"history": {}, "entries": {}})
    seen = {}
    monkeypatch.setattr(tips_read, "_ask", lambda reader, text, history, entries, photo, fixtures=None, img="", thread="", hint="": seen.update(photo=photo, img=img, thread=thread, hint=hint) or {"intent": "chatter", "closes": None, "plays": [], "note": ""})
    photo = {"inline_data": {"mime_type": "image/png", "data": "QUJD"}}
    tips_read.read("Back this", "t", photo_data=photo)
    assert seen["photo"] == photo


def test_the_deploy_reader_gets_a_json_object_reply_with_reasoning_off(monkeypatch, tmp_path):
    import io

    seen = {}

    class Ctx(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

    def answer(req):
        seen["body"] = json.loads(req.data or b"{}")
        return Ctx(json.dumps({"choices": [{"message": {"content": json.dumps({"intent": "chatter", "closes": None, "side": "", "plays": [], "note": ""})}}]}).encode())

    _reader_call(monkeypatch, tmp_path, answer)
    reader = {"name": "deploy", "endpoint": "https://d.invalid/v1", "token": "t", "model": tips_read.DEPLOY_MODEL}
    got = tips_read._ask(reader, "post", [], [], None)
    assert got and got["intent"] == "chatter"
    assert seen["body"]["reasoning_effort"] == "none" and seen["body"]["response_format"] == {"type": "json_object"}


def test_a_line_text_that_also_names_the_overs_uses_the_line_number():
    text = "Delhi 20 Over Runs 218 Yes #SMAT"
    play = {"market": "team_total_runs", "subject": "Delhi", "stat": "", "side_word": "yes", "line_text": "20 Over Runs 218",
            "price_text": "", "action": "back", "number": "", "quote": "Delhi 20 Over Runs 218 Yes"}
    pick = tips_read.play_pick(play, text)
    assert (pick["kind"], pick["market"], pick["team"], pick["side"], pick["line"]) == ("fancy", "team_total_runs", "Delhi", "over", 217.5)


def test_an_over_prefixed_line_text_still_reads_the_number(monkeypatch):
    text = "Bangladesh Over 233.5 @ Evens 🏏"
    play = {"market": "team_total_runs", "subject": "Bangladesh", "stat": "", "side_word": "over", "line_text": "Over 233.5",
            "price_text": "Evens", "action": "back", "number": "", "quote": "Bangladesh Over 233.5 @ Evens"}
    pick = tips_read.play_pick(play, text)
    assert (pick["market"], pick["side"], pick["line"]) == ("team_total_runs", "over", 233.5)


def test_an_accepted_exit_removes_its_entry_from_the_open_list(monkeypatch):
    monkeypatch.setenv("TIPS_AI_READ", "1")
    monkeypatch.setattr(tips_read, "readers", lambda: [{"name": "a"}, {"name": "b"}])
    tips_read._STATE.update({"history": {}, "entries": {"t": [{"id": "x:1", "team": "A", "action": "lay"}, {"id": "x:2", "team": "B", "action": "back"}]}, "held": []})
    both = {"intent": "exit", "closes": "x:1", "note": ""}
    monkeypatch.setattr(tips_read, "read", lambda *a, **k: (both, both))
    rows = [{"id": "tg:c:9"}]
    assert tips_read.vet(rows, "EXITED AT 1.37 SA A", "t", "tg:c:9", parent_id="x:1") == rows
    assert [e["id"] for e in tips_read._STATE["entries"]["t"]] == ["x:2"]


def test_a_nickname_becomes_the_fixtures_own_side_only_when_both_models_name_it(monkeypatch):
    monkeypatch.setenv("TIPS_AI_READ", "1")
    monkeypatch.setattr(tips_read, "readers", lambda: [{"name": "a"}, {"name": "b"}])
    tips_read._STATE.update({"history": {}, "entries": {}, "held": [], "renamed": []})
    fixtures = [{"a": "South Africa", "b": "Bangladesh"}]
    sides = {"South Africa", "Bangladesh"}

    def reply(side):
        return {"intent": "entry", "closes": "", "side": side, "note": ""}


    def row():
        return [{"id": "x:1", "pick": {"kind": "fancy", "team": "TIGERS", "side": "over", "line": 207.5, "action": "back", "intent": "tip"}}]

    both = tips_read._clean(reply("Bangladesh"), set(), sides)
    monkeypatch.setattr(tips_read, "read", lambda *a, **k: (both, both))
    out = tips_read.vet(row(), "TIGERS 208 YES\nHALF STAKE MORE", "t", "x:1", fixtures=fixtures)
    assert out[0]["pick"]["team"] == "Bangladesh" and tips_read.usage()["renamed"][0]["wrote"] == "TIGERS"
    split = tips_read._clean(reply("South Africa"), set(), sides)
    monkeypatch.setattr(tips_read, "read", lambda *a, **k: (both, split))
    assert tips_read.vet(row(), "TIGERS 208 YES", "t", "x:2", fixtures=fixtures)[0]["pick"]["team"] == "TIGERS"  # no agreement: left as written
    assert tips_read._clean(reply("Pakistan"), set(), sides)["side"] == ""  # a side that is not in today's list is dropped
    rules_know = [{"id": "x:3", "pick": {"kind": "fancy", "team": "Bangladesh", "side": "over", "line": 1, "action": "back", "intent": "tip"}}]
    monkeypatch.setattr(tips_read, "read", lambda *a, **k: (tips_read._clean(reply("South Africa"), set(), sides),) * 2)
    assert tips_read.vet(rules_know, "Bangladesh over 1", "t", "x:3", fixtures=fixtures)[0]["pick"]["team"] == "Bangladesh"  # the rules already resolve it: not overridden


def test_the_models_start_from_what_the_tipster_posted_in_the_last_day(monkeypatch):
    monkeypatch.setenv("TIPS_AI_READ", "1")
    monkeypatch.setattr(tips_read, "readers", lambda: [{"name": "a"}, {"name": "b"}])
    tips_read._STATE.update({"history": {}, "entries": {}, "held": [], "seeded": set()})
    seen = {}
    monkeypatch.setattr(tips_read, "read", lambda text, key, photo="", fixtures=None, rules="", img="", thread="", hint="", photo_data=None: seen.update(history=list(tips_read._STATE["history"][key]), entries=list(tips_read._STATE["entries"][key])) or (None, None))
    loads = []

    def context(key):
        loads.append(key)
        return ["AFRICA A LAID AT 1.43\n2 STAKEA"], [{"id": "x:1", "team": "AFRICA A", "action": "lay", "post": "AFRICA A LAID AT 1.43"}]

    tips_read.vet([{"id": "tg:c:2"}], "EXITED AT 1.37 SA A", "t", "tg:c:2", parent_id="x:1", context=context)
    tips_read.vet([{"id": "tg:c:3"}], "Some batting", "t", "tg:c:3", context=context)
    assert loads == ["t"]  # loaded once per tipster per run
    assert seen["history"][0].startswith("AFRICA A LAID") and seen["entries"][0]["id"] == "x:1"


def _reader_call(monkeypatch, tmp_path, behaviour):
    monkeypatch.setattr(tips_read, "BREAKER_FILE", tmp_path / "breaker.json")
    monkeypatch.setattr(tips_read, "GAPS", {"cloudflare": 0, "deploy": 0})
    monkeypatch.setattr(tips_read.time, "sleep", lambda s: None)
    tips_read._STATE.update({"calls": 0, "errors": 0, "spent": 0.0, "skipped": 0, "tripped": [], "last": {}, "eval": False})
    calls = []

    def fake(req, timeout=0):
        calls.append(req.full_url)
        return behaviour(req)

    monkeypatch.setattr(tips_read.urllib.request, "urlopen", fake)
    return calls


def test_a_provider_that_says_limit_reached_is_rested_not_retried_on_every_post(monkeypatch, tmp_path):
    def refuse(req):
        raise tips_read.urllib.error.HTTPError(req.full_url, 429, "limit", {}, None)

    calls = _reader_call(monkeypatch, tmp_path, refuse)
    reader = {"name": "cloudflare", "endpoint": "https://cf.invalid/v1", "token": "t", "model": "m"}
    assert tips_read._ask(reader, "post", [], [], None) is None
    assert len(calls) == 1 and tips_read._STATE["tripped"] == ["cloudflare"]  # one call, no retry waits
    assert tips_read._ask(reader, "post 2", [], [], None) is None
    assert len(calls) == 1 and tips_read._STATE["skipped"] == 1  # rested: not asked again
    assert tips_read._breaker_open("cloudflare") and not tips_read._breaker_open("deploy")


def test_a_busy_moment_gets_one_retry_and_a_good_answer_resets_nothing_else(monkeypatch, tmp_path):
    import io

    state = {"n": 0}

    def flaky(req):
        state["n"] += 1
        if state["n"] == 1:
            raise tips_read.urllib.error.HTTPError(req.full_url, 503, "busy", {}, None)
        return io.BytesIO(json.dumps({"choices": [{"message": {"content": json.dumps({"intent": "chatter", "closes": "", "side": "", "note": ""})}}]}).encode())

    class Ctx(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

    calls = _reader_call(monkeypatch, tmp_path, lambda req: (Ctx(flaky(req).read())))
    reader = {"name": "deploy", "endpoint": "https://g.invalid/v1", "token": "t", "model": "m"}
    got = tips_read._ask(reader, "Some batting", [], [], None)
    assert got and got["intent"] == "chatter" and len(calls) == 2 and not tips_read._STATE["tripped"]


def test_past_the_time_budget_the_models_are_skipped_and_the_rules_decide(monkeypatch, tmp_path):
    calls = _reader_call(monkeypatch, tmp_path, lambda req: (_ for _ in ()).throw(AssertionError("must not be called")))
    tips_read._STATE["spent"] = tips_read.BUDGET_SECONDS + 1
    reader = {"name": "deploy", "endpoint": "https://g.invalid/v1", "token": "t", "model": "m"}
    assert tips_read._ask(reader, "post", [], [], None) is None and calls == []


def test_one_working_reader_is_relied_on_when_the_other_is_resting():
    ex = {"intent": "exit", "closes": "x:1", "side": ""}
    assert verdict("exit", ex, None, parent_id="x:1")[0] == "accept"      # rules and the one reader agree
    assert verdict("exit", None, ex, parent_id="x:1")[0] == "accept"
    assert verdict("exit", {"intent": "chatter", "closes": None, "side": ""}, None)[0] == "hold"  # they disagree: hold
    assert verdict("chatter", {"intent": "exit", "closes": None, "side": ""}, None)[0] == "hold"
    assert verdict("exit", ex, None, parent_id="x:9")[0] == "hold"        # it closes another entry than the reply points at
    assert verdict("chatter", {"intent": "chatter", "closes": None, "side": ""}, None)[0] == "accept"
    assert tips_read.agreed_side({"side": "Bangladesh"}, None) == "Bangladesh"
    assert tips_read.agreed_side({"side": "Bangladesh"}, {"side": "South Africa"}) == ""


def test_vet_counts_a_post_read_by_one_provider(monkeypatch):
    monkeypatch.setenv("TIPS_AI_READ", "1")
    monkeypatch.setattr(tips_read, "readers", lambda: [{"name": "a"}, {"name": "b"}])
    tips_read._STATE.update({"history": {}, "entries": {}, "held": [], "unverified": 0, "solo": 0, "seeded": set()})
    chat = {"intent": "chatter", "closes": None, "side": "", "note": ""}
    monkeypatch.setattr(tips_read, "read", lambda *a, **k: (chat, None))
    rows = [{"id": "x"}]
    assert tips_read.vet(rows, "Some batting", "t", "x") == rows
    usage = tips_read.usage()
    assert usage["solo"] == 1 and usage["unverified"] == 0


RAHUL = "Bangladesh Over 233.5 @ Evens 🏏\n\nAlso Hridoy To Score Over 27.5 @ 1.90\n\n#SAvAUS"
RAHUL_PLAYS = [
    {"market": "team_total_runs", "subject": "Bangladesh", "stat": "", "side_word": "Over", "line_text": "233.5", "price_text": "Evens", "action": "back", "number": "", "quote": "Bangladesh Over 233.5 @ Evens"},
    {"market": "player_stat", "subject": "Hridoy", "stat": "runs", "side_word": "Over", "line_text": "27.5", "price_text": "1.90", "action": "back", "number": "", "quote": "Hridoy To Score Over 27.5 @ 1.90"},
]


def test_a_models_plays_become_picks_only_with_words_and_numbers_from_the_post():
    team, player = (tips_read.play_pick(p, RAHUL) for p in RAHUL_PLAYS)
    assert (team["kind"], team["market"], team["team"], team["side"], team["line"], team["odds"]) == ("fancy", "team_total_runs", "Bangladesh", "over", 233.5, 2.0)
    assert (player["kind"], player["player_name"], player["stat"], player["line"], player["odds"]) == ("prop", "Hridoy", "runs", 27.5, 1.9)
    assert team["line_text"] == "Bangladesh Over 233.5 @ Evens" and player["line_text"] == "Hridoy To Score Over 27.5 @ 1.90"
    invented = [{**RAHUL_PLAYS[0], "line_text": "240.5"}, {**RAHUL_PLAYS[0], "subject": "India"}, {**RAHUL_PLAYS[0], "market": "made_up"},
                {**RAHUL_PLAYS[1], "stat": "sneezes"}, {**RAHUL_PLAYS[0], "side_word": "under"}]
    assert [tips_read.play_pick(p, RAHUL) for p in invented] == [None] * 5   # a line, a name, a market, a stat, a side that the post does not contain
    assert tips_read.play_pick({**RAHUL_PLAYS[0], "price_text": "3.50"}, RAHUL)["odds"] == 1.85  # a price not in the post is ignored, never invented
    exchange = tips_read.play_pick({"market": "team_total_runs", "subject": "BANGLAMONG", "stat": "", "side_word": "YES", "line_text": "208", "price_text": "", "action": "back", "number": "", "quote": ""}, "BANGLAMONG 208 YES\nHALF STAKE MORE")
    assert (exchange["side"], exchange["line"], exchange["odds"], exchange["units"]) == ("over", 207.5, 2.0, 0.5)
    fow = tips_read.play_pick({"market": "fall_of_wicket", "subject": "Adelaide", "stat": "", "side_word": "Over", "line_text": "119.5", "price_text": "1.90", "action": "back", "number": "4", "quote": ""}, "Adelaide Fall Of 1st 4 Wickets Over 119.5 @ 1.90")
    assert fow["market"] == "fow_4" and fow["line"] == 119.5


def test_a_session_play_keeps_the_bat_first_condition_from_the_post():
    text = "MIE 10 Over Runs\n\n78 Not 🔻\n\n#ILT20\n\nValid only if MI E Bats First"
    play = {"market": "session_runs", "subject": "MIE", "stat": "", "side_word": "Not", "line_text": "78", "price_text": "", "action": "back", "number": "10", "quote": ""}
    pick = tips_read.play_pick(play, text)
    assert (pick["market"], pick["side"], pick["line"]) == ("overs_10_bf", "under", 77.5)
    assert tips_read.same_bets([tips_parse.parse_tip_text(text)], [pick])
    assert tips_read.play_pick(play, text.replace("Valid only if MI E Bats First", ""))["market"] == "overs_10"


def test_a_team_total_play_keeps_the_bat_first_condition_and_the_parser_innings_scope():
    text = "IND W 50 Over Runs\n\n282 Not 🔻\n\nValid only if IND W Bats First"
    play = {"market": "team_total_runs", "subject": "IND W", "stat": "runs", "side_word": "Not", "line_text": "282",
            "price_text": "", "action": "back", "number": "", "quote": ""}
    pick = tips_read.play_pick(play, text)
    assert (pick["market"], pick["side"], pick["line"]) == ("team_total_runs_bf", "under", 281.5)
    assert tips_read.play_pick(play, text.replace("Valid only if IND W Bats First", ""))["market"] == "team_total_runs"


def test_two_readers_must_find_the_same_plays_and_one_reader_stands_alone_when_the_other_is_resting():
    a = {"intent": "entry", "closes": None, "side": "", "plays": RAHUL_PLAYS, "note": ""}
    b = {**a, "plays": RAHUL_PLAYS[:1]}
    assert len(tips_read.agreed_plays(a, a, RAHUL)) == 2
    assert [p.get("team") for p in tips_read.agreed_plays(a, b, RAHUL)] == ["Bangladesh"]  # only what both found
    assert len(tips_read.agreed_plays(a, None, RAHUL)) == 2
    assert tips_read.agreed_plays(None, None, RAHUL) == []


def test_result_posts_never_return_plays_even_if_the_reader_calls_them_entries():
    pick = {"market": "fall_of_wicket", "subject": "Adelaide", "side_word": "Over",
            "line_text": "119.5", "price_text": "1.90", "action": "back", "number": "4"}
    play = "Adelaide Fall Of 1st 4 Wickets Over 119.5 @ 1.90"
    a = {"intent": "entry", "plays": [pick]}
    assert len(tips_read.agreed_plays(a, None, play)) == 1
    assert tips_read.agreed_plays(a, None, "Winner From Adelaide 😍✅🏆\n#WBBL\n" + play) == []
    assert tips_read.agreed_plays(a, a, "Void\n" + play) == []


def test_vet_uses_the_models_plays_over_the_parser_and_keeps_the_parser_as_the_backup(monkeypatch):
    monkeypatch.setenv("TIPS_AI_READ", "1")
    monkeypatch.delenv("TIPS_AI_PLAYS", raising=False)  # on by default
    monkeypatch.setattr(tips_read, "readers", lambda: [{"name": "a"}, {"name": "b"}])
    tips_read._STATE.update({"history": {}, "entries": {}, "held": [], "unverified": 0, "plays_used": 0, "plays_differ": [], "seeded": set()})
    reading = {"intent": "entry", "closes": None, "side": "", "plays": RAHUL_PLAYS, "note": ""}
    monkeypatch.setattr(tips_read, "read", lambda *a, **k: (reading, reading))
    one_play_by_parser = [{"id": "x:1", "pick": {"kind": "fancy", "market": "Bangladesh", "team": "Bangladesh", "side": "over", "line": 233.5, "action": "back", "intent": "tip"}}]
    rebuilt = lambda picks: [{"id": f"x:1#{i}", "pick": p} for i, p in enumerate(picks)]  # noqa: E731
    out = tips_read.vet(one_play_by_parser, RAHUL, "t", "x:1", rebuild=rebuilt)
    assert [r["pick"].get("player_name") or r["pick"]["team"] for r in out] == ["Bangladesh", "Hridoy"]
    usage = tips_read.usage()
    assert usage["plays_used"] == 2 and usage["plays_differ"] == [{"id": "x:1", "parser": 1, "models": 2}]
    nothing_valid = {**reading, "plays": [{**RAHUL_PLAYS[0], "line_text": "999"}]}
    monkeypatch.setattr(tips_read, "read", lambda *a, **k: (nothing_valid, nothing_valid))
    assert tips_read.vet(one_play_by_parser, RAHUL, "t", "x:2", rebuild=rebuilt) == one_play_by_parser  # the models gave no usable play: the parser stands
    monkeypatch.setenv("TIPS_AI_PLAYS", "0")
    monkeypatch.setattr(tips_read, "read", lambda *a, **k: (reading, reading))
    assert tips_read.vet(one_play_by_parser, RAHUL, "t", "x:3", rebuild=rebuilt) == one_play_by_parser  # switched off with TIPS_AI_PLAYS=0: nothing changes


def test_a_recap_is_never_turned_into_a_play_even_when_the_models_read_it_as_an_entry(monkeypatch):
    monkeypatch.setenv("TIPS_AI_READ", "1")
    monkeypatch.delenv("TIPS_AI_PLAYS", raising=False)
    monkeypatch.setattr(tips_read, "readers", lambda: [{"name": "a"}, {"name": "b"}])
    tips_read._STATE.update({"history": {}, "entries": {}, "held": [], "unverified": 0, "plays_used": 0, "plays_differ": [], "seeded": set()})
    recap = "Winner From Adelaide 😍✅🏆\n\n#WBBL\n\nAdelaide Fall Of 1st 4 Wickets Over 119.5 @ 1.90 🏏 Predict On"
    play = {"market": "fall_of_wicket", "subject": "Adelaide", "stat": "", "side_word": "Over", "line_text": "119.5", "price_text": "1.90", "action": "back", "number": "4", "quote": ""}
    reading = {"intent": "entry", "closes": None, "side": "", "plays": [play], "note": ""}
    monkeypatch.setattr(tips_read, "read", lambda *a, **k: (reading, reading))
    assert tips_read.vet([], recap, "t", "x:1", rebuild=lambda picks: [{"id": "new", "pick": p} for p in picks]) == []  # the parser read nothing (a recap); the models' plays are not used
    assert tips_read.usage()["plays_used"] == 0


def test_a_whole_match_line_the_parser_missed_is_read_from_the_models_plays_with_its_fixture():
    post = "🇦🇺 Australia vs England | 2 PM\n\nHighest Partnership Balls in the Match 47 Not 1.25 Unit / 12,500\n\n•Bet available at: http://zircon247.com (Exchange)"
    play = {"market": "match_total_pship_balls", "subject": "", "stat": "", "side_word": "Not", "line_text": "47", "price_text": "", "action": "back", "number": "", "quote": ""}
    pick = tips_read.play_pick(play, post)
    assert (pick["market"], pick["side"], pick["line"], pick["units"], pick["odds"], pick["match_a"], pick["match_b"]) == ("match_total_pship_balls", "under", 46.5, 1.25, 2.0, "Australia", "England")
    assert tips_read.play_pick({**play, "line_text": "50"}, post) is None  # a line the post does not contain


def test_the_poll_log_line_says_which_readers_answered_and_what_fell_back(monkeypatch):
    monkeypatch.setattr(tips_read, "readers", lambda: [{"name": "cloudflare"}, {"name": "deploy"}])
    saved = dict(tips_read._STATE)
    try:
        tips_read._STATE.update({"calls": 0, "errors": 0, "skipped": 0, "unverified": 0, "answered": {}, "held": [], "solo": 0, "plays_used": 0})
        assert tips_read.status_line() == ""  # nothing read: no line
        tips_read._STATE.update({"calls": 2, "errors": 1, "answered": {"deploy": 2}, "solo": 2, "last_error": "cloudflare: HTTPError 429"})
        line = tips_read.status_line()
        assert line.startswith("AI READER answered[cloudflare=0 deploy=2]") and "one_reader=2" in line and "last_error=cloudflare: HTTPError 429" in line
    finally:
        tips_read._STATE.clear()
        tips_read._STATE.update(saved)


def test_the_image_and_its_ocr_text_are_both_given_to_the_reader(monkeypatch):
    shared = [{"name": "a"}]
    monkeypatch.setattr(tips_read, "readers", lambda: shared)
    tips_read._STATE.update({"history": {}, "entries": {}})
    seen = {}
    monkeypatch.setattr(tips_read, "_photo", lambda url: {"inline_data": {}})
    monkeypatch.setattr(tips_read, "_ask", lambda reader, text, history, entries, photo, fixtures=None, img="", thread="", hint="": seen.update(photo=photo, img=img) or {"intent": "chatter", "closes": None, "plays": [], "note": ""})
    tips_read.read("Back this", "t", "https://x.invalid/p.png", None, "chatter", "12:41 5G Over 243.5 1.90")
    assert seen == {"photo": {"inline_data": {}}, "img": "12:41 5G Over 243.5 1.90"}  # OCR text and the picture both go
    tips_read.read("Back this", "t", "https://x.invalid/p.png", None, "chatter", "")
    assert seen["photo"] == {"inline_data": {}}  # OCR found nothing: the picture still goes to a reader that can see it


def test_ocr_text_is_cut_and_cached(monkeypatch):
    from value_bets import tips_ocr

    tips_read._IMG_CACHE.clear()
    calls = []
    monkeypatch.setattr(tips_ocr, "ocr_public_photo", lambda url, **kw: calls.append(url) or "word  " * 500)
    out = tips_read.image_text("https://x.invalid/a.png")
    assert len(out) == tips_read.IMG_CHARS and "  " not in out
    tips_read.image_text("https://x.invalid/a.png")
    assert calls == ["https://x.invalid/a.png"] and tips_read.image_text("") == ""


def test_the_prompt_explains_the_image_text():
    assert "IMG:" in tips_read.PROMPT


def test_the_prompt_reads_a_tick_after_an_exchange_selection_as_a_pick_marker():
    assert "tick after an exchange selection is a pick marker" in tips_read.PROMPT
    assert "SA W 10 Over Runs #Pick1 58 Yes" in tips_read.PROMPT


def test_the_reader_prompt_carries_the_reply_or_quote_context(monkeypatch, tmp_path):
    import io
    seen = {}

    class Ctx(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

    def answer(req):
        seen["body"] = json.loads(req.data or b"{}")
        return Ctx(json.dumps({"choices": [{"message": {"content": json.dumps({"intent": "chatter", "closes": None, "side": "", "plays": [], "note": ""})}}]}).encode())

    _reader_call(monkeypatch, tmp_path, answer)
    reader = {"name": "cloudflare", "endpoint": "https://cf.invalid/v1", "token": "t", "model": "m"}
    tips_read._ask(reader, "POST TEXT", [], [], None, thread="Quoted post: NZ Backed @ 4.3")
    prompt = seen["body"]["messages"][1]["content"]
    assert "REPLY / QUOTE CONTEXT" in prompt and "Quoted post: NZ Backed @ 4.3" in prompt


def test_vet_passes_the_thread_context_to_the_reader(monkeypatch):
    monkeypatch.setenv("TIPS_AI_READ", "1")
    monkeypatch.setattr(tips_read, "readers", lambda: [{"name": "a"}])
    seen = {}
    monkeypatch.setattr(tips_read, "read", lambda *a, **k: seen.update(k) or (None, None))
    tips_read._STATE.update({"history": {}, "entries": {}, "held": [], "unverified": 0, "seeded": set()})
    tips_read.vet([], "some post", "t", "x:1", thread="Reply parent: old pick")
    assert seen.get("thread") == "Reply parent: old pick"



def test_a_performance_line_is_points_even_when_the_model_says_runs():
    text = "Holder player performance 30 yes"
    play = {"market": "player_stat", "subject": "Holder", "stat": "runs", "side_word": "yes", "line_text": "30", "quote": text}
    pick = tips_read.play_pick(play, text)
    assert pick["stat"] == "points" and pick["line"] == 29.5
    assert tips_read.play_pick(play, "Holder runs 30 yes")["stat"] == "runs"  # a plain runs line stays runs

def test_ppp_is_player_performance_points_even_when_the_model_says_runs():
    text = "M Kapp over 100.5 PPP"
    play = {"market": "player_stat", "subject": "M Kapp", "stat": "runs", "side_word": "over", "line_text": "100.5", "quote": text}
    pick = tips_read.play_pick(play, text)
    assert pick["stat"] == "points" and pick["line"] == 100.5
    assert "PPP" in tips_read.PROMPT and "whole-match" in tips_read.PROMPT


def test_a_model_play_accepts_plural_unders_and_the_split_unit():
    text = "AUS women 340.5 UNDERS @ 1.87 Take it in sportsbook. Can't see them getting near this total #AUSWvsSLW"
    play = {"market": "team_total_runs", "subject": "AUS women", "stat": "runs", "side_word": "unders", "line_text": "340.5",
            "price_text": "1.87", "action": "back", "number": "", "quote": "AUS women 340.5 UNDERS @ 1.87"}
    pick = tips_read.play_pick(play, text)
    assert pick and (pick["market"], pick["team"], pick["side"], pick["line"], pick["units"]) == ("team_total_runs", "AUS women", "under", 340.5, 1.0)
    assert tips_read.play_pick({**play, "side_word": "under"}, text)["line"] == 340.5  # the model normalises UNDERS to under
    text2 = "AUS W Total Fours\n\n36 Yes\n\nAUS W 50 Over Runs\n\n336 Not\n\n5 Units evenly for both"
    play2 = {"market": "team_total_runs", "subject": "AUS W", "stat": "runs", "side_word": "not", "line_text": "336",
             "price_text": "", "action": "back", "number": "", "quote": "AUS W 50 Over Runs\n\n336 Not"}
    assert tips_read.play_pick(play2, text2)["units"] == 2.5


def test_ai_cannot_rename_a_fully_named_team_when_its_fixture_is_missing(monkeypatch):
    monkeypatch.setattr(tips_read, "enabled", lambda: True)
    answer = {"intent": "entry", "side": "New Zealand"}
    monkeypatch.setattr(tips_read, "read", lambda *args, **kwargs: (answer, answer))
    rows = [{"id": "x:1", "pick": {"intent": "tip", "kind": "fancy", "team": "Northern Knights",
                                   "market": "team_total_sixes", "side": "over", "line": 5.5}}]
    out = tips_read.vet(rows, "Northern Knights Total Sixes Over 5.5", "synthetic", "x:1",
                        fixtures=[{"a": "New Zealand", "b": "Australia"}])
    assert out[0]["pick"]["team"] == "Northern Knights"


def test_a_post_that_only_repeats_an_open_line_is_not_saved_as_a_second_pick(monkeypatch):
    """Dec 14: TC Edge posted "ADKR 6 Over Runs / 46 Yes", then a note about Phil Salt that ended "go for 46 Yes".
    The rules read the note as commentary, the models turned it into a Phil Salt runs over 45.5, and the same bet was saved twice."""
    monkeypatch.setenv("TIPS_AI_READ", "1")
    monkeypatch.delenv("TIPS_AI_PLAYS", raising=False)
    monkeypatch.setattr(tips_read, "readers", lambda: [{"name": "a"}, {"name": "b"}])
    tips_read._STATE.update({"history": {}, "entries": {}, "held": [], "unverified": 0, "plays_used": 0, "plays_differ": [], "seeded": set()})
    first = tips_read._entry("tg:c:638", {"kind": "fancy", "team": "ADKR", "market": "overs_6", "side": "over", "line": 45.5, "action": "back"}, "ADKR 6 Over Runs\n46 Yes")
    tips_read._STATE["entries"]["tc"], tips_read._STATE["restated"] = [first], []
    note = ("saw first boundary of Phil Salt & Rehan Ahmed. Rehan Ahmed is an intent merchant. "
            "Phil Salt getting out made it as great value pick go for 46 Yes")
    play = {"market": "player_stat", "subject": "Phil Salt", "stat": "runs", "side_word": "Yes", "line_text": "46", "price_text": "", "action": "back", "number": "", "quote": "go for 46 Yes"}
    reading = {"intent": "entry", "closes": None, "side": "", "plays": [play], "note": ""}
    monkeypatch.setattr(tips_read, "read", lambda *a, **k: (reading, reading))
    rebuilt = lambda picks: [{"id": "tg:c:642", "pick": p} for p in picks]  # noqa: E731
    assert tips_read.play_pick(play, note) is not None  # the play itself checks out against the words of the post
    assert tips_read.vet([], note, "tc", "tg:c:642", rebuild=rebuilt) == []
    assert tips_read.usage().get("restated") == [{"id": "tg:c:642", "plays": 1}]
    assert "side" not in json.dumps([tips_read._models_view(first)])  # the models are shown the entry as before
    tips_read._STATE["entries"]["tc"] = [tips_read._entry("tg:c:638", {"team": "ADKR", "action": "back"}, "ADKR 6 Over Runs\n46 Yes")]  # settled: no line kept
    assert len(tips_read.vet([], note, "tc", "tg:c:643", rebuild=rebuilt)) == 1  # a line that is not open is a new bet


def _gate_setup(monkeypatch, reading):
    monkeypatch.setenv("TIPS_AI_READ", "1")
    monkeypatch.delenv("TIPS_AI_PLAYS", raising=False)
    monkeypatch.delenv("TIPS_GATE", raising=False)
    monkeypatch.setattr(tips_read, "readers", lambda: [{"name": "a"}, {"name": "b"}])
    tips_read._STATE.update({"history": {}, "entries": {}, "held": [], "unverified": 0, "plays_used": 0, "plays_differ": [], "seeded": set(), "restated": [], "untracked": []})
    monkeypatch.setattr(tips_read, "read", lambda *a, **k: (reading, reading))


_REBUILT = lambda picks: [{"id": "tg:c:9", "pick": p} for p in picks]  # noqa: E731
_TEXT_ONLY = lambda why: [{"id": "tg:c:9", "pick": {"intent": "tip", "untracked": why}}]  # noqa: E731


def test_gate_counts_a_bet_only_when_the_parser_and_the_readers_read_the_same_one(monkeypatch):
    post = "ADKR 6 Over Runs\n46 Yes"
    play = {"market": "session_runs", "subject": "ADKR", "side_word": "Yes", "line_text": "46", "number": "6", "action": "back", "quote": "46 Yes"}
    _gate_setup(monkeypatch, {"intent": "entry", "closes": None, "side": "", "plays": [play], "note": ""})
    parser = [{"id": "tg:c:9", "text": post, "pick": {"intent": "tip", "kind": "fancy", "team": "ADKR", "market": "overs_6", "side": "over", "line": 45.5}}]
    rows = tips_read.vet(parser, post, "tc", "tg:c:9", rebuild=_REBUILT, untracked=_TEXT_ONLY)
    assert [r["pick"].get("kind") for r in rows] == ["fancy"] and tips_read.usage()["untracked"] == []


def test_llm_primary_uses_the_readers_play_when_the_parser_read_a_different_bet(monkeypatch):
    post = "ADKR 6 Over Runs\n46 Yes"
    play = {"market": "session_runs", "subject": "ADKR", "side_word": "Yes", "line_text": "46", "number": "6", "action": "back", "quote": "46 Yes"}
    _gate_setup(monkeypatch, {"intent": "entry", "closes": None, "side": "", "plays": [play], "note": ""})
    parser = [{"id": "tg:c:9", "text": post, "pick": {"intent": "tip", "kind": "fancy", "team": "ADKR", "market": "overs_6", "side": "under", "line": 45.5}}]
    rows = tips_read.vet(parser, post, "tc", "tg:c:9", rebuild=_REBUILT, untracked=_TEXT_ONLY)
    assert [r["pick"]["side"] for r in rows] == ["over"]  # the validated reader play, not the parser's different side
    assert tips_read.usage()["untracked"] == [] and tips_read.usage()["plays_used"] == 1


def test_llm_primary_uses_a_play_only_the_readers_found(monkeypatch):
    """The readers built a player bet the rules did not see: the validated play counts now that the LLM is the primary reader."""
    note = "Phil Salt getting out made it as great value pick go for 46 Yes"
    play = {"market": "player_stat", "subject": "Phil Salt", "stat": "runs", "side_word": "Yes", "line_text": "46", "action": "back", "quote": "go for 46 Yes"}
    _gate_setup(monkeypatch, {"intent": "entry", "closes": None, "side": "", "plays": [play], "note": ""})
    rows = tips_read.vet([], note, "tc", "tg:c:9", rebuild=_REBUILT, untracked=_TEXT_ONLY)
    assert [(r["pick"]["kind"], r["pick"]["player_name"], r["pick"]["line"]) for r in rows] == [("prop", "Phil Salt", 45.5)]
    assert tips_read.usage()["untracked"] == [] and tips_read.usage()["plays_used"] == 1


def test_gate_holds_a_parser_bet_when_no_reader_answers(monkeypatch):
    post = "ADKR 6 Over Runs\n46 Yes"
    _gate_setup(monkeypatch, None)
    monkeypatch.setattr(tips_read, "read", lambda *a, **k: (None, None))
    parser = [{"id": "tg:c:9", "text": post, "pick": {"intent": "tip", "kind": "fancy", "team": "ADKR", "market": "overs_6", "side": "over", "line": 45.5}}]
    assert tips_read.vet(parser, post, "tc", "tg:c:9", rebuild=_REBUILT, untracked=_TEXT_ONLY) == []
    assert tips_read._STATE["held"][-1]["why"] == "no model answered"
    monkeypatch.setenv("TIPS_GATE", "0")
    assert tips_read.vet(parser, post, "tc", "tg:c:9", rebuild=_REBUILT, untracked=_TEXT_ONLY) == parser  # gate off: the parser alone, as before


def test_gate_counts_a_side_backed_when_the_readers_name_that_side_instead_of_a_play(monkeypatch):
    """A team back like "MS backed @ 1.85": a reader may answer with the side from today's list and no play. That is the bet the parser read, so it counts."""
    post = "MS backed @ 1.85"
    parser = [{"id": "tg:c:9", "text": post, "pick": {"intent": "tip", "kind": "fancy", "team": "MS", "market": "match_winner", "side": "over", "line": 0.5, "odds": 1.85}}]
    _gate_setup(monkeypatch, {"intent": "entry", "closes": None, "side": "Melbourne Stars", "plays": [], "note": ""})
    rows = tips_read.vet([dict(r, pick=dict(r["pick"])) for r in parser], post, "tc", "tg:c:9", rebuild=_REBUILT, untracked=_TEXT_ONLY)
    assert [r["pick"]["market"] for r in rows] == ["match_winner"] and tips_read.usage()["untracked"] == []
    _gate_setup(monkeypatch, {"intent": "entry", "closes": None, "side": "Sydney Thunder", "plays": [], "note": ""})  # the readers back the other side
    assert tips_read.vet([dict(r, pick=dict(r["pick"])) for r in parser], post, "tc", "tg:c:9", rebuild=_REBUILT, untracked=_TEXT_ONLY) == _TEXT_ONLY("the readers found no bet the parser read")
    _gate_setup(monkeypatch, {"intent": "entry", "closes": None, "side": "", "plays": [], "note": ""})  # no side, no play: still text
    assert tips_read.vet([dict(r, pick=dict(r["pick"])) for r in parser], post, "tc", "tg:c:9", rebuild=_REBUILT, untracked=_TEXT_ONLY) == _TEXT_ONLY("the readers found no bet the parser read")


def test_the_reader_prompt_carries_the_parser_reading_as_a_hint(monkeypatch, tmp_path):
    import io

    seen = {}

    class Ctx(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

    def answer(req):
        seen["body"] = json.loads(req.data or b"{}")
        return Ctx(json.dumps({"choices": [{"message": {"content": json.dumps({"intent": "chatter", "closes": None, "side": "", "plays": [], "note": ""})}}]}).encode())

    _reader_call(monkeypatch, tmp_path, answer)
    reader = {"name": "deploy", "endpoint": "https://d.invalid/v1", "token": "t", "model": "m"}
    hint = tips_read.parser_hint([{"pick": {"kind": "fancy", "market": "overs_10_bf", "team": "MIE", "side": "under", "line": 77.5}}], "entry")
    tips_read._ask(reader, "POST TEXT", [], [], None, hint=hint)
    prompt = seen["body"]["messages"][1]["content"]
    assert "PARSER HINT" in prompt and '"market": "overs_10_bf"' in prompt and '"intent": "entry"' in prompt


def test_vet_passes_the_parser_reading_to_the_reader(monkeypatch):
    monkeypatch.setenv("TIPS_AI_READ", "1")
    monkeypatch.setattr(tips_read, "readers", lambda: [{"name": "a"}])
    seen = {}
    monkeypatch.setattr(tips_read, "read", lambda *a, **k: seen.update(k) or (None, None))
    tips_read._STATE.update({"history": {}, "entries": {}, "held": [], "unverified": 0, "seeded": set()})
    rows = [{"id": "x:1", "pick": {"intent": "tip", "kind": "fancy", "team": "MIE", "market": "overs_10_bf", "side": "under", "line": 77.5}}]
    tips_read.vet(rows, "some post", "t", "x:1")
    assert "overs_10_bf" in seen.get("hint", "") and "entry" in seen.get("hint", "")



def test_validator_holds_an_ambiguous_stake_play_instead_of_guessing(monkeypatch):
    post = "BANGLADESH Over 233.5 @ Evens\n\nIf u bet 0.8 unit on Ben stokes So invest shai hope on 0.4 or 0.3 unit"
    reading = {"intent": "entry", "closes": None, "side": "", "plays": [RAHUL_PLAYS[0]], "note": ""}
    _gate_setup(monkeypatch, reading)
    rows = [{"id": "tg:c:1", "pick": {"kind": "fancy", "market": "team_total_runs", "team": "Bangladesh", "side": "over",
                                      "line": 233.5, "action": "back", "units": 1, "intent": "tip"}}]
    out = tips_read.vet(rows, post, "t", "tg:c:1", rebuild=_REBUILT, untracked=_TEXT_ONLY)
    assert out == []
    assert any(h["why"].startswith("validator:") and "ambiguous stake: 0.4 or 0.3 units" in h["why"] for h in tips_read._STATE["held"])


def test_a_play_that_returns_the_converted_exchange_line_is_read_as_the_post_wrote_it():
    text = "MIE 10 Over Runs\n\n78 Not\n\nValid only if MI E Bats First"
    play = {"market": "session_runs", "subject": "MIE", "side_word": "under", "line_text": "77.5", "number": "10", "action": "back"}
    pick = tips_read.play_pick(play, text)
    assert (pick["market"], pick["side"], pick["line"], pick["odds"]) == ("overs_10_bf", "under", 77.5, 2.0)
    assert tips_read.play_pick({**play, "side_word": "over"}, text) is None  # the other side of the post's word
    assert tips_read.play_pick({**play, "line_text": "66.5"}, text) is None  # a number the post does not hold
