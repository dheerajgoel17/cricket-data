from datetime import datetime, timezone

from value_bets import tips_x

FEED = """<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>T (@h)</title>
<item><title>South Africa Fall Of 1st 4 Wickets</title><link>https://example.invalid/h/status/2127729734847283292</link><pubDate>Tue, 01 Dec 2026 11:41:14 GMT</pubDate>
<description><![CDATA[<p>South Africa Fall Of 1st 4 Wickets Over 173.5 @ 1.90 🏏<br/>#SAvBAN</p>]]></description></item>
<item><title>Bangladesh</title><link>https://example.invalid/h/status/2127680558406967475</link><pubDate>Tue, 01 Dec 2026 08:25:50 GMT</pubDate>
<description><![CDATA[<p>Bangladesh Over 233.5 @ Evens 🏏 Also Hridoy To Score Over 27.5 @ 1.90 &amp; more</p>]]></description></item>
<item><title>old</title><link>https://example.invalid/h/status/2127009040593305655</link><pubDate>Sun, 29 Nov 2026 11:57:27 GMT</pubDate>
<description><![CDATA[<p>Mitch Marsh — 119 (57)</p>]]></description></item>
</channel></rss>"""


def test_feed_posts_come_out_oldest_first_with_id_time_and_clean_text():
    posts = tips_x.parse_feed(FEED)
    assert [p["id"] for p in posts] == ["2127009040593305655", "2127680558406967475", "2127729734847283292"]
    last = posts[-1]
    assert last["posted_at"] == "2026-12-01T11:41:14Z"
    assert last["url"] == "https://x.com/h/status/2127729734847283292"
    assert last["text"] == "South Africa Fall Of 1st 4 Wickets Over 173.5 @ 1.90 🏏\n#SAvBAN"
    assert "\n\n\n" not in tips_x.parse_feed(FEED.replace("🏏<br/>", "🏏<br/><br/><br/>"))[-1]["text"]
    assert "& more" in posts[1]["text"]


def test_feed_respects_the_cursor_and_the_since_date():
    assert [p["id"] for p in tips_x.parse_feed(FEED, after_id=2127680558406967475)] == ["2127729734847283292"]
    since = datetime(2026, 12, 1, tzinfo=timezone.utc)
    assert [p["id"] for p in tips_x.parse_feed(FEED, since=since)] == ["2127680558406967475", "2127729734847283292"]
    assert tips_x.parse_feed("") == [] and tips_x.parse_feed("<html>not a feed</html>") == []


def test_feed_preserves_original_x_photo_and_ignores_other_image_hosts():
    media = ('<img src="https://mirror.invalid/pic/media%2Fticket.jpg"/>'
             '<img src="https://pbs.twimg.com.invalid/media/wrong.jpg"/>')
    item = FEED.replace("Mitch Marsh — 119 (57)", media)
    first = tips_x.parse_feed(item)[0]
    assert first["text"] == ""
    assert first["photo_url"] == "https://pbs.twimg.com/media/ticket.jpg"
    assert len(tips_x.parse_feed(item.replace(media, '<img src="https://other.invalid/media/ticket.jpg"/>'))) == 2


def test_account_timeline_excludes_reposts_by_other_authors():
    item = FEED.replace("/h/status/2127009040593305655", "/another/status/2127009040593305655")
    assert [post["id"] for post in tips_x.parse_feed(item, handle="H")] == ["2127680558406967475", "2127729734847283292"]


def test_the_timeline_reads_the_feed_first_and_falls_back_to_the_embed(monkeypatch):
    monkeypatch.setenv("TIPS_X_FEED_BASE", "https://mirror.invalid")
    monkeypatch.delenv("TIPS_X_SYNDICATION_BASE", raising=False)
    seen = []

    class Resp:
        def __init__(self, body):
            self.body = body

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def read(self):
            return self.body.encode()

    monkeypatch.setattr(tips_x.time, "sleep", lambda s: None)
    monkeypatch.setattr(tips_x.urllib.request, "urlopen", lambda req, timeout=0: seen.append(req.full_url) or Resp(FEED))
    diag: dict = {}
    posts = tips_x.fetch_handle_timeline("@h", after_id=2127680558406967475, diagnostics=diag)
    assert [p["id"] for p in posts] == ["2127729734847283292"]
    assert seen == ["https://mirror.invalid/h/feed.xml?with_replies=1"] and diag == {"status": "ok", "via": "feed"}

    def down(req, timeout=0):
        raise tips_x.urllib.error.HTTPError(req.full_url, 429, "busy", {}, None)

    monkeypatch.setattr(tips_x.urllib.request, "urlopen", down)
    diag = {}
    assert tips_x.fetch_handle_timeline("h", diagnostics=diag) == [] and diag["feed"] == "http_429" and diag["status"] == "missing_configuration"


def test_the_relay_is_asked_first_and_the_mirror_and_embed_follow(monkeypatch):
    import json

    monkeypatch.setenv("TIPS_X_RELAY_URL", "https://site.invalid/api/x-feed")
    monkeypatch.setenv("TIPS_INGEST_TOKEN", "tok")
    monkeypatch.setenv("TIPS_X_FEED_BASE", "https://mirror.invalid")
    monkeypatch.delenv("TIPS_X_SYNDICATION_BASE", raising=False)
    monkeypatch.setattr(tips_x.time, "sleep", lambda s: None)
    calls = []

    class Resp:
        def __init__(self, body):
            self.body = body

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def read(self):
            return self.body.encode()

    def relay_ok(req, timeout=0):
        calls.append((req.full_url, req.headers.get("Authorization")))
        return Resp(json.dumps({"handle": "h", "xml": FEED}))

    monkeypatch.setattr(tips_x.urllib.request, "urlopen", relay_ok)
    diag: dict = {}
    posts = tips_x.fetch_handle_timeline("@h", diagnostics=diag)
    assert len(posts) == 3 and diag == {"status": "ok", "via": "relay"}
    assert calls == [("https://site.invalid/api/x-feed?h=h", "Bearer tok")]

    def relay_down(req, timeout=0):
        if "site.invalid" in req.full_url:
            raise tips_x.urllib.error.HTTPError(req.full_url, 502, "bad", {}, None)
        return Resp(FEED)

    monkeypatch.setattr(tips_x.urllib.request, "urlopen", relay_down)
    diag = {}
    assert len(tips_x.fetch_handle_timeline("h", diagnostics=diag)) == 3 and diag["relay"] == "http_502" and diag["via"] == "feed"
    monkeypatch.delenv("TIPS_INGEST_TOKEN")
    assert tips_x.relay_url() == ""  # no token: the relay is not used


def test_relay_http_200_with_unusable_feed_does_not_hide_a_failed_read(monkeypatch):
    import json

    monkeypatch.setenv("TIPS_X_RELAY_URL", "https://site.invalid/api/x-feed")
    monkeypatch.setenv("TIPS_INGEST_TOKEN", "tok")
    monkeypatch.setenv("TIPS_X_FEED_BASE", "https://mirror.invalid")
    monkeypatch.delenv("TIPS_X_SYNDICATION_BASE", raising=False)
    monkeypatch.setattr(tips_x.time, "sleep", lambda s: None)
    answers = []

    class Resp:
        def __init__(self, body):
            self.body = body

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def read(self):
            return self.body.encode()

    monkeypatch.setattr(tips_x.urllib.request, "urlopen", lambda req, timeout=0: Resp(answers.pop(0)))
    for wrong in ({"xml": ""}, {"xml": FEED.replace("/h/status/", "/other/status/")}, [], {"xml": 1}):
        answers[:] = [json.dumps(wrong), FEED]
        diag = {}
        assert len(tips_x.fetch_handle_timeline("h", diagnostics=diag)) == 3
        assert diag == {"relay": "ValueError", "status": "ok", "via": "feed"} and not answers
    answers[:] = [json.dumps({"xml": FEED})]
    diag = {}
    assert tips_x.fetch_handle_timeline("h", after_id=2127729734847283292, diagnostics=diag) == []
    assert diag == {"status": "no_new_posts", "via": "relay"} and not answers
    answers[:] = [json.dumps({})] + [FEED.replace("/h/status/", "/other/status/")] * tips_x.FEED_TRIES
    diag = {}
    assert tips_x.fetch_handle_timeline("h", diagnostics=diag) == [] and not answers
    assert diag == {"relay": "ValueError", "feed": "ValueError", "status": "missing_configuration"}
    assert tips_x.read_failed(diag)


def test_a_failed_feed_read_is_retried_and_a_page_that_is_no_timeline_is_a_failure(monkeypatch):
    monkeypatch.setenv("TIPS_X_FEED_BASE", "https://mirror.invalid")
    monkeypatch.delenv("TIPS_X_RELAY_URL", raising=False)
    monkeypatch.delenv("TIPS_X_SYNDICATION_BASE", raising=False)
    monkeypatch.setattr(tips_x.time, "sleep", lambda s: None)
    answers = ["404", "<html>busy</html>", FEED]

    class Resp:
        def __init__(self, body):
            self.body = body

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def read(self):
            return self.body.encode()

    def mirror(req, timeout=0):
        body = answers.pop(0)
        if body == "404":
            raise tips_x.urllib.error.HTTPError(req.full_url, 404, "not found", {}, None)
        return Resp(body)

    monkeypatch.setattr(tips_x.urllib.request, "urlopen", mirror)
    diag: dict = {}
    assert len(tips_x.fetch_handle_timeline("h", diagnostics=diag)) == 3 and diag == {"status": "ok", "via": "feed"}  # third try
    assert not tips_x.read_failed(diag)
    answers[:] = ["404"] * 3
    diag = {}
    assert tips_x.fetch_handle_timeline("h", diagnostics=diag) == []
    assert diag["feed"] == "http_404" and answers == [] and tips_x.read_failed(diag)
    assert tips_x.read_failed({"feed": "http_404", "status": "no_new_posts"})  # the stale fallback saying "nothing new" is still a failed read
    assert not tips_x.read_failed({"status": "no_new_posts", "via": "feed"})


def test_feed_keeps_a_quoted_post_as_context_not_as_this_tweet_s_own_words():
    xml = ('<rss><channel><item><title>Winner From X</title><link>https://x.com/h/status/2127729734847283292</link>'
           '<pubDate>Tue, 01 Dec 2026 11:41:14 GMT</pubDate><description><![CDATA[<p>Winner From X 🏆</p>'
           '<blockquote><a href="https://x.com/h/status/1">NZ Backed @ 4.3</a></blockquote>]]></description></item></channel></rss>')
    post = tips_x.parse_feed(xml)[0]
    assert post["quoted_text"] == "NZ Backed @ 4.3"
    assert "Winner From X" in post["text"]


def test_the_json_timeline_fallback_reads_own_posts_only(monkeypatch):
    import json
    monkeypatch.delenv("TIPS_X_RELAY_URL", raising=False)
    monkeypatch.delenv("TIPS_X_FEED_BASE", raising=False)
    monkeypatch.delenv("TIPS_X_SYNDICATION_BASE", raising=False)
    monkeypatch.setenv("TIPS_X_API_BASE", "https://api.invalid")
    monkeypatch.setattr(tips_x.time, "sleep", lambda s: None)

    class Resp:
        def __init__(self, body):
            self.body = body
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def read(self): return self.body.encode()

    payload = {"code": 200, "results": [
        {"type": "status", "id": "2135397093464519009", "text": "SA W 10 Over Runs #Pick1\n\n58 Yes ✅️", "created_timestamp": 1797953315, "author": {"screen_name": "TradeCric"}},
        {"type": "status", "id": "2135397093464519008", "text": "reply from another account", "created_timestamp": 1797953314, "author": {"screen_name": "someone"}},
        {"type": "status", "id": "2135397090000000000", "text": "older own post", "created_timestamp": 1797953310, "author": {"screen_name": "TradeCric"}},
    ]}
    seen = []
    monkeypatch.setattr(tips_x.urllib.request, "urlopen", lambda req, timeout=0: seen.append(req.full_url) or Resp(json.dumps(payload)))
    diag = {}
    posts = tips_x.fetch_handle_timeline("TradeCric", after_id=2135397090000000000, diagnostics=diag)
    assert [p["id"] for p in posts] == ["2135397093464519009"]
    assert posts[0]["posted_at"] == "2026-12-22T15:28:35Z"
    assert seen == ["https://api.invalid/2/profile/TradeCric/statuses?with_replies=1"]
    assert diag == {"status": "ok", "via": "api"}
    assert not tips_x.read_failed(diag)
