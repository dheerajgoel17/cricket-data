import json
from pathlib import Path

from value_bets import tips_read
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
        ids = {x["id"] for x in next(s for s in GOLDEN["scenarios"] if s["name"] == name)["posts"]}
        a, b = _clean(c["models"], ids)
        state, _ = verdict(c["rules"], a, b, c.get("parent", ""))
        assert state == c["state"], (c["id"], state)
        acted = state == "accept" and c["rules"] in ACTIONABLE
        assert acted == (c["want"] in ACTIONABLE), (c["id"], "acted on a post that is not a position change, or missed one")
        if acted:
            assert c["rules"] == c["want"] or {c["rules"], c["want"]} <= {"exit", "green_up"}, c["id"]


def test_a_model_that_cannot_answer_leaves_the_rules_in_charge_and_is_counted():
    assert verdict("exit", None, {"intent": "exit", "closes": None}) == ("unverified", "a model gave no answer")


def test_models_that_disagree_with_each_other_or_the_rules_hold_the_post():
    assert verdict("entry", {"intent": "chatter", "closes": None}, {"intent": "chatter", "closes": None})[0] == "hold"
    assert verdict("chatter", {"intent": "exit", "closes": None}, {"intent": "exit", "closes": None})[0] == "hold"
    assert verdict("exit", {"intent": "exit", "closes": "a"}, {"intent": "exit", "closes": "b"})[0] == "hold"
    assert verdict("exit", {"intent": "exit", "closes": "a"}, {"intent": "exit", "closes": "a"}, parent_id="z")[0] == "hold"


def test_a_model_reply_never_carries_a_number_or_an_unknown_entry_into_a_row():
    reply = {"intent": "exit", "closes": "made-up", "price": 9.9, "note": "x"}
    assert tips_read._clean(reply, {"p3"}) == {"intent": "exit", "closes": None, "side": "", "note": "x"}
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


def test_a_model_that_gives_nothing_is_replaced_by_the_next_in_the_list(monkeypatch):
    monkeypatch.setattr(tips_read, "readers", lambda: [{"name": n} for n in "abc"])
    tips_read._STATE.update({"history": {}, "entries": {}})
    answers = {"a": {"intent": "exit", "closes": None, "note": ""}, "b": None, "c": {"intent": "exit", "closes": None, "note": ""}}
    asked = []
    monkeypatch.setattr(tips_read, "_ask", lambda reader, *args: asked.append(reader["name"]) or answers[reader["name"]])
    got = tips_read.read("EXITED AT 1.37 SA A", "t")
    assert [g["intent"] for g in got] == ["exit", "exit"] and sorted(asked) == ["a", "b", "c"]
    answers["c"] = None
    assert tips_read.read("EXITED AT 1.37 SA A", "t")[1] is None  # still none: the rules decide, counted as unverified


def test_readers_follow_the_keys_that_are_set(monkeypatch):
    for k in ("GROQ_API_KEY", "GEMINI_API_KEY", "TIPS_CLOUDFLARE_API_BASE", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN", "TIPS_AI_READERS"):
        monkeypatch.delenv(k, raising=False)
    assert tips_read.readers() == []
    monkeypatch.setenv("GROQ_API_KEY", "g")
    monkeypatch.setenv("GEMINI_API_KEY", "m")
    assert [r["name"] for r in tips_read.readers()] == ["groq", "gemini"]
    monkeypatch.setenv("TIPS_CLOUDFLARE_API_BASE", "https://example.invalid/client/v4")
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "acct")
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "t")
    assert [r["name"] for r in tips_read.readers()] == ["cloudflare", "groq", "gemini"]
    monkeypatch.setenv("TIPS_AI_READERS", "gemini,cloudflare")
    assert [r["name"] for r in tips_read.readers()] == ["gemini", "cloudflare"]
    monkeypatch.setenv("TIPS_AI_READ", "1")
    assert tips_read.enabled()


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
        return [{"id": "x:1", "pick": {"kind": "fancy", "team": "BANGLAMONG", "side": "over", "line": 207.5, "action": "back", "intent": "tip"}}]

    both = tips_read._clean(reply("Bangladesh"), set(), sides)
    monkeypatch.setattr(tips_read, "read", lambda *a, **k: (both, both))
    out = tips_read.vet(row(), "BANGLAMONG 208 YES\nHALF STAKE MORE", "t", "x:1", fixtures=fixtures)
    assert out[0]["pick"]["team"] == "Bangladesh" and tips_read.usage()["renamed"][0]["wrote"] == "BANGLAMONG"
    split = tips_read._clean(reply("South Africa"), set(), sides)
    monkeypatch.setattr(tips_read, "read", lambda *a, **k: (both, split))
    assert tips_read.vet(row(), "BANGLAMONG 208 YES", "t", "x:2", fixtures=fixtures)[0]["pick"]["team"] == "BANGLAMONG"  # no agreement: left as written
    assert tips_read._clean(reply("Pakistan"), set(), sides)["side"] == ""  # a side that is not in today's list is dropped
    rules_know = [{"id": "x:3", "pick": {"kind": "fancy", "team": "Bangladesh", "side": "over", "line": 1, "action": "back", "intent": "tip"}}]
    monkeypatch.setattr(tips_read, "read", lambda *a, **k: (tips_read._clean(reply("South Africa"), set(), sides),) * 2)
    assert tips_read.vet(rules_know, "Bangladesh over 1", "t", "x:3", fixtures=fixtures)[0]["pick"]["team"] == "Bangladesh"  # the rules already resolve it: not overridden


def test_the_models_start_from_what_the_tipster_posted_in_the_last_day(monkeypatch):
    monkeypatch.setenv("TIPS_AI_READ", "1")
    monkeypatch.setattr(tips_read, "readers", lambda: [{"name": "a"}, {"name": "b"}])
    tips_read._STATE.update({"history": {}, "entries": {}, "held": [], "seeded": set()})
    seen = {}
    monkeypatch.setattr(tips_read, "read", lambda text, key, photo="", fixtures=None: seen.update(history=list(tips_read._STATE["history"][key]), entries=list(tips_read._STATE["entries"][key])) or (None, None))
    loads = []

    def context(key):
        loads.append(key)
        return ["AFRICA A LAID AT 1.43\n2 STAKEA"], [{"id": "x:1", "team": "AFRICA A", "action": "lay", "post": "AFRICA A LAID AT 1.43"}]

    tips_read.vet([{"id": "tg:c:2"}], "EXITED AT 1.37 SA A", "t", "tg:c:2", parent_id="x:1", context=context)
    tips_read.vet([{"id": "tg:c:3"}], "Some batting", "t", "tg:c:3", context=context)
    assert loads == ["t"]  # loaded once per tipster per run
    assert seen["history"][0].startswith("AFRICA A LAID") and seen["entries"][0]["id"] == "x:1"
