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
