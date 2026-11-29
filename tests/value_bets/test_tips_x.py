from datetime import datetime, timezone

from value_bets.tips_poll import parse_since
from value_bets.tips_x import parse_syndication_body

FIXTURE = """
<html><body>
<script id="__NEXT_DATA__" type="application/json">
{"props":{"pageProps":{"timeline":[{"id_str":"100","full_text":"Kohli Over 20.5","created_at":"2026-11-29T12:00:00Z"},{"id_str":"90","full_text":"skip","created_at":"2026-11-28T12:00:00Z"}]}}}
</script>
</body></html>
"""


def test_parse_syndication_after_id():
    posts = parse_syndication_body(FIXTURE, after_id=95)
    assert len(posts) == 1
    assert posts[0]["id"] == "100"
    assert "Kohli" in posts[0]["text"]


def test_parse_syndication_since():
    posts = parse_syndication_body(
        FIXTURE, after_id=0, since=datetime(2026, 11, 29, tzinfo=timezone.utc)
    )
    assert [p["id"] for p in posts] == ["100"]


def test_parse_since_date():
    assert parse_since("2026-11-01") == datetime(2026, 11, 1, tzinfo=timezone.utc)
    assert parse_since("") is None


def test_timeline_reports_throttling(monkeypatch):
    from urllib.error import HTTPError

    from value_bets import tips_x

    monkeypatch.setenv("TIPS_X_SYNDICATION_BASE", "https://example.invalid")

    def throttled(*args, **kwargs):
        raise HTTPError("", 429, "Too Many Requests", None, None)

    monkeypatch.setattr(tips_x.urllib.request, "urlopen", throttled)
    diagnostics = {}
    assert tips_x.fetch_handle_timeline("example", diagnostics=diagnostics) == []
    assert diagnostics == {"status": "http_429"}
