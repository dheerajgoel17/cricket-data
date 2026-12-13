"""What the status page is told: a tip read that failed is not "no new posts", and a feed says how many matches it listed, not only how many prices it gave."""
import io
import json
import types
import urllib.error

import pytest

from value_bets import pipeline, tips_poll, tips_tg_public

POST = """<div class="tgme_widget_message" data-post="demo/42"><div class="tgme_widget_message_text js-message_text">hello</div>
<a class="tgme_widget_message_date" href="https://example.invalid/demo/42"><time datetime="2026-11-29T10:00:00+00:00"></time></a></div>"""


def answer(monkeypatch, result):
    """The preview page answers with ``result`` (a page, or an error to raise); returns the requests made."""
    seen = []

    def urlopen(req, timeout=0):
        seen.append(req)
        if isinstance(result, Exception):
            raise result
        return io.BytesIO(result.encode())

    monkeypatch.setenv("TIPS_TG_PREVIEW_BASE", "https://preview.invalid")
    monkeypatch.setattr(tips_tg_public.urllib.request, "urlopen", urlopen)
    monkeypatch.setattr(tips_tg_public.time, "sleep", lambda s: None)
    return seen


@pytest.mark.parametrize("result, status", [
    (urllib.error.HTTPError("u", 403, "no", None, None), "http_403"),
    (urllib.error.URLError("down"), "URLError"),
    (TimeoutError(), "TimeoutError"),
    ("<html><body>Join this channel</body></html>", "no_posts_on_page"),
])
def test_a_failed_read_says_so(monkeypatch, result, status):
    answer(monkeypatch, result)
    read = {}
    assert tips_tg_public.fetch_public_channel("demo", after_id=40, diagnostics=read) == []
    assert read == {"status": status}


def test_a_read_with_nothing_new_is_a_good_read(monkeypatch):
    answer(monkeypatch, POST)
    read = {}
    assert tips_tg_public.fetch_public_channel("demo", after_id=42, diagnostics=read) == []
    assert read == {"status": "ok"}


def test_the_poll_reports_the_failure_for_the_source(monkeypatch, capsys):
    answer(monkeypatch, urllib.error.HTTPError("u", 429, "slow down", None, None))
    sources = {}
    tips_poll.collect([{"tipster_key": "demo", "tg_channel": "demo"}], {}, avatars=False, telegram_only=True, diagnostics=sources)
    assert sources["telegram:demo"]["status"] == "http_429"
    assert "TG READ FAILED demo: http_429" in capsys.readouterr().err


def test_each_source_is_ok_off_or_what_failed():
    got = tips_poll.read_results({
        "telegram:a": {"status": "ok", "posts": 0},
        "telegram:b": {"status": "history_FloodWaitError", "posts": 0},
        "telegram:c": {"status": "missing_configuration", "posts": 0},
        "twitter:d": {"status": "no_new_posts", "via": "relay", "posts": 0},
        "twitter:e": {"status": "ok", "feed": "http_404", "posts": 3},  # the feed failed, whatever the stale embed then said
        "twitter:f": {"status": "missing_configuration", "posts": 0},
    })
    assert [(r["key"], r["status"], r["posts"]) for r in got] == [
        ("telegram:a", "ok", 0), ("telegram:b", "history_FloodWaitError", 0), ("telegram:c", "off", 0),
        ("twitter:d", "ok", 0), ("twitter:e", "http_404", 3), ("twitter:f", "off", 0),
    ]


def test_the_beat_is_off_until_configured_and_never_fails_the_poll(monkeypatch, capsys):
    sent = []

    def urlopen(req, timeout=0):
        sent.append(req)
        raise urllib.error.URLError("https://status.invalid is down")

    monkeypatch.setattr(tips_poll.urllib.request, "urlopen", urlopen)
    monkeypatch.delenv("STATUS_URL", raising=False)
    monkeypatch.delenv("STATUS_BEAT_TOKEN", raising=False)
    tips_poll.send_beat({"telegram:a": {"status": "ok", "posts": 1}})
    assert sent == []
    monkeypatch.setenv("STATUS_URL", "https://status.invalid/")
    monkeypatch.setenv("STATUS_BEAT_TOKEN", "tok")
    tips_poll.send_beat({"telegram:a": {"status": "ok", "posts": 1}})
    [req] = sent
    assert req.full_url == "https://status.invalid/beat" and req.get_header("Authorization") == "Bearer tok"
    assert json.loads(req.data) == {"tips": [{"key": "telegram:a", "status": "ok", "posts": 1}]}
    err = capsys.readouterr().err
    assert "URLError" in err and "status.invalid" not in err  # public logs name no host


@pytest.mark.parametrize("flags, beats", [({}, 1), ({"dry_run": True}, 0), ({"telegram_only": True}, 0)])
def test_only_the_full_live_poll_sends_it(monkeypatch, tmp_path, flags, beats):
    sent = []
    monkeypatch.setattr(tips_poll, "collect", lambda tipsters, state, **kw: ([], {}))
    monkeypatch.setattr(tips_poll, "send_beat", sent.append)
    config = tmp_path / "t.json"
    config.write_text(json.dumps({"tipsters": [{"tipster_key": "a", "tg_channel": "a"}]}))
    tips_poll.run(config=config, state_path=tmp_path / "s.json", **flags)
    assert len(sent) == beats


def test_a_feed_says_how_many_matches_it_listed(monkeypatch):
    class Skip(Exception):
        pass

    def feed(name, raw, rows=()):
        return types.SimpleNamespace(NAME=name, Skip=Skip, fetch=lambda stamp: (list(rows), raw))

    feeds = [
        feed("empty", {"books": {"A": {"events": 0, "listed": 0}}}),
        feed("priced_nothing", {"books": {"B": {"events": 0, "listed": 12}}}),
        feed("no_books", {"listed": 5}),
        feed("silent", {"books": {"C": {"events": 1}}}),
    ]
    monkeypatch.setattr(pipeline, "adapters", lambda: feeds)
    status, _, _ = pipeline.pull_odds("2026-12-14T00:00:00Z")
    assert {k: v.get("listed") for k, v in status.items()} == {"empty": 0, "priced_nothing": 12, "no_books": 5, "silent": None}
    assert "listed" not in status["silent"]
