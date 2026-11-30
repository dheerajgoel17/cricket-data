from value_bets.tips_tg_public import parse_preview_html

FIXTURE = """
<div class="tgme_widget_message js-widget_message" data-post="demochannel/42">
  <div class="tgme_widget_message_text js-message_text">Kohli Over 24.5 runs @ 1.85</div>
  <a class="tgme_widget_message_date" href="https://example.invalid/demochannel/42">
    <time datetime="2026-11-29T10:00:00+00:00"></time>
  </a>
</div>
<div class="tgme_widget_message js-widget_message" data-post="demochannel/41">
  <div class="tgme_widget_message_text js-message_text">hello</div>
  <a class="tgme_widget_message_date" href="https://example.invalid/demochannel/41">
    <time datetime="2026-11-28T10:00:00+00:00"></time>
  </a>
</div>
"""


def test_parse_preview_html():
    posts = parse_preview_html(FIXTURE)
    assert len(posts) == 2
    assert posts[0]["id"] == "42"
    assert "Kohli" in posts[0]["text"]
    assert posts[0]["posted_at"].startswith("2026-11-29")



def test_cashout_reply_only_links_within_channel():
    from value_bets.tips_poll import _payload

    html = """
    <div class="tgme_widget_message" data-post="demo/42">
      <a class="tgme_widget_message_reply" href="https://example.invalid/demo/41">Reply</a>
      <div class="tgme_widget_message_text js-message_text">Green out at 1.34</div>
    </div>
    <div class="tgme_widget_message" data-post="demo/43">
      <a class="tgme_widget_message_reply" href="https://example.invalid/unrelated/41">Reply</a>
      <div class="tgme_widget_message_text js-message_text">Green out at 1.35</div>
    </div>
    """
    first, second = parse_preview_html(html)
    assert first["reply_to"] == "41"
    assert "reply_to" not in second
    row = _payload({"key": "demo"}, source="telegram", ext_id="tg:demo:42", text=first["text"],
                   posted_at="2026-11-29T10:00:00Z", parent_id="tg:demo:41")
    assert row["parent_id"] == "tg:demo:41"
    assert "pick" not in row


def test_preview_page_gives_the_channel_photo():
    from value_bets.tips_tg_public import _PreviewParser
    p = _PreviewParser()
    p.feed('<div class="tgme_channel_info_header"><i class="tgme_page_photo_image bgcolor1"><img src="https://cdn.example/photo.jpg"></i></div>')
    assert p.avatar == "https://cdn.example/photo.jpg"


def test_preview_retains_public_bet_image_for_caption_context():
    from value_bets.tips_ocr import market_context
    from value_bets.tips_parse import parse_tip_text

    [post] = parse_preview_html("""
    <div class="tgme_widget_message" data-post="sample/4112">
      <a class="tgme_widget_message_photo_wrap" style="background-image:url('https://example.invalid/post.jpg')"></a>
      <div class="tgme_widget_message_text js-message_text">Lambi 323 Not 1.5 units<br>INDvsUAE</div>
    </div>
    """)
    assert post["photo_url"] == "https://example.invalid/post.jpg"
    before = parse_tip_text(post["text"])
    assert before["market"] == "runline"
    assert market_context(post["text"], "First innings - India total 312.5", 322.5) == post["text"]
    text = market_context(post["text"], "First innings - India total Over Under 322.5 1.85 322.5 1.85", 322.5)
    after = parse_tip_text(text)
    assert (after["team"], after["inn"], after["side"], after["line"], after["units"]) == ("India", 1, "under", 322.5, 1.5)


def test_collect_shared_own_post_once_and_match_later_reply(monkeypatch):
    from value_bets import tips_poll, tips_tg_public, tips_x

    status_id = "2126928118577496228"
    url = f"https://x.com/trader/status/{status_id}"
    stamp = "2026-11-29T06:36:01+00:00"
    html = f"""
    <div class="tgme_widget_message" data-post="sample/51">
      <div class="tgme_widget_message_text js-message_text">{url}?s=19</div>
      <a class="tgme_widget_message_link_preview" href="{url}">
        <div class="link_preview_title">Tipster on X</div>
        <div class="link_preview_description"><span>North Stars LAID AT 1.44</span><br>2 STAKES</div>
      </a>
    </div>
    """
    [post] = parse_preview_html(html)
    assert post["preview_text"] == "North Stars LAID AT 1.44\n2 STAKES"
    fallback_url = "https://twitter.com/trader/status/2126928118577496229"
    fallback = {"id": "52", "text": fallback_url, "posted_at": stamp}
    monkeypatch.setattr(tips_tg_public, "fetch_public_channel", lambda *a, **kw: [{**post, "posted_at": stamp}, fallback])
    monkeypatch.setattr(tips_x, "fetch_handle_timeline", lambda *a, **kw: [
        {"id": status_id, "text": post["preview_text"], "posted_at": stamp},
    ])
    fetched = []

    def embed(handle, sid):
        fetched.append((handle, sid))
        return "Hobart 137 UNDERS\nHALF STAKE"

    monkeypatch.setattr(tips_x, "fetch_status_text", embed)
    tipsters = [{"tipster_key": "trader", "x_handle": "trader", "tg_channel": "sample"}]
    rows, state = tips_poll.collect(tipsters, {}, avatars=False)
    assert fetched == [("trader", "2126928118577496229")]
    assert [r["id"] for r in rows] == [f"x:{status_id}", "x:2126928118577496229"]
    assert (rows[0]["pick"]["odds"], rows[0]["pick"]["units"], rows[0]["pick"]["action"]) == (1.44, 2, "lay")
    assert (rows[1]["pick"]["line"], rows[1]["pick"]["units"], rows[1]["pick"]["side"]) == (137, 0.5, "under")

    reply = {"id": "53", "reply_to": "51", "text": "Green out at 1.48", "posted_at": stamp}
    monkeypatch.setattr(tips_tg_public, "fetch_public_channel", lambda *a, **kw: [reply])
    [row], _ = tips_poll.collect(tipsters, state, avatars=False, telegram_only=True)
    assert row["parent_id"] == f"x:{status_id}"

    assert not tips_x.own_status_id(url.replace("/trader/", "/other/"), "trader")
    assert not tips_x.own_status_id(url.replace("x.com", "spoof.x.com"), "trader")


def test_audit_window_excludes_posts_at_end(monkeypatch):
    from datetime import datetime, timezone

    from value_bets import tips_poll, tips_tg_public

    day = datetime(2026, 11, 2, tzinfo=timezone.utc)
    posts = [
        {"id": "1", "posted_at": "2026-11-01T23:59:59+00:00", "text": "Good morning"},
        {"id": "2", "posted_at": day.isoformat(), "text": "Good evening"},
    ]
    monkeypatch.setattr(tips_tg_public, "fetch_public_channel", lambda *args, **kwargs: posts)
    audit = []
    diagnostics = {}
    tips_poll.collect(
        [{"tipster_key": "channel", "tg_channel": "channel"}], {},
        until=day, avatars=False, telegram_only=True, audit_posts=audit, diagnostics=diagnostics,
    )
    assert [row[3] for row in audit] == ["tg:channel:1"]
    assert diagnostics["telegram:channel"]["posts"] == 1
