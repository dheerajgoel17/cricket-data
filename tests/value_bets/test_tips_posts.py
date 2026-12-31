import json
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlsplit

from value_bets import tips_posts

T0 = datetime(2026, 12, 14, 14, 35, 41, tzinfo=timezone.utc)


def at(seconds: int) -> datetime:
    return T0 + timedelta(seconds=seconds)


def post(mid, text="DC 6 Over Runs\n\n46 Yes", **extra):
    return {"channel": "-100123", "tipster_key": "tc_edge", "id": mid, "posted_at": T0.isoformat(), "text": text, **extra}


def test_edit_rule_counts_an_edit_only_within_a_minute():
    assert tips_posts.edit_rule(T0, at(45)) == "use_edit"
    assert tips_posts.edit_rule(T0, at(60)) == "use_edit"
    assert tips_posts.edit_rule(T0, at(61)) == "keep_original"
    assert tips_posts.edit_rule(T0, None) == "keep_original"


def test_delete_rule_voids_only_what_was_certainly_gone_within_a_minute():
    assert tips_posts.delete_rule(T0, at(20), at(50)) == "void"     # missing on a read 50 s after posting
    assert tips_posts.delete_rule(T0, at(90), at(390)) == "grade"   # still up 90 s after posting
    assert tips_posts.delete_rule(T0, at(26), at(326)) == "review"  # seen at 26 s, gone by 326 s: cannot tell
    assert tips_posts.delete_rule(None, at(26), at(326)) == "review"


def test_first_read_archives_the_full_post_and_its_image():
    book = {}
    rows, events = tips_posts.observe(book, [post(638, image=b"jpeg"), post(639, text="Dubai Capitals *")], now=at(115))
    assert events == []
    first = next(r for r in rows if r["id"] == "tg:-100123:638")
    assert first["text"] == "DC 6 Over Runs\n\n46 Yes" and first["_image"] == b"jpeg" and first["first_seen_at"] == at(115).isoformat()
    assert set(book) == {"tg:-100123:638", "tg:-100123:639"}


def test_an_edit_within_a_minute_is_read_again_and_a_later_one_keeps_the_original():
    book = {}
    tips_posts.observe(book, [post(638, text="ADKR 6 Over Runs\n\n46 Yes")], now=at(30))
    rows, events = tips_posts.observe(book, [post(638, edited_at=at(50).isoformat())], now=at(330))
    assert [(e["kind"], e["rule"]) for e in events] == [("edited", "use_edit")]
    assert rows[0]["edited_text"] == "DC 6 Over Runs\n\n46 Yes" and rows[0]["rule"] == "use_edit"
    book = {}
    tips_posts.observe(book, [post(638, text="ADKR 6 Over Runs\n\n46 Yes")], now=at(115))
    _, events = tips_posts.observe(book, [post(638, edited_at=at(290).isoformat())], now=at(415))
    assert [(e["kind"], e["rule"]) for e in events] == [("edited", "keep_original")]


def test_an_edit_seen_on_the_first_read_after_a_minute_is_flagged_because_the_original_is_lost():
    rows, events = tips_posts.observe({}, [post(638, edited_at=at(290).isoformat())], now=at(415))
    assert rows[0]["rule"] == "review" and [e["rule"] for e in events] == ["review"]


def test_a_post_missing_inside_the_page_is_deleted_and_one_outside_it_says_nothing():
    book = {}
    tips_posts.observe(book, [post(628), post(629), post(630)], now=at(26))
    rows, events = tips_posts.observe(book, [post(628), post(630)], now=at(326))
    assert [(e["id"], e["rule"]) for e in events] == [("tg:-100123:629", "review")]
    assert any(r.get("deleted_seen_at") == at(326).isoformat() for r in rows)
    _, again = tips_posts.observe(book, [post(628), post(630)], now=at(626))
    assert again == []  # reported once
    book = {}
    tips_posts.observe(book, [post(5), post(6)], now=at(10))
    _, events = tips_posts.observe(book, [post(6), post(7)], now=at(310))
    assert events == []  # 5 is below this page: no evidence either way


def test_a_post_gone_on_a_read_within_a_minute_is_voided():
    book = {}
    tips_posts.observe(book, [post(1), post(2), post(3)], now=at(10))
    _, events = tips_posts.observe(book, [post(1), post(3)], now=at(55))
    assert [(e["id"], e["rule"]) for e in events] == [("tg:-100123:2", "void")]


def test_old_posts_leave_the_book():
    book = {}
    tips_posts.observe(book, [post(1)], now=at(10))
    tips_posts.observe(book, [post(2)], now=at(4 * 86400))
    assert "tg:-100123:1" not in book


def test_write_does_nothing_without_the_service_key(monkeypatch):
    monkeypatch.delenv("SUPABASE_SERVICE_KEY", raising=False)
    assert tips_posts.write([{"id": "tg:x:1"}]) == {"rows": 0, "images": 0, "failed": 0}
    assert tips_posts.load_book() is None


def test_preview_page_marks_an_edited_post():
    from value_bets import tips_tg_public

    html = ('<div class="tgme_widget_message" data-post="chan/5"><div class="tgme_widget_message_text js-message_text">India 180 yes</div>'
            '<span class="tgme_widget_message_meta"><span class="tgme_widget_message_views">10</span>edited '
            '<a class="tgme_widget_message_date" href="https://t.me/chan/5"><time datetime="2026-12-14T10:00:00+00:00"></time></a></span></div>')
    (one,) = tips_tg_public.parse_preview_html(html)
    assert one.get("edited") is True


def test_collect_reads_a_post_edited_within_a_minute_again_under_its_id(monkeypatch):
    from value_bets import tips_poll, tips_tg_private, tips_tg_public

    book = {"tg:-100123:638": {"at": T0.isoformat(), "last": at(115).isoformat(), "h": tips_posts._hash("ADKR 6 Over Runs\n\n46 Yes")}}
    monkeypatch.setattr(tips_posts, "load_book", lambda now=None: book)
    monkeypatch.setattr(tips_tg_public, "fetch_public_channel", lambda *a, **k: [])
    monkeypatch.setattr(tips_tg_private, "session_ready", lambda: True)

    def session(channels, cursors, *, observed=None, **kwargs):
        observed.append(post(638, edited_at=at(50).isoformat()))
        return []  # 638 is behind the cursor: only the page saw it

    monkeypatch.setattr(tips_tg_private, "fetch_private_channels", session)
    log: dict = {}
    rows, _ = tips_poll.collect([{"tipster_key": "tc_edge", "name": "TC Edge", "tg_kind": "private", "tg_channel": "-100123"}],
                                {"tg": {"-100123": 640}}, avatars=False, telegram_only=True, post_log=log)
    assert [e["rule"] for e in log["events"]] == ["use_edit"]
    assert [r["id"] for r in rows] == ["tg:-100123:638"] and rows[0]["text"].startswith("DC 6 Over Runs")


class Table:
    """`tip_posts` as PostgREST treats the poller's two requests: the required columns are checked before any conflict,
    an ``ignore-duplicates`` write never replaces a row, a ``merge-duplicates`` write sets only the columns it carries."""

    def __init__(self, monkeypatch):
        self.rows, self.writes = {}, []
        monkeypatch.setenv("SUPABASE_URL", "https://db.example.test")
        monkeypatch.setenv("SUPABASE_SERVICE_KEY", "service")
        monkeypatch.setattr(tips_posts.urllib.request, "urlopen", self.urlopen)

    def urlopen(self, req, timeout=0):
        if req.data is None:
            since = parse_qs(urlsplit(req.full_url).query)["posted_at"][0].removeprefix("gte.")
            return Reply([row for row in self.rows.values() if (row.get("posted_at") or "") >= since])
        prefer, part = req.get_header("Prefer"), json.loads(req.data)
        self.writes.append((prefer, part))
        for row in part:
            assert {"id", "tipster_key", "channel", "message_id"} <= set(row), "not-null violation"
            if row["id"] not in self.rows:
                self.rows[row["id"]] = dict(row)
            elif "resolution=merge-duplicates" in prefer:
                self.rows[row["id"]].update(row)
        return Reply([])

    def poll(self, posts, seconds, cursor=0):
        """One poll process: load the book, read the page, write."""
        self.writes = []
        book = tips_posts.load_book(now=at(seconds))
        rows, events = tips_posts.observe(book, posts, now=at(seconds), cursors={"-100123": cursor})
        tips_posts.write(rows)
        return events


class Reply:
    headers: dict = {}

    def __init__(self, rows):
        self.body = json.dumps(rows).encode()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def read(self):
        return self.body


DAYS = 86400


def test_a_post_past_the_watch_window_is_never_written_again(monkeypatch):
    table = Table(monkeypatch)
    table.poll([post(638, text="India 219 yes")], 30)
    captured = dict(table.rows["tg:-100123:638"])
    for seconds in (10 * DAYS, 10 * DAYS + 30):  # still on the channel's page, its words since changed
        events = table.poll([post(638, text="India 150 yes", edited_at=at(5 * DAYS).isoformat())], seconds, cursor=638)
        assert table.writes == [] and events == []
    assert table.rows["tg:-100123:638"] == captured
    assert captured["text"] == "India 219 yes" and captured["first_seen_at"] == at(30).isoformat() and captured["posted_at"] == T0.isoformat()


def test_an_old_post_no_poll_has_passed_is_archived_and_an_existing_row_is_not_replaced(monkeypatch):
    table = Table(monkeypatch)
    table.poll([post(638, text="India 219 yes")], 10 * DAYS)  # a channel read for the first time: no cursor yet
    assert table.rows["tg:-100123:638"]["first_seen_at"] == at(10 * DAYS).isoformat()
    table.poll([post(638, text="India 150 yes")], 11 * DAYS)  # the cursor was not saved: the database still keeps the first capture
    assert [prefer.split(",")[0] for prefer, _ in table.writes] == ["resolution=ignore-duplicates"]
    assert table.rows["tg:-100123:638"]["text"] == "India 219 yes"
    assert table.rows["tg:-100123:638"]["first_seen_at"] == at(10 * DAYS).isoformat()


def test_an_unchanged_page_writes_nothing_once_a_read_after_a_minute_is_on_record(monkeypatch):
    table = Table(monkeypatch)
    table.poll([post(1)], 26)
    table.poll([post(1)], 56, cursor=1)
    table.poll([post(1)], 90, cursor=1)  # the first read past a minute: recorded
    for seconds in (120, 3600, 2 * DAYS):
        table.poll([post(1)], seconds, cursor=1)
        assert table.writes == []
    assert table.rows["tg:-100123:1"]["last_seen_at"] == at(90).isoformat()


def test_a_later_edit_is_kept_beside_the_first_capture(monkeypatch):
    table = Table(monkeypatch)
    table.poll([post(1, text="India 219 yes")], 90)
    table.poll([post(1, text="India 150 yes")], 3600, cursor=1)
    row = table.rows["tg:-100123:1"]
    assert (row["text"], row["edited_text"], row["rule"]) == ("India 219 yes", "India 150 yes", "keep_original")
    assert row["first_seen_at"] == at(90).isoformat() and row["posted_at"] == T0.isoformat()
    table.poll([post(1, text="India 150 yes")], 3630, cursor=1)
    assert table.writes == []  # the edit is recorded once


def test_a_deletion_is_saved_and_judged_as_before(monkeypatch):
    table = Table(monkeypatch)
    for seconds in (26, 90, 390):
        table.poll([post(1), post(2), post(3)], seconds, cursor=3)
    events = table.poll([post(1), post(3)], 690, cursor=3)
    assert [(e["id"], e["rule"]) for e in events] == [("tg:-100123:2", "grade")]
    gone = table.rows["tg:-100123:2"]
    assert gone["deleted_seen_at"] == at(690).isoformat() and gone["rule"] == "grade" and gone["tipster_key"] == "tc_edge"
    assert table.poll([post(1), post(3)], 990, cursor=3) == []  # reported once, now that it is on record


def test_collect_leaves_a_post_the_cursor_has_passed(monkeypatch):
    from value_bets import tips_poll, tips_tg_private, tips_tg_public

    monkeypatch.setattr(tips_posts, "load_book", lambda now=None: {})
    monkeypatch.setattr(tips_tg_public, "fetch_public_channel", lambda *a, **k: [])
    monkeypatch.setattr(tips_tg_private, "session_ready", lambda: True)

    def session(channels, cursors, *, observed=None, **kwargs):
        observed.append(post(638))  # posted on Dec 14, long past the window
        return []

    monkeypatch.setattr(tips_tg_private, "fetch_private_channels", session)
    log: dict = {}
    tips_poll.collect([{"tipster_key": "tc_edge", "name": "TC Edge", "tg_kind": "private", "tg_channel": "-100123"}],
                      {"tg": {"-100123": 640}}, avatars=False, telegram_only=True, post_log=log)
    assert log["rows"] == [] and log["events"] == []
