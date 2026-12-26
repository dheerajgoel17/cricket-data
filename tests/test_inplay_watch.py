import json
import time

from value_bets import inplay_extra


def test_watch_rereads_each_source_and_drops_a_stuck_one(tmp_path):
    out = tmp_path / "extra.json"
    calls = {"fast": 0, "stuck": 0}

    def fast(now, wanted):
        calls["fast"] += 1
        return [{"home": "A", "n": calls["fast"]}]

    def stuck(now, wanted):
        calls["stuck"] += 1
        if calls["stuck"] > 1:
            time.sleep(5)
        return [{"home": "B"}]

    inplay_extra.watch(str(out), 0.9, every=0.15, max_age=0.45, readers=(("fast", fast), ("stuck", stuck)))
    matches = json.loads(out.read_text())["matches"]
    assert calls["fast"] >= 4
    assert [m["home"] for m in matches] == ["A"]  # the stuck source's old answer is no longer offered
    assert matches[0]["n"] > 1


def test_watch_writes_nothing_until_every_source_has_answered(tmp_path):
    out = tmp_path / "extra.json"
    inplay_extra.watch(str(out), 0.3, every=0.1, readers=(("slow", lambda now, wanted: time.sleep(1) or []), ("fast", lambda now, wanted: [])))
    assert not out.exists()


def test_watch_reads_a_slow_source_less_often_and_keeps_its_answer_between_reads(tmp_path):
    out = tmp_path / "extra.json"
    calls = {"fast": 0, "slow": 0}

    def reader(key):
        def read(now, wanted):
            calls[key] += 1
            return [{"home": key}]
        return (key, read)

    inplay_extra.watch(str(out), 0.9, every=0.1, max_age=0.25, readers=(reader("fast"), reader("slow")), slow={"slow": 2.0})
    assert calls["slow"] == 1 and calls["fast"] >= 5
    # written last about 0.8 s after the slow source's only read: past max_age, inside its own longer allowance
    assert sorted(m["home"] for m in json.loads(out.read_text())["matches"]) == ["fast", "slow"]
