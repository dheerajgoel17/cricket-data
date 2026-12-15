from datetime import datetime, timedelta, timezone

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
